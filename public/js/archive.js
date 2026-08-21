/* ================================================== BÖLÜM 1 · Arşiv ekrani */
const Archive = (() => {
  const { $, $$, escapeHtml, formatDate, truncate } = U;

  let rows = [];                       // ekranda gosterilen kayitlar
  const expanded = new Set();          // acik olan satirlarin ID'leri
  const detailCache = new Map();       // id -> tam kayit (fotograflar dahil)
  let sort = { key: 'created_at', dir: 'desc' };
  let lightboxPhotos = [], lightboxIndex = 0;

  /* --------------------------------------------------------- filtreler */
  const filters = () => ({
    q: $('#fltQuery').value.trim(),
    department: $('#fltDepartment').value,
    dateFrom: $('#fltDateFrom').value,
    dateTo: $('#fltDateTo').value,
    hasPhoto: $('#fltHasPhoto').value,
    active: $('#fltActive').value,
    signedDoc: $('#fltSigned').value,
    sort: sort.key,
    dir: sort.dir,
  });

  function filterText() {
    const f = filters();
    const parts = [];
    if (f.q) parts.push(`arama: "${f.q}"`);
    if (f.department) parts.push(`departman: ${f.department}`);
    if (f.active) parts.push(f.active === 'yes' ? 'yalnızca aktif' : 'yalnızca pasif');
    if (f.signedDoc) parts.push(f.signedDoc === 'yes' ? 'imzalı evrağı olanlar' : 'imzalı evrağı olmayanlar');
    if (f.dateFrom) parts.push(`başlangıç: ${f.dateFrom}`);
    if (f.dateTo) parts.push(`bitiş: ${f.dateTo}`);
    if (f.hasPhoto) parts.push(f.hasPhoto === 'yes' ? 'yalnızca fotoğraflı' : 'yalnızca fotoğrafsız');
    return parts.join(' · ');
  }

  /* --------------------------------------------------------- TC hucresi */
  /**
   * KVKK geregi TC Kimlik No maskeli gosterilir (123******01). Yanindaki göz
   * dugmesi o hucrenin tamamini gecici olarak acar; sayfa yenilendiginde ya da
   * liste tazelendiginde yeniden maskelenir. Tam numara ayrica duzenleme
   * penceresinde her zaman goruntulenir.
   *
   * Ice aktarilan eski kayitlarda dogrulamadan gecmeyen numaralar sari bir
   * uyari isaretiyle belirtilir (elle giriste bu numaralar zaten kabul edilmez).
   */
  function tcCell(tc) {
    const full = String(tc == null ? '' : tc);
    const suspect = full && !U.isValidTCKN(full);
    return `<span class="tc-box${suspect ? ' tc-suspect' : ''}"${
      suspect ? ' title="Bu numara T.C. Kimlik No doğrulamasından geçmiyor (içe aktarılmış kayıt)."' : ''
    }>
        <span class="tc-digits" data-tc-full="${escapeHtml(full)}"
              data-tc-mask="${escapeHtml(U.maskTC(full))}">${escapeHtml(U.maskTC(full))}</span>
        ${suspect ? '<span class="tc-warn" aria-label="Şüpheli TC">⚠</span>' : ''}
        <button type="button" class="tc-eye" data-tc-eye
                title="TC Kimlik No'yu göster" aria-label="TC Kimlik No'yu göster">👁</button>
      </span>`;
  }

  /** Göz düğmesi: hücreyi aç/kapa. */
  function toggleTc(btn) {
    const box = btn.closest('.tc-box');
    const digits = $('.tc-digits', box);
    if (!digits) return;
    const shown = box.classList.toggle('tc-open');
    digits.textContent = shown ? digits.dataset.tcFull : digits.dataset.tcMask;
    btn.title = shown ? 'TC Kimlik No\'yu gizle' : 'TC Kimlik No\'yu göster';
    btn.setAttribute('aria-label', btn.title);
  }

  /** Aktiflik / imzalı evrak rozeti. Yetkili kullanicida tiklanabilir. */
  function statusBadge(person, field) {
    const on = !!person[field];
    const labels =
      field === 'active'
        ? { yes: '● Aktif', no: '● Pasif' }
        : { yes: '● Var', no: '● Yok' };
    const title = Session.canEdit
      ? field === 'active'
        ? `Tıklayın: ${on ? 'pasife al' : 'aktife al'}`
        : `Tıklayın: imzalı evrak ${on ? 'yok olarak işaretle' : 'var olarak işaretle'}`
      : on ? labels.yes : labels.no;

    return `<button class="status-pill ${on ? 'on' : 'off'}${Session.canEdit ? ' clickable' : ''}"
              ${Session.canEdit ? `data-flag="${field}" data-flag-id="${escapeHtml(person.id)}"` : 'disabled'}
              title="${escapeHtml(title)}">${on ? labels.yes : labels.no}</button>`;
  }

  /* ------------------------------------------------------------ yukleme */
  async function load(keepExpanded = true) {
    if (!keepExpanded) expanded.clear();
    try {
      rows = await API.listPersons(filters());
    } catch (err) {
      return U.toast(err.message, 'error');
    }
    render();
    refreshStats();
  }

  async function refreshStats() {
    try {
      const s = await API.stats();
      $('#statChips').innerHTML =
        `<span class="chip">Kişi <b>${s.person_count}</b></span>
         <span class="chip">Fotoğraf <b>${s.photo_count}</b></span>
         <span class="chip">Departman <b>${s.dept_count}</b></span>`;
    } catch { /* oturum kapaliysa yoksay */ }
  }

  async function refreshDepartments() {
    try {
      const list = await API.departments();
      const sel = $('#fltDepartment');
      const current = sel.value;
      sel.innerHTML = '<option value="">Tümü</option>' +
        list.map((d) => `<option value="${escapeHtml(d)}">${escapeHtml(d)}</option>`).join('');
      sel.value = current;
      $('#departmentList').innerHTML = list.map((d) => `<option value="${escapeHtml(d)}">`).join('');
    } catch { /* yoksay */ }
  }

  /* ------------------------------------------------------------- cizim */
  function render() {
    const tbody = $('#personTableBody');
    $('#resultCount').innerHTML = `<b>${rows.length}</b> kayıt listeleniyor`;
    $('#emptyState').classList.toggle('hidden', rows.length > 0);
    $('#personTable').classList.toggle('hidden', rows.length === 0);

    $$('#personTable th.sortable').forEach((th) => {
      th.classList.toggle('sorted', th.dataset.sort === sort.key);
      th.classList.toggle('desc', th.dataset.sort === sort.key && sort.dir === 'desc');
    });

    tbody.innerHTML = rows.map(rowHTML).join('');
    expanded.forEach((id) => {
      if (rows.some((r) => String(r.id) === String(id))) renderDetail(id);
    });
  }

  /** Tablodaki sutun sayisi role gore degisir (denetim sutunu yalnizca admin'de). */
  const columnCount = () => 12 + (Session.isAdmin ? 1 : 0);

  function rowHTML(p) {
    const open = expanded.has(String(p.id));
    return `
      <tr class="row-main ${open ? 'expanded' : ''} ${p.active ? '' : 'is-passive'}" data-id="${escapeHtml(p.id)}">
        <td class="col-caret"><span class="caret">▶</span></td>
        <td class="cell-id" data-label="ID">${escapeHtml(p.id)}</td>
        <td class="cell-tc" data-label="TC Kimlik No">${tcCell(p.tc)}</td>
        <td class="cell-name" data-label="İsim-Soyisim">${escapeHtml(p.full_name)}</td>
        <td data-label="Departman">${p.department ? `<span class="badge">${escapeHtml(p.department)}</span>` : '<span class="badge badge-zero">—</span>'}</td>
        <td data-label="Aktiflik">${statusBadge(p, 'active')}</td>
        <td data-label="İmzalı Evrak">${statusBadge(p, 'signed_doc')}</td>
        <td class="cell-desc" data-label="Açıklama" title="${escapeHtml(p.description)}">${escapeHtml(truncate(p.description, 70)) || '—'}</td>
        <td class="col-num" data-label="Fotoğraf"><span class="badge ${p.photo_count ? 'badge-photo' : 'badge-zero'}">${p.photo_count ? '📷 ' + p.photo_count : '0'}</span></td>
        <td class="cell-date" data-label="Kayıt Tarihi">${formatDate(p.created_at)}</td>
        <td class="cell-date" data-label="Son Güncelleme">${formatDate(p.updated_at)}</td>
        ${
          Session.isAdmin
            ? `<td class="cell-by" data-label="Güncelleyen">${
                p.updated_by
                  ? `<span class="badge badge-user">👤 ${escapeHtml(p.updated_by)}</span>`
                  : '<span class="badge badge-zero">—</span>'
              }</td>`
            : ''
        }
        <td class="col-actions">${
          Session.canEdit
            ? `<button class="row-del" data-del="${escapeHtml(p.id)}" title="Kaydı sil">🗑</button>`
            : ''
        }</td>
      </tr>
      <tr class="row-detail" data-detail="${escapeHtml(p.id)}" ${open ? '' : 'hidden'}>
        <td colspan="${columnCount()}"><div class="detail-slot">Yükleniyor…</div></td>
      </tr>`;
  }

  function detailHTML(p) {
    const photos = p.photos || [];
    const canEdit = Session.canEdit;

    return `
      <div class="detail">
        <div class="detail-head">
          <h3>${escapeHtml(p.full_name)}</h3>
          <span class="badge">ID: ${escapeHtml(p.id)}</span>
          <div class="detail-actions">
            ${
              canEdit
                ? `<button class="btn btn-outline btn-sm" data-act="manage-photos">🖼️ Fotoğrafları Yönet</button>
                   <button class="btn btn-outline btn-sm" data-act="add-photo">📷 Fotoğraf Ekle</button>
                   <button class="btn btn-outline btn-sm" data-act="edit">✏️ Düzenle</button>`
                : ''
            }
            <button class="btn btn-outline btn-sm" data-act="summary">🪟 Özet Penceresi</button>
            <button class="btn btn-outline btn-sm" data-act="exp-csv">📄 CSV</button>
            <button class="btn btn-outline btn-sm" data-act="exp-xlsx">📊 XLSX</button>
            <button class="btn btn-outline btn-sm" data-act="exp-pdf">📕 PDF</button>
          </div>
        </div>

        <div class="detail-fields">
          <div class="dfield"><label>ID</label><div class="cell-id">${escapeHtml(p.id)}</div></div>
          <div class="dfield"><label>TC Kimlik No</label><div class="cell-tc">${tcCell(p.tc)}</div></div>
          <div class="dfield"><label>İsim-Soyisim</label><div>${escapeHtml(p.full_name)}</div></div>
          <div class="dfield"><label>Departman</label><div>${escapeHtml(p.department) || '—'}</div></div>
          <div class="dfield"><label>Aktiflik</label><div>${statusBadge(p, 'active')}</div></div>
          <div class="dfield"><label>İmzalı Evrak</label><div>${statusBadge(p, 'signed_doc')}</div></div>
          <div class="dfield"><label>Kayıt Tarihi</label><div>${formatDate(p.created_at)}</div></div>
          <div class="dfield"><label>Son Güncelleme</label><div>${formatDate(p.updated_at)}</div></div>
          ${
            Session.isAdmin
              ? `<div class="dfield dfield-audit">
                   <label>Son Güncelleyen 🔒</label>
                   <div>${p.updated_by ? '👤 ' + escapeHtml(p.updated_by) : '—'}</div>
                 </div>
                 <div class="dfield dfield-audit">
                   <label>Kaydı Oluşturan 🔒</label>
                   <div>${p.created_by ? '👤 ' + escapeHtml(p.created_by) : '—'}</div>
                 </div>`
              : ''
          }
          <div class="dfield dfield-wide"><label>Açıklama</label><div>${escapeHtml(p.description) || '—'}</div></div>
        </div>

        <div class="gallery-title">
          📷 Fotoğraflar (${photos.length})
          ${photos.length ? '<span class="gallery-hint">büyütmek için tıklayın</span>' : ''}
        </div>
        ${
          photos.length
            ? `<div class="gallery">${photos
                .map(
                  (ph, i) => `
              <figure>
                <img src="${API.photoUrl(p.id, ph.filename)}?v=${encodeURIComponent(ph.uploaded_at)}"
                     alt="${escapeHtml(ph.original_name)}" data-photo-index="${i}" loading="lazy">
                ${i === 0 && photos.length > 1 ? '<span class="cover-tag">⭐</span>' : ''}
                ${canEdit ? `<button class="photo-del" data-photo-del="${ph.id}" title="Fotoğrafı sil">✕</button>` : ''}
                <figcaption title="${escapeHtml(ph.original_name)}${
                    Session.isAdmin && ph.uploaded_by ? ' · yükleyen: ' + escapeHtml(ph.uploaded_by) : ''
                  }">${escapeHtml(truncate(ph.original_name, 18))}</figcaption>
              </figure>`
                )
                .join('')}</div>`
            : '<div class="no-photo">Bu kayda ait fotoğraf yüklenmemiş.</div>'
        }
      </div>`;
  }

  async function renderDetail(id) {
    const tr = $(`tr[data-detail="${CSS.escape(String(id))}"]`);
    if (!tr) return;
    const slot = $('.detail-slot', tr);
    try {
      let person = detailCache.get(String(id));
      if (!person) {
        person = await API.getPerson(id);
        detailCache.set(String(id), person);
      }
      slot.innerHTML = detailHTML(person);
    } catch (err) {
      slot.innerHTML = `<div class="detail"><span class="no-photo">${escapeHtml(err.message)}</span></div>`;
    }
  }

  async function toggleRow(id) {
    const key = String(id);
    const mainRow = $(`tr.row-main[data-id="${CSS.escape(key)}"]`);
    const detailRow = $(`tr[data-detail="${CSS.escape(key)}"]`);
    if (!mainRow || !detailRow) return;

    if (expanded.has(key)) {
      expanded.delete(key);
      mainRow.classList.remove('expanded');
      detailRow.hidden = true;
    } else {
      expanded.add(key);
      mainRow.classList.add('expanded');
      detailRow.hidden = false;
      await renderDetail(key);
    }
  }

  function invalidate(id) {
    detailCache.delete(String(id));
  }

  /* ------------------------------------------------- satir ici eylemler */
  async function handleDetailAction(id, action) {
    const person = detailCache.get(String(id)) || (await API.getPerson(id));

    if (action === 'exp-csv')  return Exporters.exportPerson(person, 'csv');
    if (action === 'exp-xlsx') return Exporters.exportPerson(person, 'xlsx');
    if (action === 'exp-pdf')  return Exporters.exportPerson(person, 'pdf');
    if (action === 'summary')  return Summary.open(person.id);

    const afterChange = async () => {
      invalidate(id);
      await load();
      await refreshStats();
    };

    if (action === 'add-photo')     return Photos.addTo(id, afterChange);
    if (action === 'manage-photos') return Photos.manage(id, afterChange);
    if (action === 'edit')          return editPerson(person);
  }

  async function editPerson(person) {
    const body = `
      <label>ID</label>
      <input id="eId" value="${escapeHtml(person.id)}" disabled>
      <label>TC Kimlik No</label>
      <input id="eTc" maxlength="11" inputmode="numeric" value="${escapeHtml(person.tc)}">
      <small class="hint" id="eTcHint">Düzenleme modunda tam numara görüntülenir.</small>
      <label>İsim-Soyisim</label>
      <input id="eName" value="${escapeHtml(person.full_name)}">
      <label>Departman</label>
      <input id="eDept" value="${escapeHtml(person.department)}">
      <label>Açıklama</label>
      <input id="eDesc" value="${escapeHtml(person.description)}">
      <label>Durum</label>
      <div class="switch-row">
        <label class="switch">
          <input type="checkbox" id="eActive" ${person.active ? 'checked' : ''}>
          <span class="switch-track"></span>
          <span class="switch-label">Aktif</span>
        </label>
        <label class="switch">
          <input type="checkbox" id="eSigned" ${person.signed_doc ? 'checked' : ''}>
          <span class="switch-track"></span>
          <span class="switch-label">İmzalı evrak var</span>
        </label>
      </div>
      <div class="modal-error" id="eErr"></div>`;

    await U.modal({
      title: 'Kaydı Düzenle',
      message: 'ID değiştirilemez. Diğer alanları güncelleyebilirsiniz.',
      bodyHTML: body,
      onMount: (backdrop) => {
        // Yazarken anlik TC geri bildirimi
        const input = $('#eTc', backdrop);
        const hint = $('#eTcHint', backdrop);
        const check = () => {
          const tc = input.value.replace(/\D/g, '');
          input.value = tc;
          input.classList.remove('valid', 'invalid');
          hint.className = 'hint';
          if (!tc) { hint.textContent = 'TC Kimlik No zorunludur.'; return; }
          if (tc.length !== 11) {
            hint.textContent = `${tc.length}/11 hane`;
            hint.classList.add('warn');
            input.classList.add('invalid');
            return;
          }
          if (U.isValidTCKN(tc)) {
            hint.textContent = '✓ Geçerli T.C. Kimlik No';
            hint.classList.add('ok');
            input.classList.add('valid');
          } else {
            hint.textContent = '✕ Geçersiz T.C. Kimlik No — kaydedilemez.';
            hint.classList.add('err');
            input.classList.add('invalid');
          }
        };
        input.addEventListener('input', check);
        check();
      },
      buttons: [
        { text: 'Vazgeç', value: false },
        {
          text: 'Güncelle', cls: 'btn-primary', keepOpen: true,
          onClick: async (backdrop, close) => {
            const data = {
              tc: $('#eTc', backdrop).value.replace(/\D/g, ''),
              full_name: $('#eName', backdrop).value.trim(),
              department: $('#eDept', backdrop).value.trim(),
              description: $('#eDesc', backdrop).value.trim(),
              active: $('#eActive', backdrop).checked,
              signed_doc: $('#eSigned', backdrop).checked,
            };

            const problem =
              U.tcProblem(data.tc) || (!data.full_name ? 'İsim-Soyisim zorunludur.' : null);
            if (problem) {
              $('#eErr', backdrop).textContent = problem;
              $('#eTc', backdrop).focus();
              return;
            }

            try {
              await API.updatePerson(person.id, data);
              close(true);
              U.toast('Kayıt güncellendi.', 'success');
              invalidate(person.id);
              await load();
              await refreshDepartments();
            } catch (err) {
              $('#eErr', backdrop).textContent = err.message;
            }
          },
        },
      ],
    });
  }

  async function deletePerson(id) {
    const person = rows.find((r) => String(r.id) === String(id));
    const ok = await U.confirm(
      'Kaydı sil',
      `"${person ? person.full_name : id}" (ID: ${id}) kaydı ve ona ait ${person ? person.photo_count : 0} fotoğraf kalıcı olarak silinecek. Bu işlem geri alınamaz.`,
      'Kalıcı olarak sil',
      'btn-danger'
    );
    if (!ok) return;
    try {
      await API.deletePerson(id);
      U.toast('Kayıt silindi.', 'success');
      expanded.delete(String(id));
      invalidate(id);
      await load();
      await refreshDepartments();
    } catch (err) {
      U.toast(err.message, 'error');
    }
  }

  /**
   * Aktiflik / imzali evrak durumunu tek tikla degistirir.
   * Yanit beklenirken rozet devre disi kalir; hata olursa eski hal geri gelir.
   */
  async function toggleFlag(btn) {
    const id = btn.dataset.flagId;
    const field = btn.dataset.flag;
    const person = rows.find((r) => String(r.id) === String(id));
    if (!person) return;

    const next = !person[field];
    btn.disabled = true;
    btn.classList.add('busy');

    try {
      const updated = await API.setFlags(id, { [field]: next });
      Object.assign(person, updated);
      invalidate(id);

      // Aktif bir durum filtresi varsa kayit listeden cikabilir; tam yenileme gerekir
      const f = filters();
      if ((field === 'active' && f.active) || (field === 'signed_doc' && f.signedDoc)) {
        await load();
      } else {
        render();
      }

      const labelMap = {
        active: next ? 'Aktif' : 'Pasif',
        signed_doc: next ? 'İmzalı evrak: Var' : 'İmzalı evrak: Yok',
      };
      U.toast(`${person.full_name} → ${labelMap[field]}`, 'success', 2200);
    } catch (err) {
      U.toast(err.message, 'error');
    } finally {
      btn.disabled = false;
      btn.classList.remove('busy');
    }
  }

  /* --------------------------------------------------------- lightbox */
  function openLightbox(personId, index) {
    const person = detailCache.get(String(personId));
    if (!person) return;
    lightboxPhotos = person.photos.map((ph) => ({
      url: API.photoUrl(personId, ph.filename),
      name: ph.original_name,
    }));
    lightboxIndex = index;
    showLightbox();
    $('#lightbox').classList.remove('hidden');
  }

  function showLightbox() {
    const item = lightboxPhotos[lightboxIndex];
    if (!item) return;
    $('#lightboxImg').src = item.url;
    $('#lightboxCaption').textContent =
      `${item.name}  ·  ${lightboxIndex + 1} / ${lightboxPhotos.length}`;
  }

  function moveLightbox(step) {
    if (!lightboxPhotos.length) return;
    lightboxIndex = (lightboxIndex + step + lightboxPhotos.length) % lightboxPhotos.length;
    showLightbox();
  }

  const closeLightbox = () => $('#lightbox').classList.add('hidden');

  /* ------------------------------------------------------------- baglar */
  function bind() {
    const reload = U.debounce(() => load(), 280);
    $('#fltQuery').addEventListener('input', reload);
    ['#fltDepartment', '#fltDateFrom', '#fltDateTo', '#fltHasPhoto', '#fltActive', '#fltSigned']
      .forEach((sel) => $(sel).addEventListener('change', () => load()));

    $('#btnClearFilters').addEventListener('click', () => {
      ['#fltQuery', '#fltDepartment', '#fltDateFrom', '#fltDateTo', '#fltHasPhoto',
       '#fltActive', '#fltSigned'].forEach((sel) => ($(sel).value = ''));
      load();
    });

    /* mobilde filtre panelini ac/kapa */
    const filterToggle = $('#btnToggleFilters');
    if (filterToggle)
      filterToggle.addEventListener('click', () => {
        const open = $('#panel-archive').classList.toggle('filters-open');
        filterToggle.setAttribute('aria-expanded', String(open));
      });

    $$('#personTable th.sortable').forEach((th) =>
      th.addEventListener('click', () => {
        const key = th.dataset.sort;
        sort = { key, dir: sort.key === key && sort.dir === 'asc' ? 'desc' : 'asc' };
        load();
      })
    );

    /* tablo icindeki tum tiklamalar tek dinleyicide toplanir */
    $('#personTableBody').addEventListener('click', async (e) => {
      const tcEye = e.target.closest('[data-tc-eye]');
      if (tcEye) { e.stopPropagation(); return toggleTc(tcEye); }

      const flagBtn = e.target.closest('[data-flag]');
      if (flagBtn) { e.stopPropagation(); return toggleFlag(flagBtn); }

      const delBtn = e.target.closest('[data-del]');
      if (delBtn) { e.stopPropagation(); return deletePerson(delBtn.dataset.del); }

      const photoDel = e.target.closest('[data-photo-del]');
      if (photoDel) {
        e.stopPropagation();
        const detailRow = photoDel.closest('tr[data-detail]');
        const id = detailRow.dataset.detail;
        if (!(await U.confirm('Fotoğrafı sil', 'Bu fotoğraf kalıcı olarak silinecek.', 'Sil', 'btn-danger'))) return;
        try {
          await API.deletePhoto(photoDel.dataset.photoDel);
          invalidate(id);
          U.toast('Fotoğraf silindi.', 'success');
          await load();
        } catch (err) { U.toast(err.message, 'error'); }
        return;
      }

      const img = e.target.closest('[data-photo-index]');
      if (img) {
        e.stopPropagation();
        return openLightbox(img.closest('tr[data-detail]').dataset.detail, Number(img.dataset.photoIndex));
      }

      const actionBtn = e.target.closest('[data-act]');
      if (actionBtn) {
        e.stopPropagation();
        return handleDetailAction(actionBtn.closest('tr[data-detail]').dataset.detail, actionBtn.dataset.act);
      }

      const mainRow = e.target.closest('tr.row-main');
      if (mainRow) return toggleRow(mainRow.dataset.id);
    });

    /* disa aktarma: bicim ve sutun secimi penceresi */
    $('#btnExport').addEventListener('click', () =>
      Exporters.openDialog(rows, { filterText: filterText() })
    );

    /* ice aktarma */
    $('#btnImport').addEventListener('click', () => $('#importInput').click());
    $('#importInput').addEventListener('change', async (e) => {
      const file = e.target.files[0];
      e.target.value = '';
      if (!file) return;
      await Importer.run(file, async () => {
        detailCache.clear();
        await load();
        await refreshDepartments();
      });
    });

    /* lightbox */
    $('#lightbox').addEventListener('click', (e) => {
      if (e.target.classList.contains('lb-close') || e.target.id === 'lightbox') closeLightbox();
      if (e.target.classList.contains('lb-prev')) moveLightbox(-1);
      if (e.target.classList.contains('lb-next')) moveLightbox(1);
    });
    document.addEventListener('keydown', (e) => {
      if ($('#lightbox').classList.contains('hidden')) return;
      if (e.key === 'Escape') closeLightbox();
      if (e.key === 'ArrowLeft') moveLightbox(-1);
      if (e.key === 'ArrowRight') moveLightbox(1);
    });
  }

  return { bind, load, refreshDepartments, refreshStats, invalidate, expandRow: toggleRow };
})();
