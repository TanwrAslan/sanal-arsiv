/* ====================================== Fotograf ekleme ve yonetim islemleri */
const Photos = (() => {
  const { $, escapeHtml, formatDate, formatBytes } = U;

  /** Sunucudaki kabul kurallarinin birebir istemci karsiligi. */
  const ALLOWED_EXT = new Set([
    '.jpg', '.jpeg', '.jpe', '.jfif', '.pjpeg',
    '.png', '.webp', '.gif', '.bmp', '.dib',
    '.tif', '.tiff', '.heic', '.heif', '.avif', '.ico',
  ]);

  /** Dosya secme penceresinde gosterilecek turler. */
  const ACCEPT = [...ALLOWED_EXT].join(',') + ',image/*';

  const limits = () => (Session.get() && Session.get().limits) || { maxPhotoMB: 50, maxFiles: 100 };

  const extOf = (name) => {
    const i = String(name).lastIndexOf('.');
    return i > -1 ? String(name).slice(i).toLowerCase() : '';
  };

  /**
   * Dosya kabul edilemiyorsa nedenini dondurur, kabul ediliyorsa null.
   * @returns {string|null}
   */
  function rejectionReason(file) {
    const ext = extOf(file.name);
    const mime = String(file.type || '').toLowerCase();
    const maxMB = limits().maxPhotoMB;

    if (mime === 'image/svg+xml' || ext === '.svg')
      return 'SVG dosyaları güvenlik nedeniyle kabul edilmiyor';
    if (!mime.startsWith('image/') && !ALLOWED_EXT.has(ext))
      return `desteklenmeyen dosya türü${ext ? ` (${ext})` : ''}`;
    if (file.size === 0) return 'dosya boş (0 bayt)';
    if (file.size > maxMB * 1024 * 1024)
      return `${(file.size / 1024 / 1024).toFixed(1)} MB — ${maxMB} MB sınırını aşıyor`;
    return null;
  }

  /** Dokunmatik + kamerali cihaz (telefon/tablet) tespiti. */
  const isMobile = () =>
    matchMedia('(hover: none) and (pointer: coarse)').matches ||
    /Android|iPhone|iPad|iPod/i.test(navigator.userAgent);

  /**
   * Gizli bir dosya secici acar.
   * @param {{multiple?:boolean, camera?:boolean}} opts camera=true ise
   *        telefonlarda dogrudan kamera acilir.
   */
  function pickFiles({ multiple = true, camera = false } = {}) {
    return new Promise((resolve) => {
      const input = document.createElement('input');
      input.type = 'file';
      input.accept = camera ? 'image/*' : ACCEPT;
      input.multiple = multiple && !camera;
      if (camera) input.capture = 'environment';
      input.onchange = () => resolve(Array.from(input.files || []));
      input.oncancel = () => resolve([]);
      input.click();
    });
  }

  /**
   * Telefonlarda once "kamera mı, galeri mi" diye sorar; masaustunde
   * dogrudan dosya secicisini acar.
   */
  async function pickWithSource({ multiple = true } = {}) {
    if (!isMobile()) return pickFiles({ multiple });

    const choice = await U.modal({
      title: 'Fotoğraf ekle',
      message: 'Fotoğrafı nereden eklemek istersiniz?',
      buttons: [
        { text: 'Vazgeç', value: null },
        { text: '🖼️ Galeriden Seç', value: 'gallery', cls: 'btn-outline' },
        { text: '📸 Kamerayla Çek', value: 'camera', cls: 'btn-primary' },
      ],
    });
    if (!choice) return [];
    return pickFiles({ multiple, camera: choice === 'camera' });
  }

  /**
   * Dosyalari yukler; once tarayicida eler, sonucu tek bir raporda birlestirir.
   * @returns {Promise<boolean>} en az bir dosya kaydedildiyse true
   */
  async function upload(personId, files, onProgress) {
    const clientSkipped = [];
    const ok = [];
    for (const f of files) {
      const reason = rejectionReason(f);
      if (reason) clientSkipped.push({ name: f.name, reason });
      else ok.push(f);
    }

    if (!ok.length) {
      await U.reportUpload({ received: files.length, saved: 0, skipped: [] }, clientSkipped);
      return false;
    }

    const max = limits().maxFiles;
    let saved = 0;
    const serverSkipped = [];

    // Cok sayida dosya sunucu sinirini asmasin diye parcalar halinde gonderilir
    for (let i = 0; i < ok.length; i += max) {
      const chunk = ok.slice(i, i + max);
      const result = await API.uploadPhotos(personId, chunk, (pct) => {
        if (onProgress) onProgress(pct, i / ok.length);
      });
      saved += result.saved || 0;
      serverSkipped.push(...(result.skipped || []));
    }

    await U.reportUpload({ received: files.length, saved, skipped: serverSkipped }, clientSkipped);
    return saved > 0;
  }

  /** Detay ekranindaki "Fotoğraf Ekle" akisi. */
  async function addTo(personId, onChange) {
    const files = await pickWithSource();
    if (!files.length) return;
    const added = await upload(personId, files);
    if (added && onChange) await onChange();
  }

  /* ------------------------------------------------------------------ */
  /* Fotograf yonetim penceresi                                          */
  /* ------------------------------------------------------------------ */

  /**
   * Kaydin fotograflarini yonetir: ekleme, degistirme, silme, siralama.
   * Her islem aninda sunucuya yazilir; "kaydedilmemis degisiklik" durumu olusmaz.
   */
  async function manage(personId, onChange) {
    let person = await API.getPerson(personId);
    let dirty = false;

    const bodyHTML = `
      <div class="pm-toolbar">
        <button class="btn btn-primary btn-sm" data-pm="add">➕ Fotoğraf Ekle</button>
        <span class="pm-hint">İlk sıradaki fotoğraf <b>kapak</b> olarak kullanılır.</span>
        <span class="pm-count" data-pm-count></span>
      </div>
      <div class="pm-grid" data-pm-grid></div>`;

    await U.modal({
      title: `Fotoğrafları Yönet · ${person.full_name}`,
      message: 'Değişiklikler anında kaydedilir.',
      bodyHTML,
      wide: true,
      buttons: [{ text: 'Kapat', value: true, cls: 'btn-primary' }],
      onMount: (backdrop) => {
        const grid = backdrop.querySelector('[data-pm-grid]');
        const countEl = backdrop.querySelector('[data-pm-count]');

        const render = () => {
          const photos = person.photos || [];
          countEl.textContent = `${photos.length} fotoğraf`;

          if (!photos.length) {
            grid.innerHTML =
              '<div class="pm-empty">Bu kayda ait fotoğraf yok. “Fotoğraf Ekle” ile başlayın.</div>';
            return;
          }

          grid.innerHTML = photos
            .map(
              (ph, i) => `
            <div class="pm-card" data-pm-id="${ph.id}">
              <div class="pm-thumb">
                <img src="${API.photoUrl(person.id, ph.filename)}?v=${encodeURIComponent(ph.uploaded_at)}"
                     alt="${escapeHtml(ph.original_name)}">
                ${i === 0 ? '<span class="pm-cover">⭐ Kapak</span>' : ''}
                <span class="pm-order">${i + 1}</span>
              </div>
              <div class="pm-meta">
                <b title="${escapeHtml(ph.original_name)}">${escapeHtml(U.truncate(ph.original_name, 22))}</b>
                <span>${escapeHtml(formatBytes(ph.size))} · ${escapeHtml(formatDate(ph.uploaded_at))}</span>
                ${
                  Session.isAdmin && ph.uploaded_by
                    ? `<span class="pm-by">👤 ${escapeHtml(ph.uploaded_by)}</span>`
                    : ''
                }
              </div>
              <div class="pm-actions">
                <button class="btn btn-ghost btn-sm" data-pm="left"    ${i === 0 ? 'disabled' : ''} title="Sola al">◀</button>
                <button class="btn btn-ghost btn-sm" data-pm="right"   ${i === photos.length - 1 ? 'disabled' : ''} title="Sağa al">▶</button>
                <button class="btn btn-ghost btn-sm" data-pm="cover"   ${i === 0 ? 'disabled' : ''} title="Kapak yap">⭐</button>
                <button class="btn btn-ghost btn-sm" data-pm="replace" title="Bu fotoğrafı değiştir">🔄</button>
                <button class="btn btn-ghost btn-sm pm-del" data-pm="delete" title="Sil">🗑</button>
              </div>
            </div>`
            )
            .join('');
        };

        const refresh = async () => {
          person = await API.getPerson(personId);
          dirty = true;
          render();
        };

        const saveOrder = async (ids) => {
          try {
            await API.reorderPhotos(personId, ids);
            await refresh();
          } catch (err) {
            U.toast(err.message, 'error');
          }
        };

        grid.addEventListener('click', async (e) => {
          const btn = e.target.closest('[data-pm]');
          if (!btn) return;
          const card = btn.closest('[data-pm-id]');
          const photoId = Number(card.dataset.pmId);
          const ids = (person.photos || []).map((p) => p.id);
          const index = ids.indexOf(photoId);
          const action = btn.dataset.pm;

          if (action === 'left' || action === 'right') {
            const target = action === 'left' ? index - 1 : index + 1;
            if (target < 0 || target >= ids.length) return;
            [ids[index], ids[target]] = [ids[target], ids[index]];
            return saveOrder(ids);
          }

          if (action === 'cover') {
            ids.splice(index, 1);
            ids.unshift(photoId);
            return saveOrder(ids);
          }

          if (action === 'replace') {
            const [file] = await pickFiles({ multiple: false });
            if (!file) return;
            const reason = rejectionReason(file);
            if (reason) return U.toast(`"${file.name}" kullanılamaz: ${reason}.`, 'error', 6000);
            btn.disabled = true;
            try {
              await API.replacePhoto(photoId, file);
              U.toast('Fotoğraf değiştirildi.', 'success');
              await refresh();
            } catch (err) {
              U.toast(err.message, 'error', 6000);
            } finally {
              btn.disabled = false;
            }
            return;
          }

          if (action === 'delete') {
            const photo = person.photos.find((p) => p.id === photoId);
            const ok = await U.confirm(
              'Fotoğrafı sil',
              `"${photo ? photo.original_name : ''}" kalıcı olarak silinecek.`,
              'Sil',
              'btn-danger'
            );
            if (!ok) return;
            try {
              await API.deletePhoto(photoId);
              U.toast('Fotoğraf silindi.', 'success');
              await refresh();
            } catch (err) {
              U.toast(err.message, 'error');
            }
          }
        });

        backdrop.querySelector('[data-pm="add"]').addEventListener('click', async () => {
          const files = await pickWithSource();
          if (!files.length) return;
          const added = await upload(personId, files);
          if (added) await refresh();
        });

        render();
      },
    });

    if (dirty && onChange) await onChange();
  }

  return { ACCEPT, ALLOWED_EXT, isMobile, rejectionReason, pickFiles, pickWithSource, upload, addTo, manage };
})();
