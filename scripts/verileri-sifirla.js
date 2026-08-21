'use strict';

/**
 * Arşivi fabrika ayarlarına döndürür:
 *   - tüm kişi kayıtları ve fotoğrafları silinir
 *   - "admin" dışındaki kullanıcılar silinir
 *   - admin parolası varsayılana (arsiv2026) döner
 *
 * Kullanım (sunucu KAPALIYKEN):   node scripts/verileri-sifirla.js
 * Onay sormadan çalıştırmak için: node scripts/verileri-sifirla.js --evet
 */

const fs = require('fs');
const path = require('path');
const readline = require('readline');
const { DatabaseSync } = require('node:sqlite');

const DATA_DIR = path.join(__dirname, '..', 'data');
const UPLOAD_DIR = path.join(DATA_DIR, 'uploads');
const DB_FILE = path.join(DATA_DIR, 'arsiv.db');
const DEFAULT_PASSWORD = 'arsiv2026';

function reset() {
  if (!fs.existsSync(DB_FILE)) {
    console.log('  Veritabanı yok — zaten temiz. Sunucuyu başlattığınızda yenisi oluşur.');
    return;
  }

  const db = new DatabaseSync(DB_FILE);
  db.exec('PRAGMA foreign_keys = ON');

  const before = {
    persons: db.prepare('SELECT COUNT(*) c FROM persons').get().c,
    photos: db.prepare('SELECT COUNT(*) c FROM photos').get().c,
    users: db.prepare('SELECT COUNT(*) c FROM users').get().c,
  };

  db.exec('DELETE FROM photos');
  db.exec('DELETE FROM persons');
  db.exec("DELETE FROM users WHERE username <> 'admin'");
  // Acik oturumlar da dusurulur (tablo eski veritabaninda olmayabilir)
  try { db.exec('DELETE FROM sessions'); } catch { /* tablo yoksa */ }

  // Kimlik sayaçlarını sıfırla (yeni fotoğraflar 1'den başlasın)
  try { db.exec("DELETE FROM sqlite_sequence WHERE name IN ('photos')"); } catch { /* tablo yoksa */ }

  // Admin parolasını varsayılana döndür
  const crypto = require('crypto');
  const salt = crypto.randomBytes(16).toString('hex');
  const hash = crypto.scryptSync(DEFAULT_PASSWORD, salt, 64).toString('hex');
  const admin = db.prepare("SELECT 1 FROM users WHERE username = 'admin'").get();
  if (admin) {
    db.prepare("UPDATE users SET salt = ?, hash = ?, active = 1, role = 'admin', last_login_at = NULL WHERE username = 'admin'")
      .run(salt, hash);
  } else {
    db.prepare(
      `INSERT INTO users (username, full_name, role, salt, hash, active, created_at)
       VALUES ('admin', 'Sistem Yöneticisi', 'admin', ?, ?, 1, ?)`
    ).run(salt, hash, new Date().toISOString());
  }

  db.exec('VACUUM');
  db.close();

  // Yüklenmiş fotoğraf klasörlerini sil
  let removedDirs = 0;
  if (fs.existsSync(UPLOAD_DIR)) {
    for (const entry of fs.readdirSync(UPLOAD_DIR)) {
      fs.rmSync(path.join(UPLOAD_DIR, entry), { recursive: true, force: true });
      removedDirs++;
    }
  }
  fs.mkdirSync(UPLOAD_DIR, { recursive: true });

  // Eski sürümden kalan yapılandırma dosyası
  fs.rmSync(path.join(DATA_DIR, 'config.json.eski'), { force: true });

  console.log('\n  Arşiv sıfırlandı:');
  console.log(`    ${before.persons} kişi kaydı silindi`);
  console.log(`    ${before.photos} fotoğraf kaydı ve ${removedDirs} klasör silindi`);
  console.log(`    ${before.users - 1} ek kullanıcı silindi (admin korundu)`);
  console.log(`\n    Giriş → kullanıcı: admin   parola: ${DEFAULT_PASSWORD}\n`);
}

if (process.argv.includes('--evet')) {
  reset();
} else {
  const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
  rl.question(
    '\n  DİKKAT: Tüm kişi kayıtları, fotoğraflar ve admin dışındaki kullanıcılar silinecek.\n' +
      '  Devam etmek için "evet" yazın: ',
    (answer) => {
      rl.close();
      if (answer.trim().toLowerCase() === 'evet') reset();
      else console.log('  İşlem iptal edildi.\n');
    }
  );
}
