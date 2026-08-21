/* ============================================ Genel yardimci fonksiyonlar */
const U = (() => {
  const $  = (sel, root = document) => root.querySelector(sel);
  const $$ = (sel, root = document) => Array.from(root.querySelectorAll(sel));

  const escapeHtml = (s) =>
    String(s == null ? '' : s).replace(/[&<>"']/g, (c) =>
      ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c])
    );

  /** ISO tarihi "12.03.2026 14:05" bicimine cevirir. */
  function formatDate(iso, withTime = true) {
    if (!iso) return '';
    const d = new Date(iso);
    if (isNaN(d)) return String(iso);
    const p = (n) => String(n).padStart(2, '0');
    const date = `${p(d.getDate())}.${p(d.getMonth() + 1)}.${d.getFullYear()}`;
    return withTime ? `${date} ${p(d.getHours())}:${p(d.getMinutes())}` : date;
  }

  /** Dosya adi icin zaman damgasi: 20260312-1405 */
  function stamp() {
    const d = new Date();
    const p = (n) => String(n).padStart(2, '0');
    return `${d.getFullYear()}${p(d.getMonth() + 1)}${p(d.getDate())}-${p(d.getHours())}${p(d.getMinutes())}`;
  }

  const formatBytes = (b) => {
    if (!b) return '0 B';
    const units = ['B', 'KB', 'MB', 'GB'];
    const i = Math.floor(Math.log(b) / Math.log(1024));
    return `${(b / Math.pow(1024, i)).toFixed(i ? 1 : 0)} ${units[i]}`;
  };

  /** TC Kimlik No algoritma dogrulamasi (sunucudaki kuralin ayni). */
  function isValidTCKN(tc) {
    if (!/^[1-9][0-9]{10}$/.test(tc)) return false;
    const d = tc.split('').map(Number);
    const odd = d[0] + d[2] + d[4] + d[6] + d[8];
    const even = d[1] + d[3] + d[5] + d[7];
    return (odd * 7 - even) % 10 === d[9] &&
           d.slice(0, 10).reduce((a, b) => a + b, 0) % 10 === d[10];
  }

  /**
   * KVKK'ya uygun gosterim: ortadaki haneler gizlenir, ilk 3 ve son 2 hane
   * kalir (12345678901 -> 123******01). Kaydi ayirt etmeye yeter, numarayi
   * ele vermez. Tam numara yalnizca goz butonu ve duzenleme penceresinde.
   */
  function maskTC(tc) {
    const s = String(tc == null ? '' : tc).replace(/\D/g, '');
    if (!s) return '—';
    if (s.length !== 11) return s.slice(0, 3) + '*'.repeat(Math.max(s.length - 3, 0));
    return s.slice(0, 3) + '******' + s.slice(9);
  }

  /**
   * TC Kimlik No aramasi. Numarayi tam ve bitisik yazma zorunlulugu yoktur:
   *
   *   "146"           parcadan arar
   *   "100 000 01 46" bosluk, nokta, tire ve egik cizgi yok sayilir
   *   "123******01"   ekranda gorunen maskeli bicim de eslesir
   *
   * Sunucudaki `db.tcMatches` ile ayni kurali uygular.
   */
  function tcMatches(tc, query) {
    const value = String(tc == null ? '' : tc);
    if (!value) return false;

    const q = String(query == null ? '' : query).trim();
    if (!q || !/^[\d\s.\-/*]+$/.test(q)) return false;

    // Yalnizca yildizdan olusan bir sorgu her kayda uyacagi icin en az bir rakam aranir
    const compact = q.replace(/[\s.\-/]/g, '');
    if (!compact || !/\d/.test(compact)) return false;
    if (!compact.includes('*')) return value.includes(compact);

    const pattern = compact.split('*').map((p) => p.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('\\d');
    try {
      return new RegExp(pattern).test(value);
    } catch {
      return false;
    }
  }

  /**
   * Elle giris/duzenleme icin engelleyici TC hatasi. Sorun yoksa null doner.
   * Sunucu ayni kurali uygular; bu yalnizca aninda geri bildirim icindir.
   */
  function tcProblem(tc) {
    const s = String(tc == null ? '' : tc).replace(/\D/g, '');
    if (!s) return 'TC Kimlik No zorunludur.';
    if (s.length !== 11) return 'TC Kimlik No 11 haneli olmalıdır.';
    if (!isValidTCKN(s)) return 'Geçerli bir T.C. Kimlik No giriniz (numara doğrulamadan geçmedi).';
    return null;
  }

  /* ------------------------------------------------------------- toast */
  function toast(message, type = 'info', ms = 3600) {
    const el = document.createElement('div');
    el.className = `toast ${type}`;
    el.innerHTML = escapeHtml(message);
    $('#toastRoot').appendChild(el);
    setTimeout(() => {
      el.style.transition = 'opacity .25s';
      el.style.opacity = '0';
      setTimeout(() => el.remove(), 250);
    }, ms);
  }

  /* ------------------------------------------------------------- modal */
  /**
   * Genel modal. buttons: [{ text, value, cls }]
   * @returns {Promise<any>} secilen butonun value degeri (kapatilirsa null)
   */
  function modal({ title, message = '', bodyHTML = '', buttons = [], wide = false, onMount }) {
    return new Promise((resolve) => {
      const backdrop = document.createElement('div');
      backdrop.className = 'modal-backdrop';
      backdrop.innerHTML = `
        <div class="modal ${wide ? 'modal-wide' : ''}">
          <div class="modal-head">
            <h3>${escapeHtml(title)}</h3>
            ${message ? `<p>${escapeHtml(message)}</p>` : ''}
          </div>
          ${bodyHTML ? `<div class="modal-body">${bodyHTML}</div>` : ''}
          <div class="modal-foot"></div>
        </div>`;

      const foot = $('.modal-foot', backdrop);
      buttons.forEach((b) => {
        const btn = document.createElement('button');
        btn.className = `btn ${b.cls || 'btn-ghost'}`;
        btn.textContent = b.text;
        btn.onclick = () => {
          if (b.keepOpen) return b.onClick && b.onClick(backdrop, close);
          close(b.value);
        };
        foot.appendChild(btn);
      });

      function close(value = null) {
        document.removeEventListener('keydown', onKey);
        backdrop.remove();
        resolve(value);
      }
      function onKey(e) { if (e.key === 'Escape') close(null); }

      backdrop.addEventListener('mousedown', (e) => { if (e.target === backdrop) close(null); });
      document.addEventListener('keydown', onKey);
      $('#modalRoot').appendChild(backdrop);

      const firstInput = $('input, select, textarea', backdrop);
      if (firstInput) firstInput.focus();
      if (onMount) onMount(backdrop, close);
    });
  }

  const confirm = (title, message, okText = 'Evet', cls = 'btn-primary') =>
    modal({
      title, message,
      buttons: [
        { text: 'Vazgeç', value: false },
        { text: okText, value: true, cls },
      ],
    }).then((v) => v === true);

  /** Blob'u dosya olarak indirir. */
  function download(blob, filename) {
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1500);
  }

  function debounce(fn, ms = 280) {
    let t;
    return (...args) => { clearTimeout(t); t = setTimeout(() => fn(...args), ms); };
  }

  /** Turkce'ye duyarli kucuk harf (I/İ ayrimi dogru calisir). */
  const trLower = (s) =>
    String(s == null ? '' : s)
      .replace(/İ/g, 'i')
      .replace(/I/g, 'ı')
      .toLocaleLowerCase('tr-TR');

  const truncate = (s, n = 60) => {
    const str = String(s == null ? '' : s);
    return str.length > n ? str.slice(0, n - 1) + '…' : str;
  };

  /* --------------------------------------------------- yukleme raporu */
  /**
   * Yukleme sonucunu kullaniciya gosterir. Atlanan dosya varsa gecici bir
   * bildirim yerine kapatilana kadar duran bir pencere acilir — boylece
   * hicbir dosya sessizce kaybolmaz.
   *
   * @param {{received:number, saved:number, skipped:Array<{name,reason}>}} result
   * @param {Array<{name,reason}>} clientSkipped Tarayicida elenen dosyalar
   */
  async function reportUpload(result, clientSkipped = []) {
    const skipped = [...clientSkipped, ...((result && result.skipped) || [])];
    const saved = (result && result.saved) || 0;
    const total = saved + skipped.length;

    if (!skipped.length) {
      toast(`${saved} fotoğraf yüklendi.`, 'success');
      return;
    }

    const rows = skipped
      .map(
        (s) => `<tr class="bad">
            <td>${escapeHtml(s.name)}</td>
            <td>${escapeHtml(s.reason)}</td>
          </tr>`
      )
      .join('');

    await modal({
      title: saved ? '⚠️ Bazı dosyalar yüklenemedi' : '⚠️ Hiçbir dosya yüklenemedi',
      message: `${total} dosyadan ${saved} tanesi yüklendi, ${skipped.length} tanesi atlandı. Atlanan dosyaları düzeltip tekrar deneyebilirsiniz.`,
      bodyHTML: `
        <div class="import-summary">
          <span class="chip2 ok">${saved} yüklendi</span>
          <span class="chip2 bad">${skipped.length} atlandı</span>
        </div>
        <div style="max-height:280px;overflow:auto;border:1px solid var(--border);border-radius:8px">
          <table class="preview-table">
            <thead><tr><th>Dosya</th><th>Neden atlandı</th></tr></thead>
            <tbody>${rows}</tbody>
          </table>
        </div>`,
      buttons: [{ text: 'Anladım', value: true, cls: 'btn-primary' }],
    });
  }

  return { $, $$, escapeHtml, formatDate, stamp, formatBytes, isValidTCKN, maskTC, tcProblem,
           tcMatches, trLower, toast, modal, confirm, download, debounce, truncate, reportUpload };
})();
