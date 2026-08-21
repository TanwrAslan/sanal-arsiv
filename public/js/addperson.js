/* ============================================== BÖLÜM 2 · Kişi ekleme ekrani */
const AddPerson = (() => {
  const { $, escapeHtml } = U;

  let staged = [];          // { file, url, id } — kaydetmeden once bekleyen fotograflar
  let rejected = [];        // { name, reason } — elenen dosyalar, kullaniciya gosterilir
  let seq = 0;

  /* ------------------------------------------------------ fotograf kuyrugu */
  /**
   * Secilen dosyalari kuyruga alir. Elenen dosyalar sessizce dusurulmez;
   * "elenen dosyalar" listesinde ekranda kalir.
   */
  function addFiles(fileList) {
    const incoming = Array.from(fileList);
    let added = 0;

    for (const file of incoming) {
      const reason = Photos.rejectionReason(file);
      if (reason) {
        rejected.push({ name: file.name, reason });
        continue;
      }
      if (staged.some((s) => s.file.name === file.name && s.file.size === file.size)) {
        rejected.push({ name: file.name, reason: 'bu dosya listede zaten var' });
        continue;
      }
      staged.push({ file, url: URL.createObjectURL(file), id: ++seq });
      added++;
    }

    renderThumbs();
    if (rejected.length)
      U.toast(
        `${incoming.length} dosyadan ${added} tanesi eklendi, ${rejected.length} tanesi elendi. Ayrıntılar aşağıda.`,
        'warn',
        5000
      );
  }

  function clearRejected() {
    rejected = [];
    renderThumbs();
  }

  function removeStaged(id) {
    const i = staged.findIndex((s) => s.id === Number(id));
    if (i > -1) {
      URL.revokeObjectURL(staged[i].url);
      staged.splice(i, 1);
      renderThumbs();
    }
  }

  function renderThumbs() {
    $('#photoPreviews').innerHTML = staged
      .map(
        (s, i) => `
      <div class="thumb">
        <img src="${s.url}" alt="${escapeHtml(s.file.name)}">
        <button class="thumb-del" data-thumb-del="${s.id}" title="Kaldır">✕</button>
        <span class="thumb-order">${i + 1}</span>
        <div class="thumb-name" title="${escapeHtml(s.file.name)} · ${escapeHtml(U.formatBytes(s.file.size))}">
          ${escapeHtml(U.truncate(s.file.name, 16))}
        </div>
      </div>`
      )
      .join('');

    // Elenen dosyalar ekranda kalir; kullanici kapatana kadar gorunur
    const box = $('#rejectedBox');
    if (!rejected.length) {
      box.classList.add('hidden');
      box.innerHTML = '';
    } else {
      box.classList.remove('hidden');
      box.innerHTML = `
        <div class="rejected-head">
          <b>⚠️ ${rejected.length} dosya eklenmedi</b>
          <button class="btn btn-ghost btn-sm" id="btnClearRejected">Listeyi temizle</button>
        </div>
        <ul class="rejected-list">
          ${rejected
            .map((r) => `<li><b>${escapeHtml(r.name)}</b> — ${escapeHtml(r.reason)}</li>`)
            .join('')}
        </ul>`;
      $('#btnClearRejected').addEventListener('click', clearRejected);
    }

    updateSaveInfo();
  }

  function updateSaveInfo() {
    const name = $('#fName').value.trim();
    const count = staged.length;
    const totalSize = staged.reduce((sum, s) => sum + s.file.size, 0);
    $('#saveInfo').innerHTML = name
      ? `<b>${escapeHtml(name)}</b> · ${
          count
            ? `${count} fotoğraf yüklenecek (${escapeHtml(U.formatBytes(totalSize))})`
            : 'fotoğraf eklenmedi'
        }`
      : 'Kaydetmeye hazır olduğunuzda formu tamamlayın.';
  }

  /* ---------------------------------------------------------- dogrulama */
  function validateTC() {
    const hint = $('#tcHint');
    const input = $('#fTc');
    const tc = input.value.replace(/\D/g, '');
    input.value = tc;
    input.classList.remove('valid', 'invalid');
    hint.className = 'hint';

    if (!tc) {
      hint.textContent = 'Geçerli bir T.C. Kimlik No girilmelidir.';
      return false;
    }
    if (tc.length !== 11) {
      hint.textContent = `${tc.length}/11 hane`;
      hint.classList.add('warn');
      input.classList.add('invalid');
      return false;
    }
    if (!U.isValidTCKN(tc)) {
      hint.textContent = '✕ Geçersiz T.C. Kimlik No — bu numarayla kayıt açılamaz.';
      hint.classList.add('err');
      input.classList.add('invalid');
      return false;
    }
    hint.textContent = '✓ Geçerli T.C. Kimlik No';
    hint.classList.add('ok');
    input.classList.add('valid');
    checkTcInUse(tc);
    return true;
  }

  /**
   * Ayni TC baska bir kayitta varsa uyarir. Kaydi ENGELLEMEZ — bir kisinin
   * bilincli olarak birden fazla kaydi olabilir — ama yanlislikla ikinci kez
   * girilen kayitlarin fark edilmesini saglar.
   */
  const checkTcInUse = U.debounce(async (tc) => {
    // Kullanici bu arada alani degistirdiyse sonucu yok say
    if ($('#fTc').value.replace(/\D/g, '') !== tc) return;
    let others;
    try {
      others = await API.tcUsage(tc);
    } catch {
      return; // uyari isteğe bagli; hata kullaniciyi mesgul etmesin
    }
    if (!others.length || $('#fTc').value.replace(/\D/g, '') !== tc) return;

    const hint = $('#tcHint');
    const nerede = others
      .map((p) => `${p.id}${p.full_name ? ' · ' + p.full_name : ''}`)
      .join(', ');
    hint.className = 'hint warn';
    hint.textContent = `⚠ Bu TC zaten kayıtlı: ${U.truncate(nerede, 70)} — yine de kaydedebilirsiniz.`;
  }, 400);

  const checkId = U.debounce(async () => {
    const id = $('#fId').value.trim();
    const hint = $('#idHint');
    const input = $('#fId');
    input.classList.remove('valid', 'invalid');
    hint.className = 'hint';
    if (!id) { hint.textContent = ''; return; }
    try {
      await API.getPerson(id);
      hint.textContent = '✕ Bu ID zaten kullanımda';
      hint.classList.add('err');
      input.classList.add('invalid');
    } catch {
      hint.textContent = '✓ Bu ID kullanılabilir';
      hint.classList.add('ok');
      input.classList.add('valid');
    }
  }, 350);

  /** Yil bazli siradaki ID'yi uretir: 2026-001 */
  async function generateId() {
    const year = new Date().getFullYear();
    try {
      const all = await API.listPersons({});
      const max = all.reduce((m, p) => {
        const match = /^(\d{4})-(\d+)$/.exec(String(p.id));
        return match && Number(match[1]) === year ? Math.max(m, Number(match[2])) : m;
      }, 0);
      $('#fId').value = `${year}-${String(max + 1).padStart(3, '0')}`;
      checkId();
    } catch (err) {
      U.toast(err.message, 'error');
    }
  }

  /* --------------------------------------------------------------- kayit */
  async function save() {
    const data = {
      id: $('#fId').value.trim(),
      tc: $('#fTc').value.replace(/\D/g, ''),
      full_name: $('#fName').value.trim(),
      department: $('#fDept').value.trim(),
      description: $('#fDesc').value.trim(),
      active: $('#fActive').checked,
      signed_doc: $('#fSigned').checked,
    };

    const problems = [];
    if (!data.id) problems.push('ID');
    if (!data.tc) problems.push('TC Kimlik No');
    if (!data.full_name) problems.push('İsim-Soyisim');
    if (problems.length)
      return U.toast(`Zorunlu alanlar eksik: ${problems.join(', ')}.`, 'error');

    // Gecersiz T.C. Kimlik No ile kayit acilamaz (sunucu da ayni kurali uygular)
    const tcIssue = U.tcProblem(data.tc);
    if (tcIssue) {
      validateTC();
      $('#fTc').focus();
      return U.toast(tcIssue, 'error', 5000);
    }

    const btn = $('#btnSave');
    btn.disabled = true;
    const original = btn.textContent;

    try {
      btn.textContent = '💾 Kaydediliyor…';
      await API.createPerson(data);
      U.toast(`"${data.full_name}" kaydedildi.`, 'success');

      let photoCount = 0;
      if (staged.length) {
        btn.textContent = '📤 Fotoğraflar yükleniyor… 0%';
        // Photos.upload elenen/atlanan her dosyayi kullaniciya raporlar
        await Photos.upload(
          data.id,
          staged.map((s) => s.file),
          (pct) => { btn.textContent = `📤 Fotoğraflar yükleniyor… ${pct}%`; }
        );
        const saved = await API.getPerson(data.id);
        photoCount = saved.photos.length;
      }

      clearForm();
      await Archive.refreshDepartments();
      await Archive.refreshStats();

      /* Kaydin ardindan ozet teklifi */
      const choice = await U.modal({
        title: '✅ Kayıt tamamlandı',
        message: `${data.full_name} (ID: ${data.id}) arşive eklendi${
          photoCount ? ` ve ${photoCount} fotoğraf yüklendi` : ''
        }. Kaydın özetini yeni bir pencerede görüntülemek ister misiniz?`,
        buttons: [
          { text: 'Hayır, teşekkürler', value: 'no' },
          { text: 'Arşivde Göster', value: 'archive', cls: 'btn-outline' },
          { text: '🪟 Özeti Göster', value: 'summary', cls: 'btn-primary' },
        ],
      });

      if (choice === 'summary') Summary.open(data.id);
      if (choice === 'archive') {
        App.switchTab('archive');
        await Archive.load();
        await Archive.expandRow(data.id);
      }
    } catch (err) {
      U.toast(err.message, 'error', 6000);
    } finally {
      btn.disabled = false;
      btn.textContent = original;
    }
  }

  function clearForm() {
    $('#personForm').reset();
    $('#fActive').checked = true;   // yeni kayitlar varsayilan olarak aktif
    $('#fSigned').checked = false;
    staged.forEach((s) => URL.revokeObjectURL(s.url));
    staged = [];
    rejected = [];
    renderThumbs();
    $('#idHint').textContent = '';
    $('#idHint').className = 'hint';
    $('#tcHint').textContent = 'Geçerli bir T.C. Kimlik No girilmelidir.';
    $('#tcHint').className = 'hint';
    ['#fId', '#fTc'].forEach((sel) => $(sel).classList.remove('valid', 'invalid'));
    updateSaveInfo();
  }

  /* -------------------------------------------------------------- baglar */
  function bind() {
    const dz = $('#dropzone');
    const input = $('#photoInput');

    input.accept = Photos.ACCEPT;
    refreshLimits();

    dz.addEventListener('click', () => input.click());
    input.addEventListener('change', () => { addFiles(input.files); input.value = ''; });

    ['dragenter', 'dragover'].forEach((ev) =>
      dz.addEventListener(ev, (e) => { e.preventDefault(); dz.classList.add('drag'); })
    );
    ['dragleave', 'drop'].forEach((ev) =>
      dz.addEventListener(ev, (e) => { e.preventDefault(); dz.classList.remove('drag'); })
    );
    dz.addEventListener('drop', (e) => {
      if (e.dataTransfer.files.length) addFiles(e.dataTransfer.files);
    });

    $('#photoPreviews').addEventListener('click', (e) => {
      const btn = e.target.closest('[data-thumb-del]');
      if (btn) removeStaged(btn.dataset.thumbDel);
    });

    $('#fTc').addEventListener('input', validateTC);
    $('#fId').addEventListener('input', checkId);
    $('#fName').addEventListener('input', updateSaveInfo);
    $('#btnGenId').addEventListener('click', generateId);
    $('#btnSave').addEventListener('click', save);
    $('#btnResetForm').addEventListener('click', async () => {
      if (await U.confirm('Formu temizle', 'Girilen bilgiler ve eklenen fotoğraflar silinecek.', 'Temizle'))
        clearForm();
    });

    $('#personForm').addEventListener('submit', (e) => { e.preventDefault(); save(); });
    $('#personForm').addEventListener('keydown', (e) => {
      if (e.key === 'Enter' && e.target.tagName !== 'TEXTAREA') { e.preventDefault(); save(); }
    });
  }

  /** Sunucudan gelen sinirlari dropzone metnine yansitir (giristen sonra cagrilir). */
  function refreshLimits() {
    const max = (Session.get() && Session.get().limits) || { maxPhotoMB: 50 };
    const hint = $('#dropzoneHint');
    if (hint)
      hint.textContent = `JPG, PNG, WEBP, GIF, HEIC, TIFF · dosya başına en fazla ${max.maxPhotoMB} MB`;
  }

  return { bind, clearForm, refreshLimits };
})();
