/* ============================================================ Tema yonetimi
 * Uc secenek: 'light' (acik), 'dark' (koyu), 'system' (isletim sistemi).
 * Secim localStorage'da saklanir ve tum sekmelerde/sayfalarda gecerlidir.
 *
 * Sayfa yuklenirken beyaz parlama olmamasi icin ilk uygulama, HTML'in <head>
 * bolumundeki kucuk satir ici betikte yapilir. Bu dosya yalnizca degistirme
 * arayuzunu ve sistem temasi takibini ekler.
 */
const Theme = (() => {
  const KEY = 'auvpn-theme';
  const MODES = ['light', 'dark', 'system'];
  const LABELS = { light: 'Açık', dark: 'Koyu', system: 'Sistem' };
  const ICONS = { light: '☀️', dark: '🌙', system: '🖥️' };

  const media = window.matchMedia ? window.matchMedia('(prefers-color-scheme: dark)') : null;

  function stored() {
    try {
      const value = localStorage.getItem(KEY);
      return MODES.includes(value) ? value : 'system';
    } catch {
      return 'system'; // gizli sekme / depolama kapali
    }
  }

  /** Secilen mod 'system' ise isletim sisteminin o anki temasi. */
  function resolve(mode) {
    if (mode === 'system') return media && media.matches ? 'dark' : 'light';
    return mode;
  }

  function apply(mode) {
    const effective = resolve(mode);
    const root = document.documentElement;
    root.dataset.theme = effective;
    root.dataset.themePref = mode;

    const meta = document.querySelector('meta[name="theme-color"]');
    if (meta) meta.setAttribute('content', effective === 'dark' ? '#0b1220' : '#0f172a');
  }

  function set(mode) {
    if (!MODES.includes(mode)) mode = 'system';
    try {
      localStorage.setItem(KEY, mode);
    } catch {
      /* depolama kapaliysa yalnizca bu oturum icin gecerli olur */
    }
    apply(mode);
    render();
  }

  /* --------------------------------------------------------- arayuz */
  /** Sayfadaki tum tema secicilerinin dugmelerini gunceller. */
  function render() {
    const current = stored();
    document.querySelectorAll('.theme-switch').forEach((box) => {
      box.querySelectorAll('[data-theme-mode]').forEach((btn) => {
        const on = btn.dataset.themeMode === current;
        btn.classList.toggle('active', on);
        btn.setAttribute('aria-checked', String(on));
      });
    });
  }

  /** Verilen kapsayiciya üç düğmeli tema seçicisini yerleştirir. */
  function mount(container) {
    if (!container || container.dataset.themeReady === '1') return;
    container.dataset.themeReady = '1';
    container.classList.add('theme-switch');
    container.setAttribute('role', 'radiogroup');
    container.setAttribute('aria-label', 'Tema seçimi');
    container.innerHTML = MODES.map(
      (mode) => `<button type="button" class="theme-btn" data-theme-mode="${mode}"
                    role="radio" aria-checked="false"
                    title="${LABELS[mode]} tema"><span aria-hidden="true">${ICONS[mode]}</span><span class="theme-btn-text">${LABELS[mode]}</span></button>`
    ).join('');
    container.addEventListener('click', (e) => {
      const btn = e.target.closest('[data-theme-mode]');
      if (btn) set(btn.dataset.themeMode);
    });
    render();
  }

  function init() {
    apply(stored());
    document.querySelectorAll('[data-theme-switch]').forEach(mount);

    // Sistem teması seçiliyken işletim sistemi ayarı değişirse anında uygula
    if (media) {
      const onChange = () => { if (stored() === 'system') apply('system'); };
      if (media.addEventListener) media.addEventListener('change', onChange);
      else if (media.addListener) media.addListener(onChange); // eski tarayicilar
    }

    // Başka bir sekmede değiştirilirse bu sekme de takip etsin
    window.addEventListener('storage', (e) => {
      if (e.key === KEY) { apply(stored()); render(); }
    });
  }

  if (document.readyState === 'loading')
    document.addEventListener('DOMContentLoaded', init);
  else init();

  return { set, get: stored, resolve, apply, mount, render, MODES, LABELS };
})();
