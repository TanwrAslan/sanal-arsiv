'use strict';

/**
 * Cok kullanicili oturum yonetimi ve rol kontrolu.
 *
 * Roller:
 *   admin  - her sey + kullanici yonetimi + "son guncelleyen" bilgisini gorur
 *   editor - kayit/fotograf ekler, gunceller, siler; kullanici yonetemez
 *   viewer - yalnizca goruntuler ve disa aktarir
 *
 * Parolalar scrypt + kullaniciya ozel salt ile saklanir. Oturumlar
 * veritabaninda tutulur: sunucu yeniden baslatildiginda kimse dusmez.
 */

const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const db = require('./db');

const CONFIG_FILE = path.join(db.DATA_DIR, 'config.json');
const COOKIE_NAME = 'arsiv_sid';
const SESSION_TTL = 8 * 60 * 60 * 1000; // 8 saat
const DEFAULT_ADMIN = {
  username: process.env.ADMIN_USERNAME || 'admin',
  password: process.env.ADMIN_PASSWORD || 'arsiv2026',
  full_name: 'Sistem Yöneticisi',
};

/** Suresi dolmus oturumlari saatte bir temizler. */
const SESSION_SWEEP_MS = 60 * 60 * 1000;
let sweepTimer = null;

function startSessionSweeper() {
  if (sweepTimer) return;
  db.purgeExpiredSessions();
  sweepTimer = setInterval(() => {
    try {
      db.purgeExpiredSessions();
    } catch (err) {
      console.error('Oturum temizligi basarisiz:', err.message);
    }
  }, SESSION_SWEEP_MS);
  sweepTimer.unref();
}

function hashPassword(password, salt = crypto.randomBytes(16).toString('hex')) {
  return { salt, hash: crypto.scryptSync(password, salt, 64).toString('hex') };
}

/* ------------------------------------------------------------------ */
/* Ilk kurulum / eski surumden gecis                                   */
/* ------------------------------------------------------------------ */

/**
 * Kullanici tablosu bosken bir yonetici olusturur. Onceki tek-parolali
 * surumden geliniyorsa mevcut parola korunur (config.json'daki hash).
 */
function ensureSeedUser() {
  if (db.userCount() > 0) return;

  let seed = null;
  if (fs.existsSync(CONFIG_FILE)) {
    try {
      const old = JSON.parse(fs.readFileSync(CONFIG_FILE, 'utf8'));
      if (old.salt && old.hash) seed = { salt: old.salt, hash: old.hash, migrated: true };
    } catch {
      /* bozuk config yok sayilir */
    }
  }
  if (!seed) seed = { ...hashPassword(DEFAULT_ADMIN.password), migrated: false };

  db.createUser({
    username: DEFAULT_ADMIN.username,
    full_name: DEFAULT_ADMIN.full_name,
    role: 'admin',
    salt: seed.salt,
    hash: seed.hash,
    created_by: null,
  });

  console.log(
    seed.migrated
      ? `\n  [i] Önceki parola "${DEFAULT_ADMIN.username}" yöneticisine taşındı.\n`
      : `\n  [!] İlk kurulum — kullanıcı: "${DEFAULT_ADMIN.username}"  parola: "${DEFAULT_ADMIN.password}"\n` +
          `      Giriş yaptıktan sonra parolayı değiştirin.\n`
  );

  // Tek parolali surumun yapilandirmasi artik kullanilmiyor
  if (fs.existsSync(CONFIG_FILE)) {
    fs.renameSync(CONFIG_FILE, CONFIG_FILE + '.eski');
  }
}

/* ------------------------------------------------------------------ */
/* Parola                                                              */
/* ------------------------------------------------------------------ */

function verifyPassword(user, password) {
  if (!user) return false;
  const { hash } = hashPassword(password, user.salt);
  const a = Buffer.from(hash, 'hex');
  const b = Buffer.from(user.hash, 'hex');
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

function validatePasswordStrength(password) {
  if (!password || password.length < 4) return 'Parola en az 4 karakter olmalı.';
  if (password.length > 200) return 'Parola çok uzun.';
  return null;
}

/** Kullanicinin kendi parolasini degistirir. */
function changeOwnPassword(username, oldPassword, newPassword) {
  const user = db.getUser(username);
  if (!verifyPassword(user, oldPassword)) return { ok: false, message: 'Mevcut parola hatalı.' };
  const problem = validatePasswordStrength(newPassword);
  if (problem) return { ok: false, message: problem };
  const { salt, hash } = hashPassword(newPassword);
  db.setUserPassword(username, salt, hash);
  return { ok: true };
}

/** Yoneticinin baska bir kullanicinin parolasini sifirlamasi. */
function resetPassword(username, newPassword) {
  const problem = validatePasswordStrength(newPassword);
  if (problem) return { ok: false, message: problem };
  const { salt, hash } = hashPassword(newPassword);
  db.setUserPassword(username, salt, hash);
  // Sifirlanan kullanicinin acik oturumlari dusurulur
  db.deleteUserSessions(username);
  return { ok: true };
}

/* ------------------------------------------------------------------ */
/* Oturum                                                              */
/* ------------------------------------------------------------------ */

function login(username, password) {
  const user = db.getUser(String(username || '').trim());
  if (!user || !verifyPassword(user, password))
    return { ok: false, message: 'Kullanıcı adı veya parola hatalı.' };
  if (!user.active) return { ok: false, message: 'Bu hesap pasif durumda. Yöneticinize başvurun.' };

  const sid = crypto.randomBytes(32).toString('hex');
  db.createSession(sid, user.username, Date.now() + SESSION_TTL);
  db.markLogin(user.username);
  return { ok: true, sid, user: publicUser(user) };
}

function destroySession(sid) {
  if (sid) db.deleteSession(sid);
}

/** Kullanicinin tum oturumlarini kapatir (rol degisimi, pasiflestirme vb.). */
function destroyUserSessions(username) {
  db.deleteUserSessions(username);
}

const publicUser = (u) => ({
  username: u.username,
  full_name: u.full_name,
  role: u.role,
});

function parseCookies(header = '') {
  const out = {};
  for (const part of header.split(';')) {
    const i = part.indexOf('=');
    if (i > -1) out[part.slice(0, i).trim()] = decodeURIComponent(part.slice(i + 1).trim());
  }
  return out;
}

/** Istekteki cerezden oturum kimligini okur. */
function sessionId(req) {
  return parseCookies(req.headers.cookie)[COOKIE_NAME] || null;
}

/**
 * Kayan sure her istekte diske yazilmasin diye yalnizca sure yarilandiginda
 * tazelenir; boylece her istek icin gereksiz bir UPDATE olusmaz.
 */
const TOUCH_THRESHOLD = SESSION_TTL / 2;

/** Istekteki oturumdan kullaniciyi cozer; yoksa null. */
function currentUser(req) {
  const sid = sessionId(req);
  if (!sid) return null;

  let session;
  try {
    session = db.getSession(sid);
  } catch (err) {
    console.error('Oturum okunamadi:', err.message);
    return null;
  }
  if (!session) return null;

  const now = Date.now();
  if (session.expires_at < now) {
    db.deleteSession(sid);
    return null;
  }
  const user = db.getUser(session.username);
  if (!user || !user.active) {
    db.deleteSession(sid);
    return null;
  }
  if (session.expires_at - now < TOUCH_THRESHOLD) db.touchSession(sid, now + SESSION_TTL);
  return publicUser(user);
}

/* ------------------------------------------------------------------ */
/* Rol kontrolu (middleware)                                           */
/* ------------------------------------------------------------------ */

/** Oturum zorunlu; req.user doldurulur. */
function requireAuth(req, res, next) {
  const user = currentUser(req);
  if (!user) return res.status(401).json({ error: 'Oturum gerekli.' });
  req.user = user;
  next();
}

/** Verilen rollerden birine sahip olmayi zorunlu kilar. */
function requireRole(...roles) {
  return (req, res, next) => {
    const user = currentUser(req);
    if (!user) return res.status(401).json({ error: 'Oturum gerekli.' });
    req.user = user;
    if (!roles.includes(user.role))
      return res.status(403).json({ error: 'Bu işlem için yetkiniz yok.' });
    next();
  };
}

/** Kayit ve fotograf degisiklikleri icin: admin veya editor. */
const requireEditor = requireRole('admin', 'editor');
/** Kullanici yonetimi icin. */
const requireAdmin = requireRole('admin');

module.exports = {
  COOKIE_NAME,
  SESSION_TTL,
  DEFAULT_ADMIN,
  ensureSeedUser,
  startSessionSweeper,
  sessionId,
  hashPassword,
  validatePasswordStrength,
  verifyPassword,
  changeOwnPassword,
  resetPassword,
  login,
  destroySession,
  destroyUserSessions,
  currentUser,
  requireAuth,
  requireRole,
  requireEditor,
  requireAdmin,
  publicUser,
};
