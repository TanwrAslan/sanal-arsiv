/* ================================================ BÖLÜM 3 · Yönetim paneli */
const Admin = (() => {
  const { $, escapeHtml, formatDate } = U;

  const ROLE_ICONS = { admin: '🛡️', editor: '✏️', viewer: '👁️' };
  let users = [];

  /* --------------------------------------------------------- listeleme */
  async function load() {
    if (!Session.isAdmin) return;
    try {
      users = await API.listUsers();
    } catch (err) {
      return U.toast(err.message, 'error');
    }
    render();
  }

  function render() {
    const me = Session.username;
    $('#userTableBody').innerHTML = users
      .map((u) => {
        const isSelf = u.username === me;
        return `
        <tr data-user="${escapeHtml(u.username)}" class="${u.active ? '' : 'row-passive'}">
          <td class="cell-id">${escapeHtml(u.username)}${isSelf ? ' <span class="badge badge-self">siz</span>' : ''}</td>
          <td>${escapeHtml(u.full_name) || '—'}</td>
          <td><span class="badge role-${escapeHtml(u.role)}">${ROLE_ICONS[u.role] || ''} ${escapeHtml(Session.roleLabel(u.role))}</span></td>
          <td>${
            u.active
              ? '<span class="badge badge-photo">Etkin</span>'
              : '<span class="badge badge-zero">Pasif</span>'
          }</td>
          <td class="cell-date">${u.last_login_at ? formatDate(u.last_login_at) : '—'}</td>
          <td class="cell-date">${formatDate(u.created_at)}</td>
          <td class="col-actions-wide">
            <button class="btn btn-ghost btn-sm" data-uact="role"   title="Rolü değiştir">🎚️ Rol</button>
            <button class="btn btn-ghost btn-sm" data-uact="pass"   title="Parolayı sıfırla">🔑 Parola</button>
            <button class="btn btn-ghost btn-sm" data-uact="toggle" title="${u.active ? 'Pasifleştir' : 'Etkinleştir'}">${u.active ? '⏸️ Pasifleştir' : '▶️ Etkinleştir'}</button>
            <button class="btn btn-ghost btn-sm u-del" data-uact="delete" title="Kullanıcıyı sil">🗑</button>
          </td>
        </tr>`;
      })
      .join('');
  }

  /* ------------------------------------------------------ yeni kullanici */
  async function addUser() {
    await U.modal({
      title: 'Yeni Kullanıcı',
      message: 'Kullanıcı adı sonradan değiştirilemez.',
      bodyHTML: `
        <label>Kullanıcı adı</label>
        <input id="uName" placeholder="ör. ayse.ozturk" autocomplete="off">
        <small class="hint">3-30 karakter · küçük harf, rakam, nokta, tire, alt çizgi</small>
        <label>Ad Soyad</label>
        <input id="uFull" placeholder="Ayşe Öztürk">
        <label>Rol</label>
        <select id="uRole" class="modal-select">
          <option value="viewer">👁️ Görüntüleyici — yalnızca görüntüler ve dışa aktarır</option>
          <option value="editor">✏️ Editör — kayıt ve fotoğraf işlemleri yapar</option>
          <option value="admin">🛡️ Yönetici — kullanıcı yönetir, güncelleyen bilgisini görür</option>
        </select>
        <label>Parola</label>
        <input type="password" id="uPass" autocomplete="new-password">
        <div class="modal-error" id="uErr"></div>`,
      buttons: [
        { text: 'Vazgeç', value: false },
        {
          text: 'Kullanıcı Oluştur', cls: 'btn-primary', keepOpen: true,
          onClick: async (backdrop, close) => {
            const err = $('#uErr', backdrop);
            const data = {
              username: $('#uName', backdrop).value.trim().toLowerCase(),
              full_name: $('#uFull', backdrop).value.trim(),
              role: $('#uRole', backdrop).value,
              password: $('#uPass', backdrop).value,
            };
            try {
              await API.createUser(data);
              close(true);
              U.toast(`"${data.username}" kullanıcısı oluşturuldu.`, 'success');
              await load();
              await Archive.refreshStats();
            } catch (e) {
              err.textContent = e.message;
            }
          },
        },
      ],
    });
  }

  /* ------------------------------------------------------- rol degistir */
  async function changeRole(user) {
    await U.modal({
      title: `Rol Değiştir · ${user.username}`,
      message:
        'Rol değiştiğinde kullanıcının açık oturumları kapatılır ve yeniden giriş yapması gerekir.',
      bodyHTML: `
        <label>Ad Soyad</label>
        <input id="rFull" value="${escapeHtml(user.full_name)}">
        <label>Rol</label>
        <select id="rRole" class="modal-select">
          ${['viewer', 'editor', 'admin']
            .map(
              (r) =>
                `<option value="${r}" ${r === user.role ? 'selected' : ''}>${ROLE_ICONS[r]} ${Session.roleLabel(r)}</option>`
            )
            .join('')}
        </select>
        <div class="modal-error" id="rErr"></div>`,
      buttons: [
        { text: 'Vazgeç', value: false },
        {
          text: 'Kaydet', cls: 'btn-primary', keepOpen: true,
          onClick: async (backdrop, close) => {
            try {
              await API.updateUser(user.username, {
                full_name: $('#rFull', backdrop).value.trim(),
                role: $('#rRole', backdrop).value,
              });
              close(true);
              U.toast('Kullanıcı güncellendi.', 'success');
              await load();
            } catch (e) {
              $('#rErr', backdrop).textContent = e.message;
            }
          },
        },
      ],
    });
  }

  /* ---------------------------------------------------- parola sifirla */
  async function resetPassword(user) {
    await U.modal({
      title: `Parola Sıfırla · ${user.username}`,
      message: 'Yeni parola belirlendiğinde kullanıcının açık oturumları kapatılır.',
      bodyHTML: `
        <label>Yeni parola</label>
        <input type="password" id="npass" autocomplete="new-password">
        <label>Yeni parola (tekrar)</label>
        <input type="password" id="npass2" autocomplete="new-password">
        <div class="modal-error" id="npErr"></div>`,
      buttons: [
        { text: 'Vazgeç', value: false },
        {
          text: 'Parolayı Sıfırla', cls: 'btn-primary', keepOpen: true,
          onClick: async (backdrop, close) => {
            const err = $('#npErr', backdrop);
            const p1 = $('#npass', backdrop).value;
            if (p1 !== $('#npass2', backdrop).value) {
              err.textContent = 'Parolalar eşleşmiyor.';
              return;
            }
            try {
              await API.resetUserPassword(user.username, p1);
              close(true);
              U.toast(`"${user.username}" parolası sıfırlandı.`, 'success');
            } catch (e) {
              err.textContent = e.message;
            }
          },
        },
      ],
    });
  }

  /* -------------------------------------------------- etkin / pasif / sil */
  async function toggleActive(user) {
    const makeActive = !user.active;
    const ok = await U.confirm(
      makeActive ? 'Kullanıcıyı etkinleştir' : 'Kullanıcıyı pasifleştir',
      makeActive
        ? `"${user.username}" tekrar giriş yapabilecek.`
        : `"${user.username}" giriş yapamayacak ve açık oturumları kapatılacak. Kayıtları silinmez.`,
      makeActive ? 'Etkinleştir' : 'Pasifleştir',
      makeActive ? 'btn-primary' : 'btn-danger'
    );
    if (!ok) return;
    try {
      await API.updateUser(user.username, { active: makeActive });
      U.toast(makeActive ? 'Kullanıcı etkinleştirildi.' : 'Kullanıcı pasifleştirildi.', 'success');
      await load();
      await Archive.refreshStats();
    } catch (err) {
      U.toast(err.message, 'error', 6000);
    }
  }

  async function removeUser(user) {
    const ok = await U.confirm(
      'Kullanıcıyı sil',
      `"${user.username}" hesabı kalıcı olarak silinecek. Bu kullanıcının oluşturduğu kayıtlar silinmez; denetim bilgilerinde adı görünmeye devam eder.`,
      'Kalıcı olarak sil',
      'btn-danger'
    );
    if (!ok) return;
    try {
      await API.deleteUser(user.username);
      U.toast('Kullanıcı silindi.', 'success');
      await load();
      await Archive.refreshStats();
    } catch (err) {
      U.toast(err.message, 'error', 6000);
    }
  }

  /* ------------------------------------------------------------- baglar */
  function bind() {
    $('#btnAddUser').addEventListener('click', addUser);

    $('#userTableBody').addEventListener('click', (e) => {
      const btn = e.target.closest('[data-uact]');
      if (!btn) return;
      const username = btn.closest('[data-user]').dataset.user;
      const user = users.find((u) => u.username === username);
      if (!user) return;

      if (btn.dataset.uact === 'role')   return changeRole(user);
      if (btn.dataset.uact === 'pass')   return resetPassword(user);
      if (btn.dataset.uact === 'toggle') return toggleActive(user);
      if (btn.dataset.uact === 'delete') return removeUser(user);
    });
  }

  return { bind, load };
})();
