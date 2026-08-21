'use strict';

/**
 * Veri katmani. Tum SQL burada izole edilmistir; baska bir veritabanina
 * (PostgreSQL/MySQL) gecilmek istendiginde sadece bu dosya degistirilir.
 */

const path = require('path');
const fs = require('fs');
const { DatabaseSync } = require('node:sqlite');

const DATA_DIR = path.join(__dirname, '..', 'data');
const UPLOAD_DIR = path.join(DATA_DIR, 'uploads');
const DB_FILE = path.join(DATA_DIR, 'arsiv.db');

fs.mkdirSync(UPLOAD_DIR, { recursive: true });

const db = new DatabaseSync(DB_FILE);

db.exec(`
  PRAGMA journal_mode = WAL;
  PRAGMA foreign_keys = ON;

  CREATE TABLE IF NOT EXISTS persons (
    id          TEXT PRIMARY KEY,
    tc          TEXT NOT NULL,
    full_name   TEXT NOT NULL,
    department  TEXT NOT NULL DEFAULT '',
    description TEXT NOT NULL DEFAULT '',
    created_at  TEXT NOT NULL,
    updated_at  TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS photos (
    id            INTEGER PRIMARY KEY AUTOINCREMENT,
    person_id     TEXT NOT NULL,
    filename      TEXT NOT NULL,
    original_name TEXT NOT NULL,
    mime          TEXT NOT NULL,
    size          INTEGER NOT NULL,
    uploaded_at   TEXT NOT NULL,
    FOREIGN KEY (person_id) REFERENCES persons(id) ON DELETE CASCADE
  );

  CREATE TABLE IF NOT EXISTS users (
    username      TEXT PRIMARY KEY,
    full_name     TEXT NOT NULL DEFAULT '',
    role          TEXT NOT NULL DEFAULT 'viewer',
    salt          TEXT NOT NULL,
    hash          TEXT NOT NULL,
    active        INTEGER NOT NULL DEFAULT 1,
    created_at    TEXT NOT NULL,
    created_by    TEXT,
    last_login_at TEXT
  );

  CREATE TABLE IF NOT EXISTS sessions (
    sid        TEXT PRIMARY KEY,
    username   TEXT NOT NULL,
    expires_at INTEGER NOT NULL,
    created_at TEXT NOT NULL,
    FOREIGN KEY (username) REFERENCES users(username) ON DELETE CASCADE
  );

  CREATE INDEX IF NOT EXISTS idx_photos_person   ON photos(person_id);
  CREATE INDEX IF NOT EXISTS idx_persons_dept    ON persons(department);
  CREATE INDEX IF NOT EXISTS idx_persons_name    ON persons(full_name);
  CREATE INDEX IF NOT EXISTS idx_sessions_user   ON sessions(username);
  CREATE INDEX IF NOT EXISTS idx_sessions_expiry ON sessions(expires_at);
`);

/* ---------------------------------------------------------- migrasyon --- */

/** Var olan veritabanlarina eksik kolonlari ekler. */
function ensureColumn(table, column, ddl) {
  const cols = db.prepare(`PRAGMA table_info(${table})`).all().map((c) => c.name);
  if (!cols.includes(column)) db.exec(`ALTER TABLE ${table} ADD COLUMN ${column} ${ddl}`);
}

ensureColumn('persons', 'created_by', 'TEXT');
ensureColumn('persons', 'updated_by', 'TEXT');
// Durum alanlari: 1/0. Yetkili kullanici tarafindan degistirilebilir.
ensureColumn('persons', 'active', 'INTEGER NOT NULL DEFAULT 1');
ensureColumn('persons', 'signed_doc', 'INTEGER NOT NULL DEFAULT 0');
ensureColumn('photos', 'uploaded_by', 'TEXT');
ensureColumn('photos', 'sort_order', 'INTEGER NOT NULL DEFAULT 0');

// Sirasiz kalan eski fotograflara ekleme sirasina gore sira numarasi ver
db.exec(`
  UPDATE photos SET sort_order = id
  WHERE sort_order = 0 AND person_id IN (
    SELECT person_id FROM photos GROUP BY person_id HAVING COUNT(*) > 1 AND MAX(sort_order) = 0
  )
`);

const nowISO = () => new Date().toISOString();

/* ------------------------------------------------------------------ */
/* Kisiler                                                             */
/* ------------------------------------------------------------------ */

/**
 * Turkce'ye duyarli kucuk harfe cevirme. SQLite'in lower() fonksiyonu yalnizca
 * ASCII calistigi icin serbest metin aramasi JS tarafinda yapilir.
 */
function trLower(s) {
  return String(s == null ? '' : s)
    .replace(/İ/g, 'i')
    .replace(/I/g, 'ı')
    .toLocaleLowerCase('tr-TR');
}

const escapeRegExp = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/**
 * TC Kimlik No araması. Numarayı tam ve bitişik yazma zorunluluğu yoktur:
 *
 *   "146"           parçadan arar
 *   "100 000 01 46" boşluk, nokta, tire ve eğik çizgi yok sayılır
 *   "123******01"   ekranda görünen maskeli biçim de eşleşir
 *                   (her yıldız bir rakamın yerini tutar)
 *
 * Yalnızca rakam ve ayıraçlardan oluşan sorgular TC araması sayılır; isim gibi
 * metinler zaten normal "içerir" aramasıyla bulunur.
 */
function tcMatches(tc, query) {
  const value = String(tc == null ? '' : tc);
  if (!value) return false;

  const q = String(query == null ? '' : query).trim();
  if (!q || !/^[\d\s.\-/*]+$/.test(q)) return false;

  // Yalnizca yildizdan olusan bir sorgu ("***") her kayda uyacagi icin
  // en az bir rakam aranir.
  const compact = q.replace(/[\s.\-/]/g, '');
  if (!compact || !/\d/.test(compact)) return false;

  if (!compact.includes('*')) return value.includes(compact);

  // Maskeli biçim: "123******01" -> /123\d\d\d\d\d\d01/
  const pattern = compact.split('*').map(escapeRegExp).join('\\d');
  try {
    return new RegExp(pattern).test(value);
  } catch {
    return false; // beklenmedik bir desen aramayi bozmasin
  }
}

/**
 * Filtreli kisi listesi.
 * @param {{q?:string, department?:string, dateFrom?:string, dateTo?:string,
 *          hasPhoto?:string, sort?:string, dir?:string}} f
 */
function listPersons(f = {}) {
  const where = [];
  const params = {};

  if (f.department) {
    where.push('p.department = :department');
    params.department = f.department;
  }
  if (f.dateFrom) {
    where.push('date(p.created_at) >= date(:dateFrom)');
    params.dateFrom = f.dateFrom;
  }
  if (f.dateTo) {
    where.push('date(p.created_at) <= date(:dateTo)');
    params.dateTo = f.dateTo;
  }

  const photoCountExpr = '(SELECT COUNT(*) FROM photos ph WHERE ph.person_id = p.id)';
  if (f.hasPhoto === 'yes') where.push(`${photoCountExpr} > 0`);
  if (f.hasPhoto === 'no') where.push(`${photoCountExpr} = 0`);

  if (f.active === 'yes') where.push('p.active = 1');
  if (f.active === 'no') where.push('p.active = 0');
  if (f.signedDoc === 'yes') where.push('p.signed_doc = 1');
  if (f.signedDoc === 'no') where.push('p.signed_doc = 0');

  const sortable = {
    id: 'p.id',
    tc: 'p.tc',
    full_name: 'p.full_name',
    department: 'p.department',
    photo_count: 'photo_count',
    created_at: 'p.created_at',
    updated_at: 'p.updated_at',
    updated_by: 'p.updated_by',
    active: 'p.active',
    signed_doc: 'p.signed_doc',
  };
  const orderCol = sortable[f.sort] || 'p.created_at';
  const orderDir = String(f.dir).toLowerCase() === 'asc' ? 'ASC' : 'DESC';

  const sql = `
    SELECT p.*, ${photoCountExpr} AS photo_count
    FROM persons p
    ${where.length ? 'WHERE ' + where.join(' AND ') : ''}
    ORDER BY ${orderCol} ${orderDir}
  `;
  let rows = db.prepare(sql).all(params);

  const q = f.q && f.q.trim();
  if (q) {
    const needle = trLower(q);
    rows = rows.filter(
      (r) =>
        [r.id, r.tc, r.full_name, r.department, r.description].some((v) =>
          trLower(v).includes(needle)
        ) || tcMatches(r.tc, q)
    );
  }

  // Metin sutunlarinda Turkce alfabetik siralama (SQLite ORDER BY ASCII bazlidir)
  if (['full_name', 'department', 'id', 'tc', 'updated_by'].includes(f.sort)) {
    const mul = orderDir === 'ASC' ? 1 : -1;
    rows.sort((a, b) => mul * String(a[f.sort] ?? '').localeCompare(String(b[f.sort] ?? ''), 'tr'));
  }
  return rows;
}

function getPerson(id) {
  const person = db
    .prepare(
      `SELECT p.*, (SELECT COUNT(*) FROM photos ph WHERE ph.person_id = p.id) AS photo_count
       FROM persons p WHERE p.id = ?`
    )
    .get(id);
  if (!person) return null;
  person.photos = listPhotos(id);
  return person;
}

function personExists(id) {
  return !!db.prepare('SELECT 1 FROM persons WHERE id = ?').get(id);
}

/**
 * Ayni TC Kimlik No'ya sahip diger kayitlar. Ayni kisinin birden fazla kez
 * girilmesi genellikle bir hatadir; kayit engellenmez ama kullaniciya
 * uyari gosterilir (bir kisinin farkli birimlerde iki kaydi olabilir).
 *
 * @param {string} tc
 * @param {string} [exceptId] Guncellenen kaydin kendisi haric tutulur
 */
function personsWithTc(tc, exceptId = null) {
  if (!tc) return [];
  return db
    .prepare(
      `SELECT id, full_name, department FROM persons
       WHERE tc = ? AND (? IS NULL OR id <> ?)
       ORDER BY created_at LIMIT 20`
    )
    .all(tc, exceptId, exceptId);
}

function createPerson(data, actor = null) {
  const ts = nowISO();
  db.prepare(
    `INSERT INTO persons (id, tc, full_name, department, description,
                          active, signed_doc, created_at, updated_at, created_by, updated_by)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  ).run(
    data.id,
    data.tc,
    data.full_name,
    data.department || '',
    data.description || '',
    data.active === undefined ? 1 : data.active ? 1 : 0,   // yeni kayit varsayilan: aktif
    data.signed_doc === undefined ? 0 : data.signed_doc ? 1 : 0,
    data.created_at || ts,
    ts,
    actor,
    actor
  );
  return getPerson(data.id);
}

function updatePerson(id, data, actor = null) {
  // Gonderilmeyen (undefined) alanlarin mevcut degeri korunur. Bu ozellikle
  // ice aktarma icin onemlidir: dosyada "Departman" sutunu yoksa kayittaki
  // departman silinmemelidir. Bos dize ('') gonderilmesi bilincli bir
  // temizlemedir ve uygulanir.
  const sets = ['tc = ?', 'full_name = ?'];
  const values = [data.tc, data.full_name];

  if (data.department !== undefined) { sets.push('department = ?'); values.push(data.department); }
  if (data.description !== undefined) { sets.push('description = ?'); values.push(data.description); }
  if (data.active !== undefined) { sets.push('active = ?'); values.push(data.active ? 1 : 0); }
  if (data.signed_doc !== undefined) { sets.push('signed_doc = ?'); values.push(data.signed_doc ? 1 : 0); }

  sets.push('updated_at = ?', 'updated_by = ?');
  values.push(nowISO(), actor, id);

  db.prepare(`UPDATE persons SET ${sets.join(', ')} WHERE id = ?`).run(...values);
  return getPerson(id);
}

/** Yalnizca durum alanlarini gunceller (tablodan hizli degistirme icin). */
function setPersonFlags(id, flags, actor = null) {
  const sets = [];
  const values = [];
  if (flags.active !== undefined) { sets.push('active = ?'); values.push(flags.active ? 1 : 0); }
  if (flags.signed_doc !== undefined) { sets.push('signed_doc = ?'); values.push(flags.signed_doc ? 1 : 0); }
  if (!sets.length) return getPerson(id);

  sets.push('updated_at = ?', 'updated_by = ?');
  values.push(nowISO(), actor, id);
  db.prepare(`UPDATE persons SET ${sets.join(', ')} WHERE id = ?`).run(...values);
  return getPerson(id);
}

/** Fotograf degisikliklerinde kaydin guncelleme damgasini tazeler. */
function touchPerson(id, actor = null) {
  db.prepare('UPDATE persons SET updated_at = ?, updated_by = ? WHERE id = ?').run(
    nowISO(),
    actor,
    id
  );
}

function deletePerson(id) {
  const photos = listPhotos(id);
  db.prepare('DELETE FROM persons WHERE id = ?').run(id);
  return photos; // cagiran taraf dosyalari siler
}

/* ------------------------------------------------------------------ */
/* Fotograflar                                                         */
/* ------------------------------------------------------------------ */

function listPhotos(personId) {
  return db
    .prepare('SELECT * FROM photos WHERE person_id = ? ORDER BY sort_order ASC, id ASC')
    .all(personId);
}

function addPhoto(personId, file, actor = null) {
  const next =
    db.prepare('SELECT COALESCE(MAX(sort_order), 0) + 1 AS n FROM photos WHERE person_id = ?')
      .get(personId).n;
  const info = db
    .prepare(
      `INSERT INTO photos (person_id, filename, original_name, mime, size,
                           uploaded_at, uploaded_by, sort_order)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
    )
    .run(personId, file.filename, file.originalname, file.mimetype, file.size, nowISO(), actor, next);
  return db.prepare('SELECT * FROM photos WHERE id = ?').get(info.lastInsertRowid);
}

function getPhoto(photoId) {
  return db.prepare('SELECT * FROM photos WHERE id = ?').get(photoId);
}

/** Fotografin dosyasini degistirir; sirasi ve kimligi korunur. */
function replacePhotoFile(photoId, file, actor = null) {
  db.prepare(
    `UPDATE photos
     SET filename = ?, original_name = ?, mime = ?, size = ?, uploaded_at = ?, uploaded_by = ?
     WHERE id = ?`
  ).run(file.filename, file.originalname, file.mimetype, file.size, nowISO(), actor, photoId);
  return getPhoto(photoId);
}

function deletePhoto(photoId) {
  const photo = getPhoto(photoId);
  if (photo) db.prepare('DELETE FROM photos WHERE id = ?').run(photoId);
  return photo;
}

/** Verilen kimlik sirasina gore fotograflari yeniden siralar. */
function reorderPhotos(personId, orderedIds) {
  const stmt = db.prepare('UPDATE photos SET sort_order = ? WHERE id = ? AND person_id = ?');
  db.exec('BEGIN');
  try {
    orderedIds.forEach((photoId, i) => stmt.run(i + 1, Number(photoId), personId));
    db.exec('COMMIT');
  } catch (err) {
    db.exec('ROLLBACK');
    throw err;
  }
  return listPhotos(personId);
}

/* ------------------------------------------------------------------ */
/* Kullanicilar                                                        */
/* ------------------------------------------------------------------ */

const ROLES = ['admin', 'editor', 'viewer'];

function listUsers() {
  return db
    .prepare(
      `SELECT username, full_name, role, active, created_at, created_by, last_login_at
       FROM users ORDER BY role, username COLLATE NOCASE`
    )
    .all();
}

function getUser(username) {
  return db.prepare('SELECT * FROM users WHERE username = ?').get(username);
}

function userCount() {
  return db.prepare('SELECT COUNT(*) AS c FROM users').get().c;
}

function adminCount() {
  return db.prepare("SELECT COUNT(*) AS c FROM users WHERE role = 'admin' AND active = 1").get().c;
}

function createUser({ username, full_name, role, salt, hash, created_by }) {
  db.prepare(
    `INSERT INTO users (username, full_name, role, salt, hash, active, created_at, created_by)
     VALUES (?, ?, ?, ?, ?, 1, ?, ?)`
  ).run(username, full_name || '', role, salt, hash, nowISO(), created_by || null);
  return listUsers().find((u) => u.username === username);
}

function updateUser(username, fields) {
  const allowed = ['full_name', 'role', 'active'];
  const sets = [];
  const values = [];
  for (const key of allowed) {
    if (fields[key] !== undefined) {
      sets.push(`${key} = ?`);
      values.push(key === 'active' ? (fields[key] ? 1 : 0) : fields[key]);
    }
  }
  if (!sets.length) return getUser(username);
  values.push(username);
  db.prepare(`UPDATE users SET ${sets.join(', ')} WHERE username = ?`).run(...values);
  return listUsers().find((u) => u.username === username);
}

function setUserPassword(username, salt, hash) {
  db.prepare('UPDATE users SET salt = ?, hash = ? WHERE username = ?').run(salt, hash, username);
}

function markLogin(username) {
  db.prepare('UPDATE users SET last_login_at = ? WHERE username = ?').run(nowISO(), username);
}

function deleteUser(username) {
  db.prepare('DELETE FROM users WHERE username = ?').run(username);
}

/* ------------------------------------------------------------------ */
/* Oturumlar                                                           */
/* ------------------------------------------------------------------ */

/**
 * Oturumlar veritabaninda tutulur; boylece sunucu yeniden baslatildiginda
 * kullanicilar oturumlarini kaybetmez.
 */

function createSession(sid, username, expiresAt) {
  db.prepare(
    'INSERT INTO sessions (sid, username, expires_at, created_at) VALUES (?, ?, ?, ?)'
  ).run(sid, username, expiresAt, nowISO());
}

function getSession(sid) {
  return db.prepare('SELECT * FROM sessions WHERE sid = ?').get(sid) || null;
}

/** Kayan sure: her istekte bitis zamani ileri alinir. */
function touchSession(sid, expiresAt) {
  db.prepare('UPDATE sessions SET expires_at = ? WHERE sid = ?').run(expiresAt, sid);
}

function deleteSession(sid) {
  db.prepare('DELETE FROM sessions WHERE sid = ?').run(sid);
}

function deleteUserSessions(username) {
  db.prepare('DELETE FROM sessions WHERE username = ?').run(username);
}

/** Suresi dolmus oturumlari temizler. */
function purgeExpiredSessions(now = Date.now()) {
  return db.prepare('DELETE FROM sessions WHERE expires_at < ?').run(now).changes;
}

/* ------------------------------------------------------------------ */
/* Yardimci                                                            */
/* ------------------------------------------------------------------ */

function listDepartments() {
  return db
    .prepare(
      `SELECT DISTINCT department FROM persons
       WHERE department <> '' ORDER BY department COLLATE NOCASE`
    )
    .all()
    .map((r) => r.department);
}

function stats() {
  return db
    .prepare(
      `SELECT
         (SELECT COUNT(*) FROM persons) AS person_count,
         (SELECT COUNT(*) FROM photos)  AS photo_count,
         (SELECT COUNT(DISTINCT department) FROM persons WHERE department <> '') AS dept_count,
         (SELECT COUNT(*) FROM users WHERE active = 1) AS user_count,
         (SELECT COUNT(*) FROM persons WHERE active = 1) AS active_count,
         (SELECT COUNT(*) FROM persons WHERE signed_doc = 1) AS signed_count`
    )
    .get();
}

/** Toplu ice aktarim. mode: 'skip' | 'update' */
function bulkUpsert(rows, mode = 'skip', actor = null) {
  const result = { inserted: 0, updated: 0, skipped: 0, errors: [] };
  db.exec('BEGIN');
  try {
    for (const [i, row] of rows.entries()) {
      try {
        if (personExists(row.id)) {
          if (mode === 'update') {
            updatePerson(row.id, row, actor);
            result.updated++;
          } else {
            result.skipped++;
          }
        } else {
          createPerson(row, actor);
          result.inserted++;
        }
      } catch (err) {
        result.errors.push({ row: i + 1, id: row.id, message: err.message });
      }
    }
    db.exec('COMMIT');
  } catch (err) {
    db.exec('ROLLBACK');
    throw err;
  }
  return result;
}

module.exports = {
  DATA_DIR,
  UPLOAD_DIR,
  ROLES,
  trLower,
  tcMatches,
  /* kisiler */
  listPersons,
  getPerson,
  personExists,
  personsWithTc,
  createPerson,
  updatePerson,
  setPersonFlags,
  touchPerson,
  deletePerson,
  /* fotograflar */
  listPhotos,
  addPhoto,
  getPhoto,
  replacePhotoFile,
  deletePhoto,
  reorderPhotos,
  /* kullanicilar */
  listUsers,
  getUser,
  userCount,
  adminCount,
  createUser,
  updateUser,
  setUserPassword,
  markLogin,
  deleteUser,
  /* oturumlar */
  createSession,
  getSession,
  touchSession,
  deleteSession,
  deleteUserSessions,
  purgeExpiredSessions,
  /* yardimci */
  listDepartments,
  stats,
  bulkUpsert,
};
