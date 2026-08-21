/* ================================================ Uygulama baslangici */
const App = (() => {
  const { $, $$ } = U;

  const ROLE_ICONS = { admin: '🛡️', editor: '✏️', viewer: '👁️' };

  /* --------------------------------------------------------- sekmeler */
  function switchTab(name) {
    // Yetkisi olmayan sekmeye gecilemez
    if (name === 'add' && !Session.canEdit) name = 'archive';
    if (name === 'admin' && !Session.isAdmin) name = 'archive';

    $$('.tab').forEach((t) => t.classList.toggle('active', t.dataset.tab === name));
    $('#panel-archive').classList.toggle('hidden', name !== 'archive');
    $('#panel-add').classList.toggle('hidden', name !== 'add');
    $('#panel-admin').classList.toggle('hidden', name !== 'admin');

    if (name === 'add') setTimeout(() => $('#fId').focus(), 40);
    if (name === 'admin') Admin.load();
  }

  /**
   * Marka yazisina tiklayinca ana sayfaya (arsiv listesi) donulur.
   * Acik satir detaylari kapatilir ve liste bastan yuklenir.
   */
  function goHome() {
    switchTab('archive');
    $('#panel-archive').classList.remove('filters-open');
    const filterToggle = $('#btnToggleFilters');
    if (filterToggle) filterToggle.setAttribute('aria-expanded', 'false');
    window.scrollTo({ top: 0, behavior: 'smooth' });
    Archive.load(false);
  }

  /**
   * data-requires="edit|admin" tasiyan ogeleri role gore gosterir/gizler.
   * Sunucu tarafi zaten yetki kontrolu yapar; bu yalnizca arayuz sadeligi icindir.
   */
  function applyPermissions() {
    $$('[data-requires]').forEach((el) => {
      const need = el.dataset.requires;
      const allowed = need === 'admin' ? Session.isAdmin : Session.canEdit;
      el.classList.toggle('hidden', !allowed);
    });
    $$('[data-admin-only]').forEach((el) => (el.hidden = !Session.isAdmin));

    AddPerson.refreshLimits();

    const user = Session.get();
    $('#currentUser').innerHTML = user
      ? `<span class="cu-name">${U.escapeHtml(user.full_name || user.username)}</span>
         <span class="cu-role role-${U.escapeHtml(user.role)}">${ROLE_ICONS[user.role] || ''} ${U.escapeHtml(Session.label)}</span>`
      : '';
  }

  /* ------------------------------------------------------------- giris */
  function showLogin(message = '') {
    Session.set(null);
    $('#loginScreen').classList.remove('hidden');
    $('#app').classList.add('hidden');
    $('#loginError').textContent = message;
    $('#loginPassword').value = '';
    setTimeout(() => $('#loginUsername').focus(), 60);
  }

  async function showApp(user) {
    Session.set(user);
    applyPermissions();
    $('#loginScreen').classList.add('hidden');
    $('#app').classList.remove('hidden');
    switchTab('archive');
    await Archive.refreshDepartments();
    await Archive.load(false);
  }

  /* --------------------------------------------------- parola degistir */
  async function changePasswordDialog() {
    await U.modal({
      title: 'Parola Değiştir',
      message: `Oturum: ${Session.username}. Yeni parola en az 4 karakter olmalıdır.`,
      bodyHTML: `
        <label>Mevcut parola</label><input type="password" id="pOld" autocomplete="current-password">
        <label>Yeni parola</label><input type="password" id="pNew" autocomplete="new-password">
        <label>Yeni parola (tekrar)</label><input type="password" id="pNew2" autocomplete="new-password">
        <div class="modal-error" id="pErr"></div>`,
      buttons: [
        { text: 'Vazgeç', value: false },
        {
          text: 'Değiştir', cls: 'btn-primary', keepOpen: true,
          onClick: async (backdrop, close) => {
            const err = $('#pErr', backdrop);
            const newP = $('#pNew', backdrop).value;
            if (newP !== $('#pNew2', backdrop).value) {
              err.textContent = 'Yeni parolalar eşleşmiyor.';
              return;
            }
            try {
              await API.changePassword($('#pOld', backdrop).value, newP);
              close(true);
              U.toast('Parola değiştirildi.', 'success');
            } catch (e) {
              err.textContent = e.message;
            }
          },
        },
      ],
    });
  }

  /* ------------------------------------------------------------ baglar */
  function bind() {
    $('#loginForm').addEventListener('submit', async (e) => {
      e.preventDefault();
      const btn = $('#loginForm button[type="submit"]');
      btn.disabled = true;
      try {
        const res = await API.login($('#loginUsername').value.trim(), $('#loginPassword').value);
        $('#loginError').textContent = '';
        await showApp(res.user);
      } catch (err) {
        $('#loginError').textContent = err.message;
        $('#loginPassword').select();
      } finally {
        btn.disabled = false;
      }
    });

    $$('.tab').forEach((t) => t.addEventListener('click', () => switchTab(t.dataset.tab)));

    $('#btnHome').addEventListener('click', goHome);

    $('#btnLogout').addEventListener('click', async () => {
      if (!(await U.confirm('Çıkış', 'Oturumu kapatmak istiyor musunuz?', 'Çıkış yap'))) return;
      await API.logout().catch(() => {});
      showLogin();
    });

    $('#btnPassword').addEventListener('click', changePasswordDialog);

    document.addEventListener('auth:expired', () =>
      showLogin('Oturumunuz sona erdi, tekrar giriş yapın.')
    );

    /* kisayollar */
    document.addEventListener('keydown', (e) => {
      if ($('#app').classList.contains('hidden')) return;
      if (!e.ctrlKey) return;
      const key = e.key.toLowerCase();
      if (key === 'k') { e.preventDefault(); switchTab('archive'); $('#fltQuery').focus(); }
      if (key === 'n' && Session.canEdit) { e.preventDefault(); switchTab('add'); }
    });
  }

  async function init() {
    bind();
    Archive.bind();
    AddPerson.bind();
    Admin.bind();
    try {
      const s = await API.session();
      if (s.authenticated) await showApp(s.user);
      else showLogin();
    } catch {
      showLogin();
    }
  }

  document.addEventListener('DOMContentLoaded', init);
  return { switchTab, showLogin, applyPermissions, goHome };
})();
