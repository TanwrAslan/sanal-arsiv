'use strict';

/** Girdi temizleme ve dogrulama kurallari. */

function clean(value) {
  return String(value == null ? '' : value).trim().replace(/\s+/g, ' ');
}

/**
 * Evet/hayir degerlerini 1/0'a cevirir. CSV/XLSX ice aktariminda
 * "Evet/Hayir", "Var/Yok", "Aktif/Pasif", "true/false", "1/0" kabul edilir.
 */
function toFlag(value, fallback = 0) {
  if (value === undefined || value === null || value === '') return fallback;
  if (typeof value === 'boolean') return value ? 1 : 0;
  if (typeof value === 'number') return value ? 1 : 0;

  const s = String(value).trim()
    .replace(/[İIı]/g, 'i').replace(/[Şş]/g, 's').replace(/[Çç]/g, 'c')
    .replace(/[Ğğ]/g, 'g').replace(/[Üü]/g, 'u').replace(/[Öö]/g, 'o')
    .toLowerCase();

  if (['1', 'true', 'evet', 'var', 'aktif', 'e', 'v', 'yes', 'x', '✓'].includes(s)) return 1;
  if (['0', 'false', 'hayir', 'yok', 'pasif', 'h', 'y', 'no', '-'].includes(s)) return 0;
  return fallback;
}

function normalizePerson(raw = {}) {
  return {
    id: clean(raw.id),
    tc: clean(raw.tc).replace(/\D/g, ''),
    full_name: clean(raw.full_name ?? raw.fullName ?? raw.name),
    department: clean(raw.department),
    description: String(raw.description == null ? '' : raw.description).trim(),
    // Alan hic gonderilmediyse undefined kalir: yeni kayitta varsayilan uygulanir,
    // guncellemede mevcut deger korunur (ice aktarma dosyasinda sutun yoksa silinmesin).
    active: raw.active === undefined || raw.active === null ? undefined : toFlag(raw.active, 1),
    signed_doc:
      (raw.signed_doc ?? raw.signedDoc) === undefined || (raw.signed_doc ?? raw.signedDoc) === null
        ? undefined
        : toFlag(raw.signed_doc ?? raw.signedDoc, 0),
    created_at: raw.created_at || undefined,
  };
}

/**
 * T.C. Kimlik No algoritma kontrolu (NVI dogrulama basamaklari).
 *
 * Elle girisde (POST/PUT) engelleyicidir: gecersiz numara kaydedilemez.
 * Toplu ice aktarimda engelleyici degildir; eski verilerin tasinabilmesi icin
 * satir yalnizca "uyarili" olarak isaretlenir.
 */
function isValidTCKN(tc) {
  if (!/^[1-9][0-9]{10}$/.test(tc)) return false;
  const d = tc.split('').map(Number);
  const oddSum = d[0] + d[2] + d[4] + d[6] + d[8];
  const evenSum = d[1] + d[3] + d[5] + d[7];
  const digit10 = (oddSum * 7 - evenSum) % 10;
  const digit11 = d.slice(0, 10).reduce((a, b) => a + b, 0) % 10;
  return digit10 === d[9] && digit11 === d[10];
}

/**
 * Zorunlu alan kontrolu.
 *
 * @param {object} data normalizePerson ciktisi
 * @param {{strictTc?: boolean}} [options] strictTc: TC algoritma dogrulamasi da
 *        engelleyici olsun mu? Elle giris/guncellemede true, toplu ice
 *        aktarimda false kullanilir.
 * @returns {string[]} hata mesajlari
 */
function validatePerson(data, options = {}) {
  const { strictTc = true } = options;
  const errors = [];

  if (!data.id) errors.push('ID zorunludur.');
  else if (data.id.length > 60) errors.push('ID en fazla 60 karakter olabilir.');

  if (!data.tc) errors.push('TC Kimlik No zorunludur.');
  else if (!/^[0-9]{11}$/.test(data.tc)) errors.push('TC Kimlik No 11 haneli olmalıdır.');
  else if (strictTc && !isValidTCKN(data.tc))
    errors.push('Geçerli bir T.C. Kimlik No giriniz (numara doğrulamadan geçmedi).');

  if (!data.full_name) errors.push('İsim-Soyisim zorunludur.');
  else if (data.full_name.length > 120)
    errors.push('İsim-Soyisim en fazla 120 karakter olabilir.');

  if (data.department.length > 80) errors.push('Departman en fazla 80 karakter olabilir.');
  if (data.description.length > 5000)
    errors.push('Açıklama en fazla 5000 karakter olabilir.');

  return errors;
}

module.exports = { clean, toFlag, normalizePerson, validatePerson, isValidTCKN };
