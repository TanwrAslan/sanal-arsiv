'use strict';

/**
 * Tutarlı yedek alır — SUNUCU ÇALIŞIRKEN de güvenlidir.
 *
 * Neden ayrı bir betik?
 * Veritabanı WAL kipinde çalışır: son yazılan kayıtlar bir süre `arsiv.db`
 * yerine `arsiv.db-wal` dosyasında durur. Sunucu çalışırken `data` klasörünü
 * elle kopyalamak, kopyalama sırasında yazılan bir kaydın yarısını almaya
 * (bozuk yedek) yol açabilir. Bu betik SQLite'ın `VACUUM INTO` komutuyla
 * tek parça, tutarlı bir anlık görüntü alır ve fotoğrafları da kopyalar.
 *
 * Kullanım:
 *   node scripts/yedekle.js                  -> yedekler/2026-08-21_1530/
 *   node scripts/yedekle.js D:\Yedek         -> D:\Yedek\2026-08-21_1530/
 *   node scripts/yedekle.js --sadece-veritabani
 */

const fs = require('fs');
const path = require('path');
const { DatabaseSync } = require('node:sqlite');

const PROJECT_DIR = path.join(__dirname, '..');
const DATA_DIR = path.join(PROJECT_DIR, 'data');
const DB_FILE = path.join(DATA_DIR, 'arsiv.db');
const UPLOAD_DIR = path.join(DATA_DIR, 'uploads');

const args = process.argv.slice(2);
const onlyDb = args.includes('--sadece-veritabani');
const targetRoot = args.find((a) => !a.startsWith('--')) || path.join(PROJECT_DIR, 'yedekler');

function stamp() {
  const d = new Date();
  const p = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}_${p(d.getHours())}${p(d.getMinutes())}`;
}

function formatBytes(bytes) {
  const units = ['B', 'KB', 'MB', 'GB'];
  let i = 0;
  let n = bytes;
  while (n >= 1024 && i < units.length - 1) { n /= 1024; i++; }
  return `${n.toFixed(i ? 1 : 0)} ${units[i]}`;
}

/** Klasördeki tüm dosyaların toplam boyutu ve sayısı. */
function measure(dir) {
  let files = 0;
  let bytes = 0;
  if (!fs.existsSync(dir)) return { files, bytes };
  for (const entry of fs.readdirSync(dir, { withFileTypes: true, recursive: true })) {
    if (entry.isFile()) {
      files++;
      bytes += fs.statSync(path.join(entry.parentPath || entry.path, entry.name)).size;
    }
  }
  return { files, bytes };
}

function main() {
  if (!fs.existsSync(DB_FILE)) {
    console.error('\n  [X] Veritabanı bulunamadı:', DB_FILE);
    console.error('      Uygulama hiç çalıştırılmamış olabilir.\n');
    process.exit(1);
  }

  const outDir = path.join(targetRoot, stamp());
  if (fs.existsSync(outDir)) {
    console.error(`\n  [X] "${outDir}" zaten var. Bir dakika sonra tekrar deneyin.\n`);
    process.exit(1);
  }
  fs.mkdirSync(outDir, { recursive: true });

  console.log('\n  Yedekleniyor…');

  // 1) Veritabanının tutarlı anlık görüntüsü (WAL dahil, sunucu açıkken güvenli)
  const dbCopy = path.join(outDir, 'arsiv.db');
  const db = new DatabaseSync(DB_FILE, { readOnly: true });
  try {
    db.exec(`VACUUM INTO '${dbCopy.replace(/'/g, "''")}'`);
  } finally {
    db.close();
  }
  console.log(`    veritabanı  -> arsiv.db  (${formatBytes(fs.statSync(dbCopy).size)})`);

  // 2) Fotoğraflar
  if (!onlyDb) {
    const photoCopy = path.join(outDir, 'uploads');
    if (fs.existsSync(UPLOAD_DIR)) {
      fs.cpSync(UPLOAD_DIR, photoCopy, { recursive: true });
      const { files, bytes } = measure(photoCopy);
      console.log(`    fotoğraflar -> uploads/   (${files} dosya, ${formatBytes(bytes)})`);
    } else {
      fs.mkdirSync(photoCopy, { recursive: true });
      console.log('    fotoğraflar -> uploads/   (klasör boş)');
    }
  }

  // 3) Geri yükleme talimatı yedeğin yanında dursun
  fs.writeFileSync(
    path.join(outDir, 'GERI-YUKLEME.txt'),
    [
      'GERİ YÜKLEME',
      '============',
      '',
      `Yedek tarihi: ${new Date().toLocaleString('tr-TR')}`,
      '',
      '1. Sunucuyu DURDURUN.',
      '2. Projedeki "data" klasörünün içindekileri silin',
      '   (önce bir kenara kopyalayın).',
      '3. Bu klasördeki "arsiv.db" dosyasını ve "uploads" klasörünü',
      '   projedeki "data" klasörünün içine kopyalayın.',
      '4. Sunucuyu yeniden başlatın.',
      '',
      'NOT: arsiv.db-wal ve arsiv.db-shm dosyaları bu yedekte YOKTUR;',
      'olmaları da gerekmez — yedek tek parça ve tutarlıdır.',
      '',
    ].join('\n'),
    'utf8'
  );

  console.log(`\n  Tamamlandı:  ${outDir}\n`);
}

try {
  main();
} catch (err) {
  console.error('\n  [X] Yedekleme başarısız:', err.message, '\n');
  process.exit(1);
}
