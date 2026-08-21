/* =================================================== Ice aktarma islemleri
 * Desteklenen bicimler: .csv, .xlsx/.xls, .json (tam yedek)
 * Sutun basliklari Turkce/Ingilizce varyantlariyla eslestirilir.
 */
const Importer = (() => {
  /**
   * Baslik eslestirme icin normallestirme: Turkce karakterler ASCII karsiligina
   * indirgenir, bosluk/ayirici isaretler atilir. ("Açıklama" -> "aciklama",
   * "İsim-Soyisim" -> "isimsoyisim", "ID" -> "id")
   */
  const norm = (s) =>
    String(s == null ? '' : s)
      .replace(/[İIı]/g, 'i').replace(/[Şş]/g, 's').replace(/[Ğğ]/g, 'g')
      .replace(/[Üü]/g, 'u').replace(/[Öö]/g, 'o').replace(/[Çç]/g, 'c')
      .toLowerCase()
      .replace(/[\s._-]/g, '');

  const FIELD_ALIASES = {
    id:          ['id', 'kimlik', 'kayitno', 'sicil', 'sicilno', 'no'],
    tc:          ['tc', 'tckimlikno', 'tckn', 'tcno', 'tckimlik', 'kimlikno'],
    full_name:   ['isimsoyisim', 'adsoyad', 'adisoyadi', 'isim', 'ad', 'name', 'fullname', 'adsoyadi'],
    department:  ['departman', 'department', 'bolum', 'birim'],
    description: ['aciklama', 'description', 'not', 'notlar', 'aciklamalar'],
    active:      ['aktiflik', 'aktif', 'durum', 'active', 'aktifmi'],
    signed_doc:  ['imzalievrak', 'imzali', 'evrak', 'imzalievrakvarmi', 'signeddoc', 'signed'],
    created_at:  ['kayittarihi', 'createdat', 'tarih'],
  };

  /** "Evet/Var/Aktif/1" gibi degerleri 1/0'a cevirir (sunucudaki kuralin ayni). */
  function toFlag(value, fallback) {
    const s = norm(value);
    if (s === '') return fallback;
    if (['1', 'true', 'evet', 'var', 'aktif', 'e', 'v', 'yes', 'x'].includes(s)) return 1;
    if (['0', 'false', 'hayir', 'yok', 'pasif', 'h', 'y', 'no'].includes(s)) return 0;
    return fallback;
  }

  function mapHeaders(headers) {
    const map = {};
    headers.forEach((h, i) => {
      const n = norm(h);
      for (const [field, aliases] of Object.entries(FIELD_ALIASES)) {
        if (map[field] === undefined && aliases.includes(n)) map[field] = i;
      }
    });
    return map;
  }

  /* --------------------------------------------------------- CSV ayristirici */
  function parseCSV(text) {
    if (text.charCodeAt(0) === 0xfeff) text = text.slice(1);
    const firstLine = text.split(/\r?\n/)[0] || '';
    const counts = { ';': 0, ',': 0, '\t': 0 };
    let inQ = false;
    for (const ch of firstLine) {
      if (ch === '"') inQ = !inQ;
      else if (!inQ && counts[ch] !== undefined) counts[ch]++;
    }
    const best = Object.entries(counts).sort((a, b) => b[1] - a[1])[0];
    const delim = best[1] > 0 ? best[0] : ';';

    const rows = [];
    let row = [], field = '', quoted = false;
    for (let i = 0; i < text.length; i++) {
      const c = text[i];
      if (quoted) {
        if (c === '"') {
          if (text[i + 1] === '"') { field += '"'; i++; }
          else quoted = false;
        } else field += c;
      } else if (c === '"') quoted = true;
      else if (c === delim) { row.push(field); field = ''; }
      else if (c === '\n') { row.push(field); rows.push(row); row = []; field = ''; }
      else if (c !== '\r') field += c;
    }
    if (field !== '' || row.length) { row.push(field); rows.push(row); }
    return rows.filter((r) => r.some((v) => String(v).trim() !== ''));
  }

  /* --------------------------------------------------------- dosya okuma */
  async function readFile(file) {
    const name = file.name.toLowerCase();

    if (name.endsWith('.json')) {
      const data = JSON.parse(await file.text());
      const list = Array.isArray(data) ? data : data.persons || [];
      return list.map((p) => ({
        id: p.id, tc: p.tc,
        full_name: p.full_name || p.fullName || p.name,
        department: p.department, description: p.description,
        active: toFlag(p.active, 1),
        signed_doc: toFlag(p.signed_doc ?? p.signedDoc, 0),
        created_at: p.created_at,
      }));
    }

    let matrix;
    if (name.endsWith('.csv') || name.endsWith('.txt')) {
      matrix = parseCSV(await file.text());
    } else {
      const wb = XLSX.read(await file.arrayBuffer(), { type: 'array', cellDates: true });
      const ws = wb.Sheets[wb.SheetNames[0]];
      matrix = XLSX.utils.sheet_to_json(ws, { header: 1, blankrows: false, raw: false });
    }
    if (!matrix.length) return [];

    const map = mapHeaders(matrix[0]);
    if (map.id === undefined && map.tc === undefined && map.full_name === undefined)
      throw new Error(
        'Sütun başlıkları tanınamadı. İlk satır şu başlıkları içermelidir: ID, TC, İsim-Soyisim, Departman, Açıklama.'
      );

    const pick = (row, field) => (map[field] === undefined ? '' : String(row[map[field]] ?? '').trim());
    // Dosyada sutun yoksa alan HIC gonderilmez (undefined): yeni kayitta
    // varsayilan uygulanir, "guncelle" modunda kayittaki deger korunur.
    // Aksi halde eksik sutunlar mevcut departman/aciklama bilgisini silerdi.
    const optional = (row, field) => (map[field] === undefined ? undefined : pick(row, field));

    return matrix.slice(1).map((row) => ({
      id: pick(row, 'id'),
      tc: pick(row, 'tc').replace(/\D/g, ''),
      full_name: pick(row, 'full_name'),
      department: optional(row, 'department'),
      description: optional(row, 'description'),
      active: map.active === undefined ? undefined : toFlag(pick(row, 'active'), 1),
      signed_doc: map.signed_doc === undefined ? undefined : toFlag(pick(row, 'signed_doc'), 0),
      created_at: optional(row, 'created_at'),
    }));
  }

  /* --------------------------------------------------------- dogrulama */
  /**
   * Iki ayri kategori:
   *   errors   - satir aktarilamaz (ID/isim eksik, TC 11 hane degil)
   *   warnings - satir aktarilir ama sari uyari ile isaretlenir. Eski
   *              kayitlarin tasinabilmesi icin TC algoritma dogrulamasi
   *              burada engelleyici degildir; arsiv listesinde de ⚠ ile
   *              gorunur, boylece sonradan duzeltilebilir.
   */
  function validateRow(r) {
    const errors = [];
    const warnings = [];
    if (!r.id) errors.push('ID boş');
    if (!/^\d{11}$/.test(r.tc || '')) errors.push('TC 11 hane değil');
    else if (!U.isValidTCKN(r.tc)) warnings.push('TC doğrulamadan geçmedi');
    if (!r.full_name) errors.push('İsim boş');
    return { errors, warnings };
  }

  /* --------------------------------------------------------- akis */
  async function run(file, onDone) {
    let rows;
    try {
      rows = await readFile(file);
    } catch (err) {
      return U.toast(err.message, 'error', 6000);
    }
    if (!rows.length) return U.toast('Dosyada içe aktarılacak satır bulunamadı.', 'warn');

    const checked = rows.map((r) => {
      const { errors, warnings } = validateRow(r);
      return { data: r, errors, warnings };
    });
    const okCount = checked.filter((c) => !c.errors.length).length;
    const badCount = checked.length - okCount;
    const warnCount = checked.filter((c) => !c.errors.length && c.warnings.length).length;

    const previewRows = checked
      .slice(0, 60)
      .map((c, i) => {
        const state = c.errors.length ? 'bad' : c.warnings.length ? 'warn' : '';
        const result = c.errors.length
          ? U.escapeHtml(c.errors.join(', '))
          : c.warnings.length
            ? '⚠ ' + U.escapeHtml(c.warnings.join(', '))
            : '✓';
        // undefined = dosyada o sutun yok; mevcut kayittaki deger korunacak
        const keep = '<span class="unchanged">değişmez</span>';
        return `
        <tr class="${state}">
          <td>${i + 1}</td>
          <td>${U.escapeHtml(c.data.id)}</td>
          <td>${U.escapeHtml(c.data.tc)}</td>
          <td>${U.escapeHtml(c.data.full_name)}</td>
          <td>${c.data.department === undefined ? keep : U.escapeHtml(c.data.department)}</td>
          <td>${c.data.active === undefined ? keep : c.data.active ? 'Aktif' : 'Pasif'}</td>
          <td>${c.data.signed_doc === undefined ? keep : c.data.signed_doc ? 'Var' : 'Yok'}</td>
          <td>${c.data.description === undefined ? keep : U.escapeHtml(U.truncate(c.data.description, 30))}</td>
          <td>${result}</td>
        </tr>`;
      })
      .join('');

    const bodyHTML = `
      <div class="import-summary">
        <span class="chip2">📄 ${U.escapeHtml(file.name)}</span>
        <span class="chip2 ok">${okCount} geçerli satır</span>
        ${warnCount ? `<span class="chip2 warn">${warnCount} satırda TC uyarısı (yine de aktarılır)</span>` : ''}
        ${badCount ? `<span class="chip2 bad">${badCount} hatalı satır (atlanacak)</span>` : ''}
      </div>
      ${
        warnCount
          ? `<p class="import-note">⚠ T.C. Kimlik No doğrulamasından geçmeyen ${warnCount} satır var.
               Bu kayıtlar aktarılır ve arşiv listesinde sarı ⚠ işaretiyle görünür; sonradan
               düzenleyerek numarayı düzeltebilirsiniz.</p>`
          : ''
      }
      <label>Aynı ID zaten kayıtlıysa:</label>
      <div class="radio-row">
        <label><input type="radio" name="impMode" value="skip" checked> Atla (mevcut kaydı koru)</label>
        <label><input type="radio" name="impMode" value="update"> Güncelle (üzerine yaz)</label>
      </div>
      <label>Önizleme ${checked.length > 60 ? '(ilk 60 satır)' : ''}</label>
      <div style="max-height:320px;overflow:auto;border:1px solid var(--border);border-radius:8px">
        <table class="preview-table">
          <thead><tr><th>#</th><th>ID</th><th>TC</th><th>İsim-Soyisim</th><th>Departman</th><th>Aktiflik</th><th>İmzalı</th><th>Açıklama</th><th>Sonuç</th></tr></thead>
          <tbody>${previewRows}</tbody>
        </table>
      </div>`;

    const backdropRef = { el: null };
    const confirmed = await U.modal({
      title: 'İçe Aktarma Önizlemesi',
      message: `${checked.length} satır okundu. Onaylarsanız geçerli satırlar arşive eklenecek.`,
      bodyHTML,
      wide: true,
      onMount: (backdrop) => { backdropRef.el = backdrop; },
      buttons: [
        { text: 'Vazgeç', value: false },
        { text: `İçe Aktar (${okCount})`, value: true, cls: 'btn-primary' },
      ],
    });

    if (!confirmed || !okCount) return;

    const mode =
      (backdropRef.el && backdropRef.el.querySelector('input[name="impMode"]:checked')?.value) || 'skip';
    const payload = checked.filter((c) => !c.errors.length).map((c) => c.data);

    try {
      const res = await API.import(payload, mode);
      const parts = [];
      if (res.inserted) parts.push(`${res.inserted} yeni kayıt`);
      if (res.updated) parts.push(`${res.updated} güncelleme`);
      if (res.skipped) parts.push(`${res.skipped} atlandı`);
      if (warnCount) parts.push(`${warnCount} TC uyarısı`);
      if (badCount) parts.push(`${badCount} hatalı satır`);
      U.toast(`İçe aktarma tamamlandı: ${parts.join(', ') || 'değişiklik yok'}.`, 'success', 6000);
      if (onDone) onDone();
    } catch (err) {
      U.toast(err.message, 'error', 6000);
    }
  }

  return { run, readFile, parseCSV };
})();
