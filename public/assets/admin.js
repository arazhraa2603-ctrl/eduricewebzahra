(() => {
  const panel = document.getElementById('panel');
  const notice = document.getElementById('notice');
  let token = '';
  let state = {};
  let current = 'home';
  let editing = null; // id item yang sedang diubah, atau 'new' untuk item baru
  let dirty = false;

  const VIDEO_SLOTS = [
    { id: 'rice', number: 1, name: 'Metode RICE', subtitle: 'Langkah pertolongan pertama', fallback: '/videos/rice.mp4' },
    { id: 'harm', number: 2, name: 'Prinsip HARM', subtitle: 'Hal yang dihindari pada fase awal', fallback: '/videos/harm.mp4' }
  ];
  const MAX_VIDEO_MB = 200;
  const titles = {
    home: 'Mulai di sini', profile: 'Foto & Profil Peneliti', video: 'Video Edukasi', materials: 'Materi RICE & HARM',
    redFlags: 'Tanda Bahaya', questions: 'Soal Kuis', scores: 'Hasil Kuis Siswa'
  };
  const hints = {
    home: 'Ringkasan isi website dan hal yang masih perlu dilengkapi.',
    profile: 'Data ini tampil di bagian "Profil Peneliti" pada halaman utama.',
    video: 'Ada dua video: RICE dan HARM. Pilih file dari komputer, lalu video otomatis tampil di website.',
    materials: 'Ubah teks materi yang dibaca siswa. Klik "Ubah" pada materi yang ingin diperbaiki.',
    redFlags: 'Daftar tanda bahaya yang perlu dirujuk ke UKS atau fasilitas kesehatan.',
    questions: 'Soal pilihan ganda untuk siswa. Jawaban dinilai otomatis.',
    scores: 'Nilai siswa yang sudah mengerjakan kuis.'
  };

  const esc = (v = '') => String(v).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const say = (message, error = false) => {
    notice.textContent = message;
    notice.className = `notice${error ? ' error' : ' success'}`;
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };
  const clearNotice = () => { notice.textContent = ''; notice.className = 'notice'; };
  const setBusy = (button, busy, label) => {
    if (!button) return;
    if (busy) { button.dataset.label = button.textContent; button.disabled = true; if (label) button.textContent = label; }
    else { button.disabled = false; if (button.dataset.label) button.textContent = button.dataset.label; }
  };

  async function request(url, options = {}) {
    let response;
    try {
      response = await fetch(url, {
        credentials: 'same-origin', ...options,
        headers: {
          ...(options.body ? { 'Content-Type': 'application/json' } : {}),
          ...(options.method && options.method !== 'GET' ? { 'X-CSRF-Token': token } : {}),
          ...(options.headers || {})
        }
      });
    } catch { throw new Error('Tidak bisa terhubung ke server. Periksa koneksi internet Anda lalu coba lagi.'); }
    if (response.status === 401) { location.replace('/admin/login'); throw new Error('Sesi admin berakhir. Silakan masuk kembali.'); }
    const data = response.status === 204 ? {} : await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(data.error || 'Permintaan gagal. Silakan coba lagi.');
    return data;
  }
  const load = async () => { state = await request('/api/admin/content'); };

  const field = (label, key, value, { type = 'text', full = false, hint = '', placeholder = '', required = false } = {}) =>
    `<label class="field${full ? ' full' : ''}">${label}${required ? ' <em>(wajib)</em>' : ''}<input type="${type}" name="${key}" value="${esc(value)}" placeholder="${esc(placeholder)}" maxlength="${type === 'email' ? 180 : 500}"${required ? ' required' : ''}>${hint ? `<small>${hint}</small>` : ''}</label>`;
  const area = (label, key, value, { hint = '', short = false, required = false, rows } = {}) =>
    `<label class="field full">${label}${required ? ' <em>(wajib)</em>' : ''}<textarea name="${key}" class="${short ? 'short' : ''}" maxlength="4000"${rows ? ` rows="${rows}"` : ''}${required ? ' required' : ''}>${esc(value)}</textarea>${hint ? `<small>${hint}</small>` : ''}</label>`;
  const card = (title, hint, body, extra = '') => `<section class="card ${extra}"><h2>${title}</h2>${hint ? `<p class="hint">${hint}</p>` : ''}${body}</section>`;
  const watchDirty = (form) => { form.addEventListener('input', () => { dirty = true; }); };

  // ---------- Foto & profil ----------
  function compressImageFile(file, maxSize = 400, quality = 0.82) {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = (event) => {
        const img = new Image();
        img.onload = () => {
          const scale = Math.min(maxSize / img.width, maxSize / img.height, 1);
          const canvas = document.createElement('canvas');
          canvas.width = Math.max(1, Math.round(img.width * scale));
          canvas.height = Math.max(1, Math.round(img.height * scale));
          canvas.getContext('2d').drawImage(img, 0, 0, canvas.width, canvas.height);
          resolve(canvas.toDataURL('image/jpeg', quality));
        };
        img.onerror = () => reject(new Error('File ini bukan gambar yang bisa dibaca. Gunakan foto JPG, PNG, atau WebP.'));
        img.src = event.target.result;
      };
      reader.onerror = () => reject(new Error('Gagal membaca file foto.'));
      reader.readAsDataURL(file);
    });
  }

  function renderProfile() {
    const d = state.profile || {};
    const photo = `
      <div class="field full photo-field">
        <span>Foto peneliti</span>
        <div class="photo-row">
          <img id="profile-photo-preview" alt="Foto peneliti" src="${esc(d.photoUrl || '')}" class="avatar" style="${d.photoUrl ? '' : 'display:none'}">
          <div id="profile-photo-empty" class="avatar empty" style="${d.photoUrl ? 'display:none' : ''}">Belum ada foto</div>
          <div class="photo-actions">
            <label class="button primary file-button">Pilih foto dari komputer<input type="file" id="profile-photo-file" accept="image/png,image/jpeg,image/webp" hidden></label>
            <button type="button" id="remove-profile-photo" class="button outline" style="${d.photoUrl ? '' : 'display:none'}">Hapus foto</button>
            <small>Foto langsung tersimpan dan tampil di website. Ukuran dikecilkan otomatis.</small>
          </div>
        </div>
        <input type="hidden" name="photoUrl" id="profile-photo-url" value="${esc(d.photoUrl || '')}">
      </div>`;
    panel.innerHTML = card('Data peneliti', '', `<form id="profile-form" class="form-grid two">${photo}
      ${field('Nama lengkap', 'name', d.name, { required: true })}
      ${field('NIM', 'studentId', d.studentId)}
      ${field('Email', 'email', d.email, { type: 'email' })}
      ${field('Program studi', 'program', d.program)}
      ${field('Universitas', 'institution', d.institution)}
      ${field('Lokasi penelitian', 'audience', d.audience, { hint: 'Contoh: nama sekolah tempat penelitian.' })}
      ${field('Dosen pembimbing', 'advisor', d.advisor, { full: true, hint: 'Tulis semua nama pembimbing dalam satu kolom.' })}
      ${area('Judul penelitian', 'researchTitle', d.researchTitle, { short: true })}
      <div class="savebar full"><button class="button primary big" type="submit">Simpan perubahan</button><span class="muted-small">Perubahan langsung tampil di website setelah disimpan.</span></div>
    </form>`);
    const form = document.getElementById('profile-form');
    const fileInput = document.getElementById('profile-photo-file');
    const hidden = document.getElementById('profile-photo-url');
    const preview = document.getElementById('profile-photo-preview');
    const empty = document.getElementById('profile-photo-empty');
    const removeBtn = document.getElementById('remove-profile-photo');
    watchDirty(form);

    const syncPhoto = (url) => {
      hidden.value = url;
      preview.src = url; preview.style.display = url ? '' : 'none';
      empty.style.display = url ? 'none' : '';
      removeBtn.style.display = url ? '' : 'none';
    };
    const save = async (okMessage) => {
      const button = form.querySelector('button[type=submit]');
      setBusy(button, true, 'Menyimpan…');
      try {
        state.profile = await request('/api/admin/profile', { method: 'PUT', body: JSON.stringify(Object.fromEntries(new FormData(form))) });
        dirty = false; say(okMessage);
      } catch (err) { say(err.message, true); } finally { setBusy(button, false); }
    };
    fileInput.addEventListener('change', async (e) => {
      const file = e.target.files?.[0]; if (!file) return;
      try { syncPhoto(await compressImageFile(file)); await save('Foto berhasil disimpan dan sudah tampil di website.'); }
      catch (err) { say(err.message, true); }
    });
    removeBtn.addEventListener('click', async () => {
      if (!confirm('Hapus foto peneliti dari website?')) return;
      fileInput.value = ''; syncPhoto(''); await save('Foto dihapus.');
    });
    form.addEventListener('submit', (e) => { e.preventDefault(); save('Data peneliti berhasil disimpan.'); });
  }

  // Pustaka Blob menyembunyikan pesan dari server; minta ulang token agar alasan sebenarnya terbaca.
  async function explainUploadError(err, slot, ext) {
    const raw = err?.message || 'terjadi kesalahan';
    if (!/client token/i.test(raw)) return `${raw}. Silakan coba lagi.`;
    try {
      const res = await fetch('/api/admin/blob-upload', {
        method: 'POST', credentials: 'same-origin',
        headers: { 'Content-Type': 'application/json', 'X-CSRF-Token': token },
        body: JSON.stringify({ type: 'blob.generate-client-token', payload: { pathname: `videos/${slot.id}-video.${ext}`, clientPayload: null, multipart: false } })
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) return `${data.error || `server menjawab ${res.status}`} (kode ${res.status}).`;
    } catch { return 'tidak bisa terhubung ke server. Periksa koneksi internet Anda.'; }
    return 'server sudah memberi izin tetapi upload ke penyimpanan ditolak. Muat ulang halaman dan coba lagi.';
  }

  // ---------- Video ----------
  const savedVideo = (slot) => (state.videos || []).find((v) => v.id === slot.id) || null;

  function renderVideo() {
    const uploadReady = Boolean(window.EduriceBlob && window.EduriceBlob.upload);
    const cards = VIDEO_SLOTS.map((slot) => {
      const saved = savedVideo(slot);
      const src = saved?.url || slot.fallback;
      return `<section class="card video-card" data-slot="${slot.id}">
        <div class="video-head">
          <div><p class="eyebrow">VIDEO ${slot.number} DARI 2</p><h2>${slot.name}</h2><p class="hint">${slot.subtitle}</p></div>
          <span class="chip ${saved?.url ? 'ok' : 'warn'}">${saved?.url ? 'Video sudah diunggah' : 'Memakai video bawaan'}</span>
        </div>
        <div class="video-frame">
          <video controls playsinline preload="metadata" src="${esc(src)}"></video>
          <div class="video-missing" hidden>Belum ada video. Pilih file video di bawah ini.</div>
        </div>
        <div class="upload-box">
          <label class="button primary big file-button${uploadReady ? '' : ' disabled'}">${saved?.url ? 'Ganti video' : 'Pilih video dari komputer'}<input type="file" accept="video/mp4,video/webm,video/quicktime" hidden ${uploadReady ? '' : 'disabled'}></label>
          <div class="progress" hidden><div class="bar"></div></div>
          <p class="upload-status muted-small">Format MP4 · maksimal ${MAX_VIDEO_MB} MB · durasi sekitar 1 menit.${uploadReady ? '' : ' Fitur unggah belum siap, muat ulang halaman.'}</p>
        </div>
        <details class="more"><summary>Ubah judul dan deskripsi (opsional)</summary>
          <form class="video-text form-grid">
            ${field('Judul video', 'title', saved?.title, { placeholder: slot.name })}
            ${area('Deskripsi singkat', 'description', saved?.description, { short: true })}
            <div class="form-actions"><button class="button primary" type="submit">Simpan teks</button></div>
          </form>
        </details>
        ${saved?.url ? '<button type="button" class="link-danger" data-reset>Kembalikan ke video bawaan</button>' : ''}
      </section>`;
    }).join('');
    panel.innerHTML = `<div class="tips"><strong>Tips unggah video</strong><ul>
        <li>Gunakan file <b>.mp4</b>. Video dari HP atau CapCut biasanya sudah sesuai.</li>
        <li>Jangan tutup halaman ini selama batang kemajuan masih berjalan.</li>
        <li>Setelah selesai, video otomatis tampil di halaman <b>Video Edukatif</b> website.</li></ul></div><div class="video-grid">${cards}</div>`;

    panel.querySelectorAll('.video-frame video').forEach((video) => {
      video.addEventListener('error', () => { video.hidden = true; video.parentElement.querySelector('.video-missing').hidden = false; });
    });

    panel.querySelectorAll('.video-card').forEach((cardEl) => {
      const slot = VIDEO_SLOTS.find((s) => s.id === cardEl.dataset.slot);
      const input = cardEl.querySelector('input[type=file]');
      const progress = cardEl.querySelector('.progress');
      const bar = cardEl.querySelector('.bar');
      const status = cardEl.querySelector('.upload-status');
      const labelBtn = cardEl.querySelector('.file-button');

      const saveSlot = async (data) => {
        const saved = savedVideo(slot) || {};
        const body = { title: saved.title || '', description: saved.description || '', url: saved.url || '', ...data };
        const result = await request(`/api/admin/videos/${slot.id}`, { method: 'PUT', body: JSON.stringify(body) });
        const list = (state.videos || []).filter((v) => v.id !== slot.id); list.push(result); state.videos = list;
      };

      input.addEventListener('change', async () => {
        const file = input.files?.[0]; if (!file) return;
        clearNotice();
        const ext = (file.name.split('.').pop() || '').toLowerCase();
        if (!['mp4', 'webm', 'mov'].includes(ext) || !/^video\//.test(file.type || 'video/mp4')) { input.value = ''; return say('File harus berupa video MP4. Silakan pilih file lain.', true); }
        if (file.size > MAX_VIDEO_MB * 1024 * 1024) { input.value = ''; return say(`Ukuran video ${(file.size / 1048576).toFixed(0)} MB, melebihi batas ${MAX_VIDEO_MB} MB. Kecilkan ukurannya terlebih dahulu.`, true); }
        labelBtn.classList.add('disabled'); input.disabled = true;
        progress.hidden = false; bar.style.width = '0%';
        status.textContent = 'Mengunggah… jangan tutup halaman ini.';
        const warn = (e) => { e.preventDefault(); e.returnValue = ''; };
        window.addEventListener('beforeunload', warn);
        try {
          const blob = await window.EduriceBlob.upload(`videos/${slot.id}-video.${ext}`, file, {
            access: 'public', handleUploadUrl: '/api/admin/blob-upload', headers: { 'X-CSRF-Token': token },
            multipart: file.size > 8 * 1024 * 1024, contentType: file.type || 'video/mp4',
            onUploadProgress: ({ percentage }) => { const p = Math.min(99, Math.round(percentage)); bar.style.width = `${p}%`; status.textContent = `Mengunggah… ${p}%`; }
          });
          bar.style.width = '100%'; status.textContent = 'Menyimpan…';
          await saveSlot({ url: blob.url });
          say(`Video ${slot.number} (${slot.name}) berhasil diunggah dan sudah tampil di website.`);
          renderVideo();
        } catch (err) {
          progress.hidden = true; labelBtn.classList.remove('disabled'); input.disabled = false; input.value = '';
          status.textContent = `Format MP4 · maksimal ${MAX_VIDEO_MB} MB · durasi sekitar 1 menit.`;
          say(`Video gagal diunggah: ${await explainUploadError(err, slot, ext)}`, true);
        } finally { window.removeEventListener('beforeunload', warn); }
      });

      cardEl.querySelector('.video-text').addEventListener('submit', async (e) => {
        e.preventDefault();
        const button = e.currentTarget.querySelector('button'); setBusy(button, true, 'Menyimpan…');
        try { const data = Object.fromEntries(new FormData(e.currentTarget)); await saveSlot({ title: data.title, description: data.description }); say('Judul dan deskripsi video berhasil disimpan.'); }
        catch (err) { say(err.message, true); } finally { setBusy(button, false); }
      });

      cardEl.querySelector('[data-reset]')?.addEventListener('click', async () => {
        if (!confirm(`Kembalikan Video ${slot.number} ke video bawaan? Video yang sudah diunggah tidak akan tampil lagi.`)) return;
        try { await request(`/api/admin/videos/${slot.id}`, { method: 'DELETE' }); state.videos = (state.videos || []).filter((v) => v.id !== slot.id); say('Video dikembalikan ke bawaan.'); renderVideo(); }
        catch (err) { say(err.message, true); }
      });
    });
  }

  // ---------- Materi, tanda bahaya, soal ----------
  const COLLECTION = {
    materials: { noun: 'materi', add: 'Tambah materi baru' },
    redFlags: { noun: 'tanda bahaya', add: 'Tambah tanda bahaya' },
    questions: { noun: 'soal', add: 'Tambah soal baru' }
  };

  function itemForm(collection) {
    const isNew = editing === 'new';
    const item = isNew ? {} : (state[collection] || []).find((v) => v.id === editing) || {};
    let body = '';
    if (collection === 'materials') {
      body = `<div class="form-grid two">
        <label class="field">Termasuk bagian<select name="type"><option value="rice" ${item.type !== 'harm' ? 'selected' : ''}>Metode RICE (langkah yang dilakukan)</option><option value="harm" ${item.type === 'harm' ? 'selected' : ''}>Prinsip HARM (hal yang dihindari)</option></select></label>
        ${field('Huruf', 'letter', item.letter, { hint: 'Satu huruf, contoh: R', placeholder: 'R' })}
        ${field('Judul', 'title', item.title, { full: true, required: true, placeholder: 'Contoh: Rest (Istirahat)' })}
        ${field('Label kecil di atas judul', 'badge', item.badge, { full: true, placeholder: 'Contoh: Langkah 1 • Proteksi Awal' })}
        ${area('Arti / tujuan', 'arti', item.arti, { required: true, short: true })}
        ${area('Cara melakukan', 'cara', item.cara, { required: true, short: true })}
        ${area('Hal yang perlu diperhatikan', 'perhatian', item.perhatian, { short: true })}</div>`;
    } else if (collection === 'redFlags') {
      body = area('Isi tanda bahaya', 'text', item.text, { required: true, short: true, hint: 'Tulis satu kalimat yang jelas.' });
    } else {
      const opts = item.options && item.options.length ? item.options : ['', '', '', ''];
      const rows = Array.from({ length: Math.max(4, opts.length) }, (_, i) => `<div class="option-row"><input type="radio" name="correct" value="${i}" ${Number(item.correctIndex ?? 0) === i ? 'checked' : ''} aria-label="Jawaban benar ${String.fromCharCode(65 + i)}"><span class="opt-letter">${String.fromCharCode(65 + i)}</span><input type="text" name="opt${i}" value="${esc(opts[i] || '')}" maxlength="500" placeholder="Pilihan jawaban ${String.fromCharCode(65 + i)}"></div>`).join('');
      body = `${area('Pertanyaan', 'question', item.question, { required: true, short: true })}
        <div class="field full"><span>Pilihan jawaban <small>(isi minimal 2, lalu <b>pilih bulatan</b> di samping jawaban yang benar)</small></span><div class="options">${rows}</div></div>
        ${area('Penjelasan jawaban (opsional)', 'explanation', item.explanation, { short: true, hint: 'Ditampilkan setelah siswa menjawab.' })}`;
    }
    return card(isNew ? `Tambah ${COLLECTION[collection].noun}` : `Ubah ${COLLECTION[collection].noun}`, '',
      `<form id="item-form" class="form-grid">${body}<div class="savebar"><button class="button primary big" type="submit">Simpan</button><button class="button outline big" type="button" id="cancel-edit">Batal</button></div></form>`, 'editing');
  }

  function listRows(collection) {
    const items = state[collection] || [];
    if (!items.length) return `<div class="empty">Belum ada ${COLLECTION[collection].noun}. Klik tombol "${COLLECTION[collection].add}" di atas.</div>`;
    const row = (item, index) => {
      const title = item.title || item.question || item.text;
      let sub = '';
      if (collection === 'materials') sub = item.arti || '';
      else if (collection === 'questions') sub = `${(item.options || []).length} pilihan jawaban`;
      return `<article class="list-row"><span class="num">${index + 1}</span><div class="grow"><div class="row-title">${esc(title)}</div>${sub ? `<div class="row-sub">${esc(sub)}</div>` : ''}</div><div class="row-actions"><button class="button outline" data-edit="${esc(item.id)}">Ubah</button><button class="button danger" data-delete="${esc(item.id)}">Hapus</button></div></article>`;
    };
    if (collection === 'materials') {
      const group = (type, label) => { const g = items.filter((i) => (i.type === 'harm') === (type === 'harm')); return g.length ? `<h3 class="group-title">${label}</h3><div class="list">${g.map(row).join('')}</div>` : ''; };
      return group('rice', 'Metode RICE') + group('harm', 'Prinsip HARM');
    }
    return `<div class="list">${items.map(row).join('')}</div>`;
  }

  function renderCollection(collection) {
    const addBtn = editing ? '' : `<button class="button primary big" id="add-item">+ ${COLLECTION[collection].add}</button>`;
    panel.innerHTML = (editing ? itemForm(collection) : addBtn) + (editing ? '' : card('Daftar tersimpan', '', listRows(collection)));
    document.getElementById('add-item')?.addEventListener('click', () => { editing = 'new'; dirty = false; renderCollection(collection); window.scrollTo({ top: 0 }); });
    const form = document.getElementById('item-form');
    if (form) {
      watchDirty(form);
      document.getElementById('cancel-edit').addEventListener('click', () => { if (dirty && !confirm('Perubahan belum disimpan. Batalkan?')) return; editing = null; dirty = false; renderCollection(collection); });
      form.addEventListener('submit', async (e) => {
        e.preventDefault();
        const values = Object.fromEntries(new FormData(form));
        if (collection === 'questions') {
          const options = []; let correct = Number(values.correct);
          const map = {};
          for (let i = 0; values[`opt${i}`] !== undefined; i++) { const t = String(values[`opt${i}`]).trim(); if (t) { map[i] = options.length; options.push(t); } }
          if (options.length < 2) return say('Isi minimal dua pilihan jawaban.', true);
          if (map[correct] === undefined) return say('Pilih bulatan di samping jawaban yang benar (pada pilihan yang sudah diisi).', true);
          values.options = options; values.correctIndex = map[correct];
          ['correct', ...Array.from({ length: 12 }, (_, i) => `opt${i}`)].forEach((k) => delete values[k]);
        }
        const button = form.querySelector('button[type=submit]'); setBusy(button, true, 'Menyimpan…');
        try {
          const url = editing === 'new' ? `/api/admin/${collection}` : `/api/admin/${collection}/${encodeURIComponent(editing)}`;
          await request(url, { method: editing === 'new' ? 'POST' : 'PUT', body: JSON.stringify(values) });
          editing = null; dirty = false; await load(); renderCollection(collection); say('Berhasil disimpan dan sudah tampil di website.');
        } catch (err) { setBusy(button, false); say(err.message, true); }
      });
    }
    panel.querySelectorAll('[data-edit]').forEach((b) => b.addEventListener('click', () => { editing = b.dataset.edit; dirty = false; renderCollection(collection); window.scrollTo({ top: 0 }); }));
    panel.querySelectorAll('[data-delete]').forEach((b) => b.addEventListener('click', async () => {
      const item = (state[collection] || []).find((v) => v.id === b.dataset.delete);
      if (!confirm(`Hapus ${COLLECTION[collection].noun} ini?\n\n“${(item?.title || item?.question || item?.text || '').slice(0, 120)}”\n\nTindakan ini tidak bisa dibatalkan.`)) return;
      try { await request(`/api/admin/${collection}/${encodeURIComponent(b.dataset.delete)}`, { method: 'DELETE' }); await load(); renderCollection(collection); say('Berhasil dihapus.'); }
      catch (err) { say(err.message, true); }
    }));
  }

  // ---------- Hasil kuis ----------
  function renderScores() {
    const scores = state.scores || [];
    const average = scores.length ? (scores.reduce((sum, s) => sum + s.score / Math.max(s.total, 1), 0) / scores.length * 100).toFixed(0) : 0;
    const rows = scores.length ? `<div class="table-wrap"><table><thead><tr><th>Waktu</th><th>Nama siswa</th><th>Kelas</th><th>Skor</th></tr></thead><tbody>${scores.map((r) => `<tr><td>${esc(new Date(`${String(r.createdAt).replace(' ', 'T')}Z`).toLocaleString('id-ID'))}</td><td>${esc(r.studentName)}</td><td>${esc(r.className || '—')}</td><td><b>${r.score} / ${r.total}</b></td></tr>`).join('')}</tbody></table></div>` : '<div class="empty">Belum ada siswa yang mengerjakan kuis.</div>';
    panel.innerHTML = `<div class="scores-summary"><div class="stat"><b>${scores.length}</b><span>Siswa sudah mengerjakan</span></div><div class="stat"><b>${average}%</b><span>Rata-rata nilai</span></div></div>${card('Daftar nilai siswa', 'Menampilkan maksimal 500 hasil terbaru.', `<div class="toolbar"><a class="button primary" href="/api/admin/scores.csv">Unduh ke Excel (CSV)</a></div>${rows}`)}`;
  }

  // ---------- Beranda panel ----------
  function renderHome() {
    const p = state.profile || {};
    const profileOk = Boolean(p.name && p.studentId && p.photoUrl);
    const uploaded = VIDEO_SLOTS.filter((s) => savedVideo(s)?.url).length;
    const q = (state.questions || []).length, m = (state.materials || []).length, r = (state.redFlags || []).length;
    const item = (ok, title, text, tab, btn) => `<article class="check-card ${ok ? 'done' : 'todo'}"><span class="status">${ok ? '✓' : '!'}</span><div class="grow"><h3>${title}</h3><p>${text}</p></div><button class="button ${ok ? 'outline' : 'primary'}" data-go="${tab}">${btn}</button></article>`;
    panel.innerHTML = `<div class="welcome"><h2>Selamat datang 👋</h2><p>Dari sini Anda bisa mengubah isi website EduRICE. Pilih salah satu di bawah, atau gunakan menu di sebelah kiri. Setiap perubahan yang disimpan langsung tampil di website.</p><a class="button primary" href="/" target="_blank" rel="noreferrer">Lihat website</a></div>
      <div class="check-grid">
        ${item(profileOk, 'Foto & profil peneliti', profileOk ? 'Nama, NIM, dan foto sudah terisi.' : `Masih perlu dilengkapi: ${[!p.name && 'nama', !p.studentId && 'NIM', !p.photoUrl && 'foto'].filter(Boolean).join(', ')}.`, 'profile', profileOk ? 'Ubah' : 'Lengkapi')}
        ${item(uploaded === 2, 'Video edukasi', `${uploaded} dari 2 video sudah diunggah.${uploaded < 2 ? ' Sisanya memakai video bawaan.' : ''}`, 'video', uploaded === 2 ? 'Ubah' : 'Unggah video')}
        ${item(m > 0, 'Materi RICE & HARM', `${m} materi tersimpan.`, 'materials', 'Ubah materi')}
        ${item(r > 0, 'Tanda bahaya', `${r} tanda bahaya tersimpan.`, 'redFlags', 'Ubah')}
        ${item(q > 0, 'Soal kuis', `${q} soal tersimpan.`, 'questions', 'Ubah soal')}
        ${item(true, 'Hasil kuis siswa', `${(state.scores || []).length} siswa sudah mengerjakan.`, 'scores', 'Lihat nilai')}
      </div>`;
    panel.querySelectorAll('[data-go]').forEach((b) => b.addEventListener('click', () => go(b.dataset.go)));
  }

  function render() {
    document.getElementById('page-title').textContent = titles[current];
    document.getElementById('page-hint').textContent = hints[current] || '';
    document.querySelectorAll('.tab').forEach((tab) => tab.classList.toggle('active', tab.dataset.tab === current));
    if (current === 'home') renderHome();
    else if (current === 'profile') renderProfile();
    else if (current === 'video') renderVideo();
    else if (current === 'scores') renderScores();
    else renderCollection(current);
  }
  async function go(tab) {
    if (dirty && !confirm('Ada perubahan yang belum disimpan. Tetap pindah halaman?')) return;
    current = tab; editing = null; dirty = false; clearNotice();
    try { if (tab !== 'video') await load(); } catch (err) { say(err.message, true); }
    render(); window.scrollTo({ top: 0 });
  }

  async function start() {
    try {
      token = (await request('/api/csrf')).csrfToken;
      const sessionData = await request('/api/session');
      if (!sessionData.authenticated) return location.replace('/admin/login');
      document.getElementById('admin-email').textContent = sessionData.email;
      await load(); render();
    } catch (error) { if (!/Sesi admin/.test(error.message)) say(error.message, true); }
  }
  window.addEventListener('beforeunload', (e) => { if (dirty) { e.preventDefault(); e.returnValue = ''; } });
  document.getElementById('tabs').addEventListener('click', (e) => { const tab = e.target.closest('[data-tab]'); if (tab) go(tab.dataset.tab); });
  document.getElementById('logout').addEventListener('click', async () => {
    try { await request('/api/admin/logout', { method: 'POST', body: '{}' }); location.replace('/admin/login'); } catch (err) { say(err.message, true); }
  });
  start();
})();
