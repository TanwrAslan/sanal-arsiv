'use strict';

const path = require('path');
const fs = require('fs');
const crypto = require('crypto');

/* ------------------------------------------------------------------ */
/* Calisma ortami kontrolu                                             */
/* ------------------------------------------------------------------ */

/**
 * Veritabani icin Node'un yerlesik `node:sqlite` modulu kullanilir; bu modul
 * Node 22.13'ten once yoktur. Eski surumde anlasilmaz bir modul hatasi yerine
 * acik bir mesaj verilir.
 */
const MIN_NODE = '22.13.0';
(function requireNodeVersion() {
  const [needMajor, needMinor] = MIN_NODE.split('.').map(Number);
  const [major, minor] = process.versions.node.split('.').map(Number);
  if (major > needMajor || (major === needMajor && minor >= needMinor)) return;

  console.error(
    `\n  [X] Node.js ${MIN_NODE} veya daha yenisi gerekli. Kurulu sürüm: ${process.version}\n` +
      `      https://nodejs.org adresinden güncel LTS sürümünü kurun.\n`
  );
  process.exit(1);
})();

const express = require('express');
const multer = require('multer');

const db = require('./db');
const auth = require('./auth');
const { validatePerson, normalizePerson } = require('./validate');

const PORT = Number(process.env.PORT) || 3000;
const HOST = process.env.HOST || '0.0.0.0';
/** Ters vekil (nginx/Apache) arkasinda HTTPS icin: TRUST_PROXY=1 SECURE_COOKIE=1 */
const TRUST_PROXY = process.env.TRUST_PROXY === '1';
const SECURE_COOKIE = process.env.SECURE_COOKIE === '1';
const PUBLIC_DIR = path.join(__dirname, '..', 'public');

/** Kaydedilen fotograf icin ust sinir (asan dosya atlanir, istek iptal olmaz). */
const MAX_PHOTO_MB = Number(process.env.MAX_PHOTO_MB || 50);
/** Mutlak tavan — bunu asan istek tamamen reddedilir. */
const HARD_LIMIT_MB = MAX_PHOTO_MB * 4;
const MAX_FILES_PER_REQUEST = 100;

const app = express();
if (TRUST_PROXY) app.set('trust proxy', 1);
app.disable('x-powered-by');
app.use(express.json({ limit: '25mb' }));
app.use(express.urlencoded({ extended: true }));

/** Arayuz ve API yanitlarinda temel guvenlik basliklari. */
app.use((req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'same-origin');
  res.setHeader('X-Frame-Options', 'SAMEORIGIN');
  next();
});

/* ------------------------------------------------------------------ */
/* Fotograf yukleme                                                    */
/* ------------------------------------------------------------------ */

/**
 * Tarayicilar bazi bicimlerde (ozellikle HEIC/HEIF) bos ya da genel bir MIME
 * turu gonderdiginden uzanti da kabul olcutudur.
 */
const ALLOWED_EXT = new Set([
  '.jpg', '.jpeg', '.jpe', '.jfif', '.pjpeg',
  '.png', '.webp', '.gif', '.bmp', '.dib',
  '.tif', '.tiff', '.heic', '.heif', '.avif', '.ico',
]);

/** SVG betik calistirabildigi icin arsivde kabul edilmez. */
const BLOCKED_MIME = new Set(['image/svg+xml']);

function fileRejectionReason(file) {
  const ext = path.extname(file.originalname || '').toLowerCase();
  const mime = String(file.mimetype || '').toLowerCase();

  if (BLOCKED_MIME.has(mime) || ext === '.svg')
    return 'SVG dosyaları güvenlik nedeniyle kabul edilmiyor';
  if (mime.startsWith('image/')) return null;
  if (ALLOWED_EXT.has(ext)) return null;
  return `desteklenmeyen dosya türü${ext ? ` (${ext})` : ''}`;
}

/**
 * Kisi ID'sinden fotograf klasoru adi uretir.
 *
 * Guvensiz karakterleri "_" ile degistirmek TEK BASINA yeterli degildi:
 * "Şube-1" ve "Çube-1" ya da "2026/001" ve "2026 001" ayni klasore
 * dusuyordu. Bu durumda bir kisiyi silmek digerinin fotograflarini da
 * diskten siliyordu. Bu yuzden ID sadelestirme sirasinda degistiyse sonuna
 * ID'nin kisa ozeti eklenir; boylece klasor adi her ID icin benzersizdir.
 *
 * Sadelestirmeye ihtiyac duymayan ID'ler (2026-001, 4654 gibi) eskisiyle
 * ayni klasor adini korur, dolayisiyla mevcut kurulumlar etkilenmez.
 */
function safeSegment(value) {
  const raw = String(value);
  const safe = raw.replace(/[^A-Za-z0-9._-]/g, '_').slice(0, 80);
  if (safe === raw && safe !== '') return safe;
  const digest = crypto.createHash('sha1').update(raw, 'utf8').digest('hex').slice(0, 10);
  return `${safe || 'kisi'}-${digest}`;
}

/** Sadelestirmeden onceki (eski surumdeki) klasor adi. Yalnizca tasima icin. */
function legacySegment(value) {
  return String(value).replace(/[^A-Za-z0-9._-]/g, '_').slice(0, 100) || 'kisi';
}

/** Istegin hedefledigi kisi kimligini cozer (ekleme ve degistirme rotalari). */
function targetPersonId(req) {
  if (req.params.id) return String(req.params.id);
  if (req.params.photoId) {
    const photo = db.getPhoto(Number(req.params.photoId));
    return photo ? photo.person_id : null;
  }
  return null;
}

const storage = multer.diskStorage({
  destination(req, file, cb) {
    const personId = targetPersonId(req);
    if (!personId) return cb(new Error('Kişi kaydı bulunamadı.'));
    const dir = path.join(db.UPLOAD_DIR, safeSegment(personId));
    fs.mkdirSync(dir, { recursive: true });
    cb(null, dir);
  },
  filename(req, file, cb) {
    const ext = path.extname(file.originalname).toLowerCase() || '.jpg';
    const unique = `${Date.now().toString(36)}-${crypto.randomBytes(5).toString('hex')}`;
    cb(null, unique + ext);
  },
});

const upload = multer({
  storage,
  limits: { fileSize: HARD_LIMIT_MB * 1024 * 1024, files: MAX_FILES_PER_REQUEST },
  fileFilter(req, file, cb) {
    req.uploadReport = req.uploadReport || { received: 0, skipped: [] };
    req.uploadReport.received++;

    const reason = fileRejectionReason(file);
    if (reason) {
      req.uploadReport.skipped.push({ name: file.originalname, reason });
      return cb(null, false); // yalnizca bu dosya atlanir, parti devam eder
    }
    cb(null, true);
  },
});

/**
 * Diske yazildiktan sonra yumusak boyut sinirini uygular.
 * Siniri asan dosyalar silinir ve rapora eklenir; digerleri kaydedilir.
 */
function enforceSizeLimit(req) {
  const report = (req.uploadReport = req.uploadReport || { received: 0, skipped: [] });
  const kept = [];
  for (const file of req.files || []) {
    if (file.size > MAX_PHOTO_MB * 1024 * 1024) {
      fs.rmSync(file.path, { force: true });
      report.skipped.push({
        name: file.originalname,
        reason: `${(file.size / 1024 / 1024).toFixed(1)} MB — ${MAX_PHOTO_MB} MB sınırını aşıyor`,
      });
    } else if (file.size === 0) {
      fs.rmSync(file.path, { force: true });
      report.skipped.push({ name: file.originalname, reason: 'dosya boş (0 bayt)' });
    } else {
      kept.push(file);
    }
  }
  req.files = kept;
  return report;
}

/* ------------------------------------------------------------------ */
/* Yanit temizligi                                                     */
/* ------------------------------------------------------------------ */

/**
 * "Son güncelleyen" bilgisi yalnizca yoneticilere gonderilir.
 * Guncelleme *tarihi* herkese aciktir.
 */
function sanitizePerson(person, user) {
  if (!person) return person;
  if (user && user.role === 'admin') return person;
  const clone = { ...person };
  delete clone.created_by;
  delete clone.updated_by;
  if (Array.isArray(clone.photos))
    clone.photos = clone.photos.map((ph) => {
      const p = { ...ph };
      delete p.uploaded_by;
      return p;
    });
  return clone;
}

const sanitizeList = (rows, user) => rows.map((r) => sanitizePerson(r, user));

/* ------------------------------------------------------------------ */
/* Oturum                                                              */
/* ------------------------------------------------------------------ */

/** Istemcinin sunucuyla ayni kurallari uygulayabilmesi icin sinirlar. */
const LIMITS = { maxPhotoMB: MAX_PHOTO_MB, maxFiles: MAX_FILES_PER_REQUEST };

app.get('/api/session', (req, res) => {
  const user = auth.currentUser(req);
  res.json({
    authenticated: !!user,
    user: user ? { ...user, limits: LIMITS } : null,
  });
});

app.post('/api/login', (req, res) => {
  const { username, password } = req.body || {};
  const result = auth.login(username, password);
  if (!result.ok) return res.status(401).json({ error: result.message });
  res.cookie(auth.COOKIE_NAME, result.sid, {
    httpOnly: true,
    sameSite: 'lax',
    secure: SECURE_COOKIE,
    path: '/',
    maxAge: auth.SESSION_TTL,
  });
  res.json({ ok: true, user: { ...result.user, limits: LIMITS } });
});

app.post('/api/logout', (req, res) => {
  auth.destroySession(auth.sessionId(req));
  res.clearCookie(auth.COOKIE_NAME, { path: '/', sameSite: 'lax', secure: SECURE_COOKIE });
  res.json({ ok: true });
});

app.get('/api/me', auth.requireAuth, (req, res) => res.json({ ...req.user, limits: LIMITS }));

app.post('/api/password', auth.requireAuth, (req, res) => {
  const { oldPassword, newPassword } = req.body || {};
  const result = auth.changeOwnPassword(req.user.username, oldPassword, newPassword);
  if (!result.ok) return res.status(400).json({ error: result.message });
  res.json({ ok: true });
});

/* ------------------------------------------------------------------ */
/* Kullanici yonetimi (yalnizca admin)                                 */
/* ------------------------------------------------------------------ */

const USERNAME_RE = /^[a-z0-9][a-z0-9._-]{2,29}$/;

app.get('/api/users', auth.requireAdmin, (req, res) => {
  res.json({ items: db.listUsers() });
});

app.post('/api/users', auth.requireAdmin, (req, res) => {
  const username = String(req.body.username || '').trim().toLowerCase();
  const role = String(req.body.role || 'viewer');
  const full_name = String(req.body.full_name || '').trim();
  const password = String(req.body.password || '');

  if (!USERNAME_RE.test(username))
    return res.status(400).json({
      error: 'Kullanıcı adı 3-30 karakter olmalı; yalnızca küçük harf, rakam, nokta, tire ve alt çizgi içerebilir.',
    });
  if (!db.ROLES.includes(role)) return res.status(400).json({ error: 'Geçersiz rol.' });
  if (db.getUser(username))
    return res.status(409).json({ error: `"${username}" kullanıcı adı zaten alınmış.` });

  const problem = auth.validatePasswordStrength(password);
  if (problem) return res.status(400).json({ error: problem });

  const { salt, hash } = auth.hashPassword(password);
  const user = db.createUser({
    username, full_name, role, salt, hash, created_by: req.user.username,
  });
  res.status(201).json(user);
});

app.patch('/api/users/:username', auth.requireAdmin, (req, res) => {
  const target = db.getUser(req.params.username);
  if (!target) return res.status(404).json({ error: 'Kullanıcı bulunamadı.' });

  const fields = {};
  if (req.body.full_name !== undefined) fields.full_name = String(req.body.full_name).trim();
  if (req.body.role !== undefined) {
    if (!db.ROLES.includes(req.body.role)) return res.status(400).json({ error: 'Geçersiz rol.' });
    fields.role = req.body.role;
  }
  if (req.body.active !== undefined) fields.active = !!req.body.active;

  // Son etkin yoneticinin yetkisi alinamaz ya da pasiflestirilemez
  const losesAdmin =
    target.role === 'admin' &&
    ((fields.role && fields.role !== 'admin') || fields.active === false);
  if (losesAdmin && db.adminCount() <= 1)
    return res.status(400).json({ error: 'Sistemde en az bir etkin yönetici kalmalı.' });

  if (target.username === req.user.username && fields.role && fields.role !== 'admin')
    return res.status(400).json({ error: 'Kendi yönetici yetkinizi kaldıramazsınız.' });
  if (target.username === req.user.username && fields.active === false)
    return res.status(400).json({ error: 'Kendi hesabınızı pasifleştiremezsiniz.' });

  const updated = db.updateUser(target.username, fields);
  // Rol veya durum degistiyse kullanicinin oturumlari yenilensin
  if (fields.role !== undefined || fields.active !== undefined)
    auth.destroyUserSessions(target.username);
  res.json(updated);
});

app.post('/api/users/:username/password', auth.requireAdmin, (req, res) => {
  const target = db.getUser(req.params.username);
  if (!target) return res.status(404).json({ error: 'Kullanıcı bulunamadı.' });
  const result = auth.resetPassword(target.username, String(req.body.newPassword || ''));
  if (!result.ok) return res.status(400).json({ error: result.message });
  res.json({ ok: true });
});

app.delete('/api/users/:username', auth.requireAdmin, (req, res) => {
  const target = db.getUser(req.params.username);
  if (!target) return res.status(404).json({ error: 'Kullanıcı bulunamadı.' });
  if (target.username === req.user.username)
    return res.status(400).json({ error: 'Kendi hesabınızı silemezsiniz.' });
  if (target.role === 'admin' && target.active && db.adminCount() <= 1)
    return res.status(400).json({ error: 'Sistemde en az bir etkin yönetici kalmalı.' });

  auth.destroyUserSessions(target.username);
  db.deleteUser(target.username);
  res.json({ ok: true });
});

/* ------------------------------------------------------------------ */
/* Kisiler                                                             */
/* ------------------------------------------------------------------ */

app.get('/api/persons', auth.requireAuth, (req, res) => {
  res.json({ items: sanitizeList(db.listPersons(req.query), req.user) });
});

app.get('/api/departments', auth.requireAuth, (req, res) => {
  res.json({ items: db.listDepartments() });
});

app.get('/api/stats', auth.requireAuth, (req, res) => res.json(db.stats()));

/**
 * Bir TC'nin baska kayitlarda kullanilip kullanilmadigini bildirir.
 * Kayit acmayi engellemez; arayuzde uyari gostermek icindir.
 */
app.get('/api/tc-kullanimi/:tc', auth.requireAuth, (req, res) => {
  const tc = String(req.params.tc || '').replace(/\D/g, '');
  const exceptId = req.query.exceptId ? String(req.query.exceptId) : null;
  res.json({ items: tc ? db.personsWithTc(tc, exceptId) : [] });
});

app.get('/api/persons/:id', auth.requireAuth, (req, res) => {
  const person = db.getPerson(req.params.id);
  if (!person) return res.status(404).json({ error: 'Kayıt bulunamadı.' });
  res.json(sanitizePerson(person, req.user));
});

app.post('/api/persons', auth.requireEditor, (req, res) => {
  const data = normalizePerson(req.body || {});
  const errors = validatePerson(data);
  if (errors.length) return res.status(400).json({ error: errors.join(' '), errors });
  if (db.personExists(data.id))
    return res.status(409).json({ error: `"${data.id}" ID'si zaten kayıtlı.` });
  res.status(201).json(sanitizePerson(db.createPerson(data, req.user.username), req.user));
});

app.put('/api/persons/:id', auth.requireEditor, (req, res) => {
  if (!db.personExists(req.params.id))
    return res.status(404).json({ error: 'Kayıt bulunamadı.' });
  const data = normalizePerson({ ...req.body, id: req.params.id });
  const errors = validatePerson(data);
  if (errors.length) return res.status(400).json({ error: errors.join(' '), errors });
  res.json(sanitizePerson(db.updatePerson(req.params.id, data, req.user.username), req.user));
});

/** Durum alanlarini tek tikla degistirmek icin (aktiflik / imzalı evrak). */
app.patch('/api/persons/:id/flags', auth.requireEditor, (req, res) => {
  if (!db.personExists(req.params.id))
    return res.status(404).json({ error: 'Kayıt bulunamadı.' });

  const flags = {};
  if (req.body.active !== undefined) flags.active = !!req.body.active;
  if (req.body.signed_doc !== undefined) flags.signed_doc = !!req.body.signed_doc;
  if (!Object.keys(flags).length)
    return res.status(400).json({ error: 'Güncellenecek durum alanı belirtilmedi.' });

  res.json(sanitizePerson(db.setPersonFlags(req.params.id, flags, req.user.username), req.user));
});

app.delete('/api/persons/:id', auth.requireEditor, (req, res) => {
  if (!db.personExists(req.params.id))
    return res.status(404).json({ error: 'Kayıt bulunamadı.' });
  db.deletePerson(req.params.id);
  fs.rmSync(path.join(db.UPLOAD_DIR, safeSegment(req.params.id)), { recursive: true, force: true });
  res.json({ ok: true });
});

/* ------------------------------------------------------------------ */
/* Fotograflar                                                         */
/* ------------------------------------------------------------------ */

/** Fotograf ekleme — hatali dosyalar atlanir, sonuc raporlanir. */
app.post(
  '/api/persons/:id/photos',
  auth.requireEditor,
  (req, res, next) => {
    if (!db.personExists(req.params.id))
      return res.status(404).json({ error: 'Kayıt bulunamadı.' });
    next();
  },
  upload.array('photos', MAX_FILES_PER_REQUEST),
  (req, res) => {
    const report = enforceSizeLimit(req);
    const added = (req.files || []).map((f) => db.addPhoto(req.params.id, f, req.user.username));
    if (added.length) db.touchPerson(req.params.id, req.user.username);
    res.status(201).json({
      items: added,
      received: report.received,
      saved: added.length,
      skipped: report.skipped,
    });
  }
);

/** Var olan bir fotografin dosyasini degistirir; sirasi korunur. */
app.put(
  '/api/photos/:photoId',
  auth.requireEditor,
  (req, res, next) => {
    const photo = db.getPhoto(Number(req.params.photoId));
    if (!photo) return res.status(404).json({ error: 'Fotoğraf bulunamadı.' });
    req.existingPhoto = photo;
    next();
  },
  upload.single('photo'),
  (req, res) => {
    const report = (req.uploadReport = req.uploadReport || { received: 0, skipped: [] });
    if (!req.file) {
      const reason = report.skipped[0] ? report.skipped[0].reason : 'dosya gönderilmedi';
      return res.status(400).json({ error: `Fotoğraf değiştirilemedi: ${reason}.` });
    }
    if (req.file.size > MAX_PHOTO_MB * 1024 * 1024) {
      fs.rmSync(req.file.path, { force: true });
      return res
        .status(413)
        .json({ error: `Dosya ${MAX_PHOTO_MB} MB sınırını aşıyor.` });
    }

    const old = req.existingPhoto;
    const updated = db.replacePhotoFile(old.id, req.file, req.user.username);
    fs.rmSync(path.join(db.UPLOAD_DIR, safeSegment(old.person_id), old.filename), { force: true });
    db.touchPerson(old.person_id, req.user.username);
    res.json(updated);
  }
);

app.delete('/api/photos/:photoId', auth.requireEditor, (req, res) => {
  const photo = db.deletePhoto(Number(req.params.photoId));
  if (!photo) return res.status(404).json({ error: 'Fotoğraf bulunamadı.' });
  fs.rmSync(path.join(db.UPLOAD_DIR, safeSegment(photo.person_id), photo.filename), { force: true });
  db.touchPerson(photo.person_id, req.user.username);
  res.json({ ok: true });
});

/** Fotograf sirasini gunceller (ilk sirada olan kapak fotografidir). */
app.put('/api/persons/:id/photos/order', auth.requireEditor, (req, res) => {
  if (!db.personExists(req.params.id))
    return res.status(404).json({ error: 'Kayıt bulunamadı.' });
  const ids = Array.isArray(req.body.ids) ? req.body.ids : [];
  if (!ids.length) return res.status(400).json({ error: 'Sıralama listesi boş.' });

  const owned = new Set(db.listPhotos(req.params.id).map((p) => p.id));
  if (ids.length !== owned.size || !ids.every((id) => owned.has(Number(id))))
    return res.status(400).json({ error: 'Sıralama listesi kayıttaki fotoğraflarla eşleşmiyor.' });

  const photos = db.reorderPhotos(req.params.id, ids);
  db.touchPerson(req.params.id, req.user.username);
  res.json({ items: photos });
});

/** Fotograf dosyalari (oturum korumali). */
app.get('/media/:personId/:filename', auth.requireAuth, (req, res) => {
  const file = path.join(
    db.UPLOAD_DIR,
    safeSegment(req.params.personId),
    path.basename(req.params.filename)
  );
  if (!fs.existsSync(file)) return res.status(404).end();
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Content-Disposition', 'inline');
  res.sendFile(file);
});

/* ------------------------------------------------------------------ */
/* Ice aktarim                                                         */
/* ------------------------------------------------------------------ */

app.post('/api/import', auth.requireEditor, (req, res) => {
  const { rows, mode } = req.body || {};
  if (!Array.isArray(rows) || !rows.length)
    return res.status(400).json({ error: 'İçe aktarılacak satır bulunamadı.' });

  // Ice aktarimda TC algoritma dogrulamasi engelleyici degildir: eski kayitlar
  // tasinabilsin diye satir kabul edilir, arayuzde sari uyari ile isaretlenir.
  const valid = [];
  const invalid = [];
  rows.forEach((raw, i) => {
    const data = normalizePerson(raw);
    const errors = validatePerson(data, { strictTc: false });
    if (errors.length) invalid.push({ row: i + 1, id: data.id, message: errors.join(' ') });
    else valid.push(data);
  });

  const result = db.bulkUpsert(valid, mode === 'update' ? 'update' : 'skip', req.user.username);
  result.invalid = invalid;
  res.json(result);
});

/* ------------------------------------------------------------------ */
/* Statik dosyalar ve hata yakalama                                    */
/* ------------------------------------------------------------------ */

app.use(express.static(PUBLIC_DIR, { index: 'index.html' }));

/** Bilinmeyen API yollari HTML degil, JSON hata dondursun. */
app.use('/api', (req, res) => res.status(404).json({ error: 'Bilinmeyen API adresi.' }));

/** Diger GET yollari tek sayfalik arayuze doner (dogrudan URL ile acilis). */
app.use((req, res, next) => {
  if (req.method !== 'GET' || req.path.startsWith('/media')) return next();
  res.sendFile(path.join(PUBLIC_DIR, 'index.html'), (err) => {
    if (err) next(err);
  });
});

app.use((err, req, res, next) => {
  if (err instanceof multer.MulterError) {
    if (err.code === 'LIMIT_FILE_SIZE')
      return res.status(413).json({
        error: `Dosya ${HARD_LIMIT_MB} MB mutlak sınırını aştığı için istek reddedildi.`,
      });
    if (err.code === 'LIMIT_FILE_COUNT')
      return res
        .status(413)
        .json({ error: `Tek seferde en fazla ${MAX_FILES_PER_REQUEST} dosya yüklenebilir.` });
    return res.status(400).json({ error: `Yükleme hatası: ${err.message}` });
  }
  console.error(err);
  const status = err.status && err.status >= 400 && err.status < 600 ? err.status : 400;
  if (res.headersSent) return next(err);
  res.status(status).json({ error: err.message || 'Beklenmeyen bir hata oluştu.' });
});

/* ------------------------------------------------------------------ */
/* Baslatma                                                            */
/* ------------------------------------------------------------------ */

/**
 * Eski surumde cakisabilen fotograf klasorlerini yeni, benzersiz adlarina
 * tasir. Yalnizca tek bir kisiye ait oldugu kesin olan klasorler tasinir;
 * birden fazla kisinin paylastigi bir klasor varsa (eski hatanin sonucu)
 * dosyalar oldugu yerde birakilir ve uyari yazilir, boylece hicbir sey
 * sessizce kaybolmaz.
 */
function migrateUploadDirs() {
  let moved = 0;
  const shared = new Map(); // eski klasor -> [kisi id]

  let persons;
  try {
    persons = db.listPersons({});
  } catch (err) {
    console.error('  [!] Fotoğraf klasörleri denetlenemedi:', err.message);
    return;
  }

  for (const person of persons) {
    const legacy = legacySegment(person.id);
    if (legacy === safeSegment(person.id)) continue; // adi degismeyen ID
    if (!shared.has(legacy)) shared.set(legacy, []);
    shared.get(legacy).push(person.id);
  }

  for (const [legacy, ids] of shared) {
    const from = path.join(db.UPLOAD_DIR, legacy);
    if (!fs.existsSync(from)) continue;

    if (ids.length > 1) {
      console.warn(
        `  [!] "${legacy}" fotoğraf klasörünü ${ids.length} kayıt paylaşıyor ` +
          `(${ids.join(', ')}). Dosyalar taşınmadı; el ile ayırmanız gerekir.`
      );
      continue;
    }

    const to = path.join(db.UPLOAD_DIR, safeSegment(ids[0]));
    if (fs.existsSync(to)) continue;
    try {
      fs.renameSync(from, to);
      moved++;
    } catch (err) {
      console.error(`  [!] "${legacy}" klasörü taşınamadı:`, err.message);
    }
  }

  if (moved) console.log(`  [i] ${moved} fotoğraf klasörü yeni adlandırmaya taşındı.`);
}

// Yonetici hesabi ve oturum temizligi dinlemeye baslamadan once hazirlanir;
// boylece port alinamasa bile veritabani tutarli kalir.
auth.ensureSeedUser();
auth.startSessionSweeper();
migrateUploadDirs();

const server = app.listen(PORT, HOST, () => {
  console.log(`\n  AU VPN Kullanıcıları çalışıyor:  http://localhost:${PORT}`);
  console.log(`  Fotoğraf sınırı: ${MAX_PHOTO_MB} MB/dosya, ${MAX_FILES_PER_REQUEST} dosya/istek\n`);
});

server.on('error', (err) => {
  if (err.code === 'EADDRINUSE')
    console.error(
      `\n  [X] ${PORT} portu kullanımda. Başka bir sunucu çalışıyor olabilir.\n` +
        `      Farklı bir port için:  PORT=3001 npm start\n`
    );
  else if (err.code === 'EACCES')
    console.error(`\n  [X] ${PORT} portunu açma yetkisi yok. 1024 üzeri bir port deneyin.\n`);
  else console.error('\n  [X] Sunucu başlatılamadı:', err.message, '\n');
  process.exit(1);
});

/** Tek bir beklenmeyen hata sunucuyu düşürmesin; olay günlüğe yazılır. */
process.on('uncaughtException', (err) => console.error('[Yakalanmayan hata]', err));
process.on('unhandledRejection', (err) => console.error('[İşlenmeyen promise]', err));

/** Servis olarak çalışırken düzgün kapanış. */
for (const signal of ['SIGINT', 'SIGTERM']) {
  process.on(signal, () => {
    console.log(`\n  ${signal} alındı, sunucu kapatılıyor…`);
    server.close(() => process.exit(0));
    setTimeout(() => process.exit(0), 5000).unref();
  });
}
