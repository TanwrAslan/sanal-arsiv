/* ================================================= Disa aktarma islemleri
 * CSV  : UTF-8 BOM + noktali virgul (Turkce Excel varsayilani)
 * XLSX : SheetJS
 * PDF  : pdfmake (Roboto fontu Turkce karakterleri destekler)
 */
const Exporters = (() => {
  const BASE_COLUMNS = [
    { key: 'id',           label: 'ID',               width: 55 },
    { key: 'tc',           label: 'TC Kimlik No',     width: 75 },
    { key: 'full_name',    label: 'İsim-Soyisim',     width: 130 },
    { key: 'department',   label: 'Departman',        width: 95 },
    { key: 'description',  label: 'Açıklama',         width: 175 },
    { key: 'active',       label: 'Aktiflik',         width: 50, flag: ['Aktif', 'Pasif'] },
    { key: 'signed_doc',   label: 'İmzalı Evrak',     width: 55, flag: ['Var', 'Yok'] },
    { key: 'photo_count',  label: 'Fotoğraf Sayısı',  width: 45 },
    { key: 'created_at',   label: 'Kayıt Tarihi',     width: 80, date: true },
    { key: 'updated_at',   label: 'Son Güncelleme',   width: 80, date: true },
  ];

  /** "Son güncelleyen" sutunu yalnizca yonetici disa aktarimlarinda yer alir. */
  const AUDIT_COLUMN = { key: 'updated_by', label: 'Son Güncelleyen', width: 70 };

  /** Bu oturumda disa aktarilabilecek tum sutunlar. */
  const allColumns = () =>
    typeof Session !== 'undefined' && Session.isAdmin
      ? [...BASE_COLUMNS, AUDIT_COLUMN]
      : BASE_COLUMNS;

  const columns = allColumns;
  const COLUMNS = BASE_COLUMNS; // geriye donuk uyumluluk

  /** Hazir sutun kumeleri. */
  const PRESETS = {
    all:    { label: 'Tüm sütunlar',      keys: null },
    basic:  { label: 'Temel bilgiler',    keys: ['id', 'tc', 'full_name', 'department'] },
    names:  { label: 'Sadece isimler',    keys: ['full_name'] },
    status: { label: 'İsim + durum',      keys: ['full_name', 'active', 'signed_doc'] },
  };

  const cell = (row, col) => {
    const raw = row[col.key];
    if (col.flag) return raw ? col.flag[0] : col.flag[1];
    if (col.date) return U.formatDate(raw);
    return String(raw == null ? '' : raw);
  };

  /* ------------------------------------------------------------- CSV */
  function toCSV(headers, rows) {
    const esc = (v) => {
      const s = String(v == null ? '' : v).replace(/"/g, '""');
      return /[";\n\r]/.test(s) ? `"${s}"` : s;
    };
    const lines = [headers.map(esc).join(';')];
    rows.forEach((r) => lines.push(r.map(esc).join(';')));
    return '﻿' + lines.join('\r\n');
  }

  function downloadCSV(headers, rows, filename) {
    U.download(new Blob([toCSV(headers, rows)], { type: 'text/csv;charset=utf-8;' }), filename);
  }

  /* ------------------------------------------------------------ XLSX */
  function downloadXLSX(sheets, filename) {
    const wb = XLSX.utils.book_new();
    sheets.forEach(({ name, headers, rows, colWidths }) => {
      const ws = XLSX.utils.aoa_to_sheet([headers, ...rows]);
      ws['!cols'] = (colWidths || headers.map(() => 20)).map((w) => ({ wch: w }));
      ws['!autofilter'] = { ref: XLSX.utils.encode_range({
        s: { r: 0, c: 0 }, e: { r: rows.length, c: headers.length - 1 },
      }) };
      XLSX.utils.book_append_sheet(wb, ws, name.slice(0, 31));
    });
    XLSX.writeFile(wb, filename);
  }

  /* ------------------------------------------------------------- PDF */
  const PDF_STYLES = {
    title:    { fontSize: 17, bold: true, color: '#0f172a' },
    subtitle: { fontSize: 9,  color: '#64748b', margin: [0, 3, 0, 12] },
    th:       { fontSize: 8.5, bold: true, color: '#ffffff', fillColor: '#1e40af', margin: [0, 4, 0, 4] },
    td:       { fontSize: 8.5, color: '#0f172a', margin: [0, 3, 0, 3] },
    sectionH: { fontSize: 11, bold: true, color: '#1e40af', margin: [0, 14, 0, 6] },
    fieldL:   { fontSize: 8, bold: true, color: '#64748b' },
    fieldV:   { fontSize: 10.5, color: '#0f172a', margin: [0, 2, 0, 8] },
  };

  function pdfFooter(currentPage, pageCount) {
    return {
      margin: [32, 8, 32, 0],
      columns: [
        { text: `Oluşturulma: ${U.formatDate(new Date().toISOString())}`, fontSize: 7.5, color: '#94a3b8' },
        { text: `Sayfa ${currentPage} / ${pageCount}`, alignment: 'right', fontSize: 7.5, color: '#94a3b8' },
      ],
    };
  }

  /* ------------------------------------------------- LİSTE dışa aktarımı */
  /**
   * @param {Array} rows        Disa aktarilacak (filtrelenmis) kayitlar
   * @param {string} format     csv | xlsx | pdf | json
   * @param {{filterText?:string, columnKeys?:string[]}} meta
   *        columnKeys verilirse yalnizca o sutunlar aktarilir.
   */
  function exportList(rows, format, meta = {}) {
    const available = allColumns();
    const cols = meta.columnKeys && meta.columnKeys.length
      ? available.filter((c) => meta.columnKeys.includes(c.key))
      : available;
    const headers = cols.map((c) => c.label);
    const data = rows.map((r) => cols.map((c) => cell(r, c)));
    const base = `arsiv-listesi-${U.stamp()}`;

    if (format === 'csv') return downloadCSV(headers, data, `${base}.csv`);

    if (format === 'xlsx')
      return downloadXLSX(
        [{
          name: 'Arşiv',
          headers,
          rows: data,
          colWidths: [14, 16, 26, 20, 46, 12, 20, 20, 18].slice(0, cols.length),
        }],
        `${base}.xlsx`
      );

    if (format === 'json') {
      const picked = rows.map((r) => {
        const o = {};
        cols.forEach((c) => (o[c.key] = r[c.key]));
        return o;
      });
      const blob = new Blob(
        [JSON.stringify({ exportedAt: new Date().toISOString(), filters: meta.filterText || null, persons: picked }, null, 2)],
        { type: 'application/json' }
      );
      return U.download(blob, `${base}.json`);
    }

    /* PDF: dar sayfaya sigmasi icin cok sutunluysa yatay */
    const pdfCols = cols.length > 5 ? cols.filter((c) => c.key !== 'created_at') : cols;
    const landscape = cols.length > 5;
    const doc = {
      pageSize: 'A4',
      pageOrientation: landscape ? 'landscape' : 'portrait',
      pageMargins: [32, 46, 32, 34],
      header: {
        margin: [32, 18, 32, 0],
        columns: [
          { text: 'AU VPN KULLANICILARI · Kişi Listesi', style: 'title' },
          { text: `${rows.length} kayıt`, alignment: 'right', fontSize: 9, color: '#64748b', margin: [0, 6, 0, 0] },
        ],
      },
      footer: pdfFooter,
      content: [
        meta.filterText
          ? { text: `Uygulanan filtreler: ${meta.filterText}`, style: 'subtitle' }
          : { text: 'Filtre uygulanmadı — tüm kayıtlar.', style: 'subtitle' },
        {
          table: {
            headerRows: 1,
            widths: landscape ? pdfCols.map((c) => c.width) : pdfCols.map(() => '*'),
            body: [
              pdfCols.map((c) => ({ text: c.label, style: 'th' })),
              ...rows.map((r) =>
                pdfCols.map((c) => ({ text: U.truncate(cell(r, c), c.key === 'description' ? 160 : 60), style: 'td' }))
              ),
            ],
          },
          layout: {
            hLineWidth: (i) => (i <= 1 ? 0 : 0.5),
            vLineWidth: () => 0,
            hLineColor: () => '#e2e8f0',
            fillColor: (i) => (i > 0 && i % 2 === 0 ? '#f8fafc' : null),
            paddingLeft: () => 6, paddingRight: () => 6,
          },
        },
      ],
      styles: PDF_STYLES,
      defaultStyle: { font: 'Roboto' },
    };
    pdfMake.createPdf(doc).download(`${base}.pdf`);
  }

  /* ---------------------------------------------- TEK KİŞİ dışa aktarımı */
  const personFields = () => {
    const fields = [
      ['ID', (p) => p.id],
      ['TC Kimlik No', (p) => p.tc],
      ['İsim-Soyisim', (p) => p.full_name],
      ['Departman', (p) => p.department || '—'],
      ['Açıklama', (p) => p.description || '—'],
      ['Fotoğraf Sayısı', (p) => String((p.photos || []).length)],
      ['Kayıt Tarihi', (p) => U.formatDate(p.created_at)],
      ['Son Güncelleme', (p) => U.formatDate(p.updated_at)],
    ];
    if (typeof Session !== 'undefined' && Session.isAdmin) {
      fields.push(['Son Güncelleyen', (p) => p.updated_by || '—']);
      fields.push(['Kaydı Oluşturan', (p) => p.created_by || '—']);
    }
    return fields;
  };

  /** Fotografi PDF'e gomebilmek icin dataURL'e cevirir. */
  function imageToDataURL(url, maxSide = 900) {
    return new Promise((resolve) => {
      const img = new Image();
      img.crossOrigin = 'anonymous';
      img.onload = () => {
        const scale = Math.min(1, maxSide / Math.max(img.width, img.height));
        const canvas = document.createElement('canvas');
        canvas.width = Math.round(img.width * scale);
        canvas.height = Math.round(img.height * scale);
        canvas.getContext('2d').drawImage(img, 0, 0, canvas.width, canvas.height);
        try {
          resolve({ dataUrl: canvas.toDataURL('image/jpeg', 0.82), w: canvas.width, h: canvas.height });
        } catch { resolve(null); }
      };
      img.onerror = () => resolve(null);
      img.src = url;
    });
  }

  async function exportPerson(person, format) {
    const photos = person.photos || [];
    const base = `kisi-${String(person.id).replace(/[^\w-]/g, '_')}-${U.stamp()}`;

    if (format === 'csv') {
      const rows = personFields().map(([label, fn]) => [label, fn(person)]);
      rows.push(['', '']);
      rows.push(['Fotoğraflar', '']);
      photos.forEach((ph, i) =>
        rows.push([`Fotoğraf ${i + 1}`, `${ph.original_name} (${U.formatBytes(ph.size)}, ${U.formatDate(ph.uploaded_at)})`])
      );
      return downloadCSV(['Alan', 'Değer'], rows, `${base}.csv`);
    }

    if (format === 'xlsx') {
      return downloadXLSX(
        [
          {
            name: 'Kişi Bilgileri',
            headers: ['Alan', 'Değer'],
            rows: personFields().map(([label, fn]) => [label, fn(person)]),
            colWidths: [22, 60],
          },
          {
            name: 'Fotoğraflar',
            headers: ['#', 'Dosya Adı', 'Tür', 'Boyut', 'Yüklenme'],
            rows: photos.map((ph, i) => [
              i + 1, ph.original_name, ph.mime, U.formatBytes(ph.size), U.formatDate(ph.uploaded_at),
            ]),
            colWidths: [5, 40, 16, 12, 20],
          },
        ],
        `${base}.xlsx`
      );
    }

    /* PDF: bilgiler + gomulu fotograflar */
    U.toast('PDF hazırlanıyor, fotoğraflar gömülüyor…', 'info', 2500);
    const embedded = [];
    for (const ph of photos) {
      const img = await imageToDataURL(API.photoUrl(person.id, ph.filename));
      if (img) embedded.push({ ...img, caption: ph.original_name });
    }

    const content = [
      {
        columns: [
          [
            { text: person.full_name, style: 'title' },
            { text: `ID: ${person.id}  ·  ${person.department || 'Departman belirtilmemiş'}`, style: 'subtitle' },
          ],
          {
            text: `Kayıt: ${U.formatDate(person.created_at)}`,
            alignment: 'right', fontSize: 8.5, color: '#64748b', margin: [0, 6, 0, 0],
          },
        ],
      },
      { canvas: [{ type: 'line', x1: 0, y1: 0, x2: 531, y2: 0, lineWidth: 1.5, lineColor: '#1e40af' }], margin: [0, 0, 0, 14] },
      {
        table: {
          widths: ['30%', '70%'],
          body: personFields().map(([label, fn]) => [
            { text: label, style: 'fieldL', margin: [0, 5, 0, 5] },
            { text: fn(person), fontSize: 10, margin: [0, 4, 0, 4] },
          ]),
        },
        layout: {
          hLineWidth: () => 0.5, vLineWidth: () => 0,
          hLineColor: () => '#e2e8f0',
          fillColor: (i) => (i % 2 ? null : '#f8fafc'),
          paddingLeft: () => 8, paddingRight: () => 8,
        },
      },
    ];

    if (embedded.length) {
      content.push({ text: `FOTOĞRAFLAR (${embedded.length})`, style: 'sectionH' });
      for (let i = 0; i < embedded.length; i += 2) {
        const pair = embedded.slice(i, i + 2);
        content.push({
          columns: pair.map((im) => ({
            width: '50%',
            stack: [
              { image: im.dataUrl, fit: [245, 200] },
              { text: U.truncate(im.caption, 40), fontSize: 7.5, color: '#94a3b8', margin: [0, 3, 0, 10] },
            ],
          })),
          columnGap: 12,
        });
      }
    } else if (photos.length) {
      content.push({ text: 'Fotoğraflar bu belgeye eklenemedi.', style: 'subtitle' });
    }

    pdfMake
      .createPdf({
        pageSize: 'A4',
        pageMargins: [32, 32, 32, 34],
        footer: pdfFooter,
        content,
        styles: PDF_STYLES,
        defaultStyle: { font: 'Roboto' },
      })
      .download(`${base}.pdf`);
  }

  /* ------------------------------------------------------------------ */
  /* Dışa aktarma penceresi: biçim + sütun seçimi                        */
  /* ------------------------------------------------------------------ */

  const STORE_KEY = 'arsiv.exportColumns';

  function savedKeys() {
    try {
      const saved = JSON.parse(localStorage.getItem(STORE_KEY));
      return Array.isArray(saved) && saved.length ? saved : null;
    } catch {
      return null;
    }
  }

  /** Penceredeki filtre alanlarini okur. */
  function readFilters(backdrop) {
    const val = (name) => {
      const el = backdrop.querySelector(`[data-f="${name}"]`);
      return el ? el.value.trim() : '';
    };
    return {
      text: val('text'),
      field: val('field') || 'all',
      active: val('active'),
      signed: val('signed'),
      department: val('department'),
    };
  }

  /** Pencerede secilen degerlere gore kayitlari suzer. */
  function applyValueFilters(rows, f) {
    return rows.filter((r) => {
      if (f.active === 'yes' && !r.active) return false;
      if (f.active === 'no' && r.active) return false;
      if (f.signed === 'yes' && !r.signed_doc) return false;
      if (f.signed === 'no' && r.signed_doc) return false;
      if (f.department && r.department !== f.department) return false;

      if (f.text) {
        const needle = U.trLower(f.text);
        const haystack =
          f.field === 'all'
            ? [r.id, r.tc, r.full_name, r.department, r.description]
            : [r[f.field]];
        // TC aranan alanlar arasindaysa numarayi tam/bitisik yazma zorunlulugu yok
        const tcSearchable = f.field === 'all' || f.field === 'tc';
        const hit =
          haystack.some((v) => U.trLower(v).includes(needle)) ||
          (tcSearchable && U.tcMatches(r.tc, f.text));
        if (!hit) return false;
      }
      return true;
    });
  }

  /** Uygulanan deger filtrelerini insan okunur metne cevirir. */
  function describeFilters(f, fieldLabel) {
    const parts = [];
    if (f.text) parts.push(`${fieldLabel} "${f.text}" içeriyor`);
    if (f.active === 'yes') parts.push('yalnızca aktif');
    if (f.active === 'no') parts.push('yalnızca pasif');
    if (f.signed === 'yes') parts.push('imzalı evrağı var');
    if (f.signed === 'no') parts.push('imzalı evrağı yok');
    if (f.department) parts.push(`departman: ${f.department}`);
    return parts.join(' · ');
  }

  /**
   * Kullanicinin bicim, sutun ve deger filtrelerini sectigi pencere.
   * Baslangic kumesi ekranda gorunen (zaten filtrelenmis) kayitlardir;
   * burada ayrica degere gore daraltilabilir.
   */
  async function openDialog(rows, meta = {}) {
    if (!rows.length) return U.toast('Dışa aktarılacak kayıt yok.', 'warn');

    const available = allColumns();
    const preselected = savedKeys() || available.map((c) => c.key);

    const departments = [...new Set(rows.map((r) => r.department).filter(Boolean))]
      .sort((a, b) => a.localeCompare(b, 'tr'));

    const SEARCH_FIELDS = [
      ['all', 'Tüm alanlar'],
      ['full_name', 'İsim-Soyisim'],
      ['id', 'ID'],
      ['tc', 'TC Kimlik No'],
      ['department', 'Departman'],
      ['description', 'Açıklama'],
    ];

    const checkboxes = available
      .map(
        (c) => `
      <label class="col-check">
        <input type="checkbox" value="${c.key}" ${preselected.includes(c.key) ? 'checked' : ''}>
        <span>${U.escapeHtml(c.label)}</span>
      </label>`
      )
      .join('');

    const presetButtons = Object.entries(PRESETS)
      .map(
        ([key, p]) =>
          `<button type="button" class="btn btn-outline btn-sm" data-preset="${key}">${U.escapeHtml(p.label)}</button>`
      )
      .join('');

    const bodyHTML = `
      <div class="export-scope">
        Ekrandaki liste: <b>${rows.length} kayıt</b>.
        ${
          meta.filterText
            ? `<div class="export-filters">Arşiv filtreleri: ${U.escapeHtml(meta.filterText)}</div>`
            : '<div class="export-filters">Arşiv ekranında filtre uygulanmadı.</div>'
        }
      </div>

      <label>Hangi kayıtlar aktarılsın?</label>
      <div class="exp-filter-grid">
        <div class="exp-f">
          <span>Ara</span>
          <input type="text" data-f="text" placeholder="ör. Mehmet" autocomplete="off">
        </div>
        <div class="exp-f">
          <span>Nerede</span>
          <select data-f="field" class="modal-select">
            ${SEARCH_FIELDS.map(([v, t]) => `<option value="${v}">${t}</option>`).join('')}
          </select>
        </div>
        <div class="exp-f">
          <span>Aktiflik</span>
          <select data-f="active" class="modal-select">
            <option value="">Tümü</option>
            <option value="yes">Sadece aktif</option>
            <option value="no">Sadece pasif</option>
          </select>
        </div>
        <div class="exp-f">
          <span>İmzalı evrak</span>
          <select data-f="signed" class="modal-select">
            <option value="">Tümü</option>
            <option value="yes">Sadece "Var"</option>
            <option value="no">Sadece "Yok"</option>
          </select>
        </div>
        <div class="exp-f">
          <span>Departman</span>
          <select data-f="department" class="modal-select">
            <option value="">Tümü</option>
            ${departments.map((d) => `<option value="${U.escapeHtml(d)}">${U.escapeHtml(d)}</option>`).join('')}
          </select>
        </div>
      </div>
      <div class="exp-count" data-count></div>

      <label>Biçim</label>
      <div class="format-row">
        ${[
          ['csv', '📄 CSV'],
          ['xlsx', '📊 Excel'],
          ['pdf', '📕 PDF'],
          ['json', '🗄️ JSON'],
        ]
          .map(
            ([v, t], i) =>
              `<label class="format-opt">
                 <input type="radio" name="expFormat" value="${v}" ${i === 0 ? 'checked' : ''}>
                 <span>${t}</span>
               </label>`
          )
          .join('')}
      </div>

      <label>Hazır seçimler</label>
      <div class="preset-row">${presetButtons}</div>

      <label>
        Sütunlar
        <a href="#" class="link-mini" data-preset="all">tümünü seç</a> ·
        <a href="#" class="link-mini" data-preset="none">hiçbirini seçme</a>
      </label>
      <div class="col-grid" data-col-grid>${checkboxes}</div>
      <div class="modal-error" id="expErr"></div>`;

    await U.modal({
      title: '⬇️ Dışa Aktar',
      message: 'Hangi sütunların aktarılacağını seçin. Seçiminiz bir sonraki sefere hatırlanır.',
      bodyHTML,
      wide: true,
      buttons: [
        { text: 'Vazgeç', value: false },
        {
          text: 'Dosyayı İndir', cls: 'btn-primary', keepOpen: true,
          onClick: (backdrop, close) => {
            const err = backdrop.querySelector('#expErr');
            const keys = Array.from(
              backdrop.querySelectorAll('[data-col-grid] input:checked')
            ).map((i) => i.value);

            if (!keys.length) {
              err.textContent = 'En az bir sütun seçmelisiniz.';
              return;
            }

            const f = readFilters(backdrop);
            const selected = applyValueFilters(rows, f);
            if (!selected.length) {
              err.textContent = 'Seçtiğiniz koşullara uyan kayıt yok. Filtreleri gevşetin.';
              return;
            }

            const format = backdrop.querySelector('input[name="expFormat"]:checked').value;
            localStorage.setItem(STORE_KEY, JSON.stringify(keys));

            const fieldLabel = SEARCH_FIELDS.find(([v]) => v === f.field)[1];
            const own = describeFilters(f, fieldLabel);
            const filterText = [meta.filterText, own].filter(Boolean).join(' · ');

            close(true);
            exportList(selected, format, { ...meta, columnKeys: keys, filterText });
            U.toast(`${selected.length} kayıt, ${keys.length} sütun olarak aktarılıyor…`, 'success');
          },
        },
      ],
      onMount: (backdrop) => {
        const grid = backdrop.querySelector('[data-col-grid]');
        const countEl = backdrop.querySelector('[data-count]');

        const setKeys = (keys) =>
          grid.querySelectorAll('input').forEach((i) => (i.checked = keys.includes(i.value)));

        /** Filtre degistikce kac kaydin aktarilacagini canli gosterir. */
        const updateCount = () => {
          const f = readFilters(backdrop);
          const n = applyValueFilters(rows, f).length;
          const fieldLabel = SEARCH_FIELDS.find(([v]) => v === f.field)[1];
          const desc = describeFilters(f, fieldLabel);
          countEl.className = 'exp-count' + (n ? '' : ' empty');
          countEl.innerHTML = n
            ? `✔ <b>${n}</b> kayıt aktarılacak${desc ? ` <span>(${U.escapeHtml(desc)})</span>` : ''}`
            : '✕ Bu koşullara uyan kayıt yok';
        };

        backdrop.querySelectorAll('[data-f]').forEach((el) => {
          el.addEventListener('input', updateCount);
          el.addEventListener('change', updateCount);
        });

        backdrop.addEventListener('click', (e) => {
          const btn = e.target.closest('[data-preset]');
          if (!btn) return;
          e.preventDefault();
          const name = btn.dataset.preset;
          if (name === 'none') return setKeys([]);
          const preset = PRESETS[name];
          if (!preset) return;
          setKeys(preset.keys || available.map((c) => c.key));
        });

        updateCount();
      },
    });
  }

  return {
    COLUMNS, PRESETS, allColumns,
    exportList, exportPerson, openDialog,
    applyValueFilters, describeFilters,
    imageToDataURL, downloadCSV, downloadXLSX,
  };
})();
