/* ================================================== Sunucu API istemcisi */
const API = (() => {
  /**
   * @param {{isLogin?: boolean}} [meta] Giris isteginde 401 "oturum bitti"
   *        anlamina gelmez, "parola yanlis" anlamina gelir; bu durumda oturum
   *        sonlandirma olayi tetiklenmez ve sunucunun mesaji aynen gosterilir.
   */
  async function request(url, options = {}, meta = {}) {
    let res;
    try {
      res = await fetch(url, { credentials: 'same-origin', ...options });
    } catch {
      throw new Error('Sunucuya ulaşılamıyor. Bağlantınızı ve sunucunun çalıştığını kontrol edin.');
    }

    if (res.status === 401 && !meta.isLogin) {
      document.dispatchEvent(new CustomEvent('auth:expired'));
      throw new Error('Oturum sona erdi. Lütfen tekrar giriş yapın.');
    }

    const isJSON = (res.headers.get('content-type') || '').includes('application/json');
    let body;
    try {
      body = isJSON ? await res.json() : await res.text();
    } catch {
      body = null; // bozuk/bos yanit
    }
    if (!res.ok) throw new Error((body && body.error) || `Sunucu hatası (${res.status})`);
    return body;
  }

  const json = (url, method, data, meta) =>
    request(url, {
      method,
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(data),
    }, meta);

  /** Dosya gonderimi; ilerleme bildirimi icin XHR kullanilir. */
  function sendFiles(url, method, field, files, onProgress) {
    return new Promise((resolve, reject) => {
      const form = new FormData();
      Array.from(files).forEach((f) => form.append(field, f));
      const xhr = new XMLHttpRequest();
      xhr.open(method, url);
      xhr.withCredentials = true;
      xhr.upload.onprogress = (e) => {
        if (onProgress && e.lengthComputable) onProgress(Math.round((e.loaded / e.total) * 100));
      };
      xhr.onload = () => {
        let body = {};
        try { body = JSON.parse(xhr.responseText); } catch { /* yoksay */ }
        if (xhr.status === 401) {
          document.dispatchEvent(new CustomEvent('auth:expired'));
          return reject(new Error('Oturum sona erdi. Lütfen tekrar giriş yapın.'));
        }
        if (xhr.status >= 200 && xhr.status < 300) resolve(body);
        else reject(new Error(body.error || `Yükleme hatası (${xhr.status})`));
      };
      xhr.onerror = () => reject(new Error('Bağlantı hatası; dosyalar yüklenemedi.'));
      xhr.send(form);
    });
  }

  return {
    /* ------------------------------------------------------ oturum */
    session:        ()                    => request('/api/session'),
    me:             ()                    => request('/api/me'),
    login:          (username, password)  =>
                      json('/api/login', 'POST', { username, password }, { isLogin: true }),
    logout:         ()                    => json('/api/logout', 'POST', {}),
    changePassword: (oldPassword, newPassword) =>
                                             json('/api/password', 'POST', { oldPassword, newPassword }),

    /* --------------------------------------------- kullanicilar */
    listUsers:      ()                  => request('/api/users').then((r) => r.items),
    createUser:     (data)              => json('/api/users', 'POST', data),
    updateUser:     (username, fields)  => json(`/api/users/${encodeURIComponent(username)}`, 'PATCH', fields),
    resetUserPassword: (username, newPassword) =>
                        json(`/api/users/${encodeURIComponent(username)}/password`, 'POST', { newPassword }),
    deleteUser:     (username)          => request(`/api/users/${encodeURIComponent(username)}`, { method: 'DELETE' }),

    /* --------------------------------------------------- kisiler */
    listPersons: (filters = {}) => {
      const qs = new URLSearchParams(
        Object.entries(filters).filter(([, v]) => v !== '' && v != null)
      ).toString();
      return request(`/api/persons${qs ? '?' + qs : ''}`).then((r) => r.items);
    },
    getPerson:    (id)       => request(`/api/persons/${encodeURIComponent(id)}`),
    createPerson: (data)     => json('/api/persons', 'POST', data),
    updatePerson: (id, data) => json(`/api/persons/${encodeURIComponent(id)}`, 'PUT', data),
    deletePerson: (id)       => request(`/api/persons/${encodeURIComponent(id)}`, { method: 'DELETE' }),

    /** Aktiflik / imzalı evrak durumunu değiştirir. */
    setFlags: (id, flags) => json(`/api/persons/${encodeURIComponent(id)}/flags`, 'PATCH', flags),

    /** Bu TC başka kayıtlarda kullanılıyor mu? (uyarı amaçlı, engelleyici değil) */
    tcUsage: (tc, exceptId) =>
      request(
        `/api/tc-kullanimi/${encodeURIComponent(tc)}` +
          (exceptId ? `?exceptId=${encodeURIComponent(exceptId)}` : '')
      ).then((r) => r.items),

    /* ----------------------------------------------- fotograflar */
    /** @returns {{items:[], received:number, saved:number, skipped:[]}} */
    uploadPhotos: (personId, files, onProgress) =>
      sendFiles(`/api/persons/${encodeURIComponent(personId)}/photos`, 'POST', 'photos', files, onProgress),

    /** Var olan fotografin dosyasini degistirir (sirasi ve kimligi korunur). */
    replacePhoto: (photoId, file, onProgress) =>
      sendFiles(`/api/photos/${photoId}`, 'PUT', 'photo', [file], onProgress),

    deletePhoto:  (photoId) => request(`/api/photos/${photoId}`, { method: 'DELETE' }),

    reorderPhotos: (personId, ids) =>
      json(`/api/persons/${encodeURIComponent(personId)}/photos/order`, 'PUT', { ids }),

    photoUrl: (personId, filename) =>
      `/media/${encodeURIComponent(personId)}/${encodeURIComponent(filename)}`,

    /* -------------------------------------------------- yardimci */
    departments: () => request('/api/departments').then((r) => r.items),
    stats:       () => request('/api/stats'),
    import:      (rows, mode) => json('/api/import', 'POST', { rows, mode }),
  };
})();

/* ==================================================== Oturum ve yetkiler */
const Session = (() => {
  let user = null;

  const ROLE_LABELS = { admin: 'Yönetici', editor: 'Editör', viewer: 'Görüntüleyici' };

  return {
    set(u) { user = u; },
    get() { return user; },
    get username() { return user ? user.username : null; },
    get role() { return user ? user.role : null; },
    get label() { return user ? ROLE_LABELS[user.role] || user.role : ''; },
    /** Kayit/fotograf degistirebilir mi? */
    get canEdit() { return !!user && (user.role === 'admin' || user.role === 'editor'); },
    /** Kullanici yonetimi ve "son guncelleyen" gorunurlugu. */
    get isAdmin() { return !!user && user.role === 'admin'; },
    roleLabel: (role) => ROLE_LABELS[role] || role,
    ROLE_LABELS,
  };
})();
