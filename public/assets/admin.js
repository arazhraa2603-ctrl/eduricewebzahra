(() => {
  const panel = document.getElementById('panel');
  const notice = document.getElementById('notice');
  const tokenUrl = '/api/csrf';
  let token = '';
  let state = {};
  let current = 'profile';
  let editing = null;
  const titles = { profile: 'Profil Peneliti', materials: 'Materi Metode RICE & Prinsip HARM', redFlags: 'Tanda Bahaya (Red Flags)', video: 'Video Edukatif Utama', questions: 'Bank Soal Kuis', scores: 'Riwayat Skor Siswa' };
  const esc = (v = '') => String(v).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const say = (message, error = false) => { notice.textContent = message; notice.className = `notice${error ? ' error' : ' success'}`; window.scrollTo({ top: 0, behavior: 'smooth' }); };
  async function request(url, options = {}) {
    const response = await fetch(url, { credentials: 'same-origin', ...options, headers: { ...(options.body ? { 'Content-Type': 'application/json' } : {}), ...(options.method && options.method !== 'GET' ? { 'X-CSRF-Token': token } : {}), ...(options.headers || {}) } });
    if (response.status === 401) { location.replace('/admin/login'); throw new Error('Sesi admin berakhir.'); }
    const data = response.status === 204 ? {} : await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(data.error || 'Permintaan gagal.');
    return data;
  }
  const field = (label, key, value, type = 'text', full = false, placeholder = '') => `<label class="field${full ? ' full' : ''}">${label}<input type="${type}" name="${key}" value="${esc(value)}" placeholder="${esc(placeholder)}" maxlength="${type === 'email' ? 180 : 1000}"></label>`;
  const area = (label, key, value, full = true, short = false) => `<label class="field${full ? ' full' : ''}">${label}<textarea name="${key}" class="${short ? 'short' : ''}" maxlength="4000">${esc(value)}</textarea></label>`;
  const actions = (submit = 'Simpan Perubahan') => `<div class="form-actions"><button class="button primary" type="submit">${submit}</button><button class="button outline" type="reset">Reset</button></div>`;
  const card = (title, hint, body) => `<section class="card"><h2>${title}</h2><p class="hint">${hint}</p>${body}</section>`;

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
          const ctx = canvas.getContext('2d');
          ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
          resolve(canvas.toDataURL('image/jpeg', quality));
        };
        img.onerror = () => reject(new Error('Gagal memproses file gambar.'));
        img.src = event.target.result;
      };
      reader.onerror = () => reject(new Error('Gagal membaca file gambar.'));
      reader.readAsDataURL(file);
    });
  }

  function readFileAsDataUrl(file) {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = (event) => resolve(event.target.result);
      reader.onerror = () => reject(new Error('Gagal membaca file video.'));
      reader.readAsDataURL(file);
    });
  }

  function renderProfile() {
    const d = state.profile || {};
    const photoBlock = `
      <div class="field full">
        Foto profil peneliti (JPG / PNG / WebP)
        <div style="display:flex;align-items:center;gap:14px;flex-wrap:wrap;margin-top:8px;padding:12px;border:1px solid #cbd5e1;border-radius:12px;background:#f8fafc;">
          <img id="profile-photo-preview" src="${esc(d.photoUrl || '')}" alt="Preview Foto Peneliti" style="width:76px;height:76px;border-radius:50%;object-fit:cover;border:2px solid #0d9488;${d.photoUrl ? '' : 'display:none;'}" />
          <div id="profile-photo-empty" style="width:76px;height:76px;border-radius:50%;background:#e2e8f0;color:#475569;display:${d.photoUrl ? 'none' : 'flex'};align-items:center;justify-content:center;font-weight:700;font-size:12px;text-align:center;">Belum ada foto</div>
          <div style="flex:1;min-width:200px;">
            <input type="file" id="profile-photo-file" accept="image/png,image/jpeg,image/webp" />
            <input type="hidden" name="photoUrl" id="profile-photo-url" value="${esc(d.photoUrl || '')}" />
            <p style="font-size:12px;color:#64748b;margin:6px 0 0;">Otomatis dikompres agar ringan &amp; tampil di halaman utama.</p>
            <button type="button" id="remove-profile-photo" class="small-button danger" style="margin-top:8px;${d.photoUrl ? '' : 'display:none;'}">Hapus Foto</button>
          </div>
        </div>
      </div>`;

    panel.innerHTML = card('Data profil penelitian', 'Data dan foto ini ditampilkan pada bagian Profil Peneliti di halaman utama.', `<form id="profile-form" class="form-grid">${photoBlock}${field('Nama lengkap', 'name', d.name)}${field('NIM / ID peneliti', 'studentId', d.studentId)}${field('Email', 'email', d.email, 'email')}${field('Program studi / fakultas', 'program', d.program)}${field('Universitas / institusi', 'institution', d.institution)}${field('Dosen pembimbing', 'advisor', d.advisor)}${field('Sasaran & lokasi uji coba', 'audience', d.audience)}${area('Judul penelitian', 'researchTitle', d.researchTitle, true, true)}<div class="field full">${actions()}</div></form>`);

    const form = document.getElementById('profile-form');
    const fileInput = document.getElementById('profile-photo-file');
    const hiddenInput = document.getElementById('profile-photo-url');
    const previewImg = document.getElementById('profile-photo-preview');
    const emptyBox = document.getElementById('profile-photo-empty');
    const removeBtn = document.getElementById('remove-profile-photo');

    const syncPhotoUI = (url) => {
      hiddenInput.value = url || '';
      if (url) {
        previewImg.src = url;
        previewImg.style.display = 'block';
        emptyBox.style.display = 'none';
        removeBtn.style.display = 'inline-block';
      } else {
        previewImg.src = '';
        previewImg.style.display = 'none';
        emptyBox.style.display = 'flex';
        removeBtn.style.display = 'none';
      }
    };

    fileInput.addEventListener('change', async (e) => {
      const file = e.target.files?.[0];
      if (!file) return;
      try {
        const compressed = await compressImageFile(file, 400, 0.82);
        syncPhotoUI(compressed);
        say('Foto siap disimpan. Klik "Simpan Perubahan" untuk menerapkan ke website.');
      } catch (err) {
        say(err.message, true);
      }
    });

    removeBtn.addEventListener('click', () => {
      fileInput.value = '';
      syncPhotoUI('');
    });

    form.addEventListener('reset', () => setTimeout(() => renderProfile(), 0));
    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      try {
        state.profile = await request('/api/admin/profile', { method: 'PUT', body: JSON.stringify(Object.fromEntries(new FormData(e.currentTarget))) });
        say('Profil dan foto peneliti berhasil disimpan.');
      } catch (err) {
        say(err.message, true);
      }
    });
  }

  function itemForm(collection) {
    const item = editing ? state[collection].find((v) => v.id === editing) : {};
    const heading = collection === 'materials' ? (item ? 'Edit materi' : 'Tambah materi') : collection === 'redFlags' ? (item ? 'Edit tanda bahaya' : 'Tambah tanda bahaya') : (item ? 'Edit soal' : 'Tambah soal');
    let contents = '';
    if (collection === 'materials') contents = `<div class="form-grid"><label class="field">Bagian<select name="type"><option value="rice" ${item?.type !== 'harm' ? 'selected' : ''}>Metode RICE</option><option value="harm" ${item?.type === 'harm' ? 'selected' : ''}>Prinsip HARM</option></select></label>${field('Huruf', 'letter', item?.letter || '', 'text')}${field('Judul', 'title', item?.title || '', 'text', true)}${field('Label / badge', 'badge', item?.badge || '')}${area('Arti', 'arti', item?.arti || '', true, true)}${area('Cara / tindakan', 'cara', item?.cara || '')}${area('Perhatian / kondisi rujukan', 'perhatian', item?.perhatian || '')}</div>`;
    if (collection === 'redFlags') contents = area('Isi tanda bahaya', 'text', item?.text || '');
    if (collection === 'questions') contents = `<div class="form-grid">${area('Pertanyaan', 'question', item?.question || '')}${area('Pilihan jawaban (satu per baris)', 'optionsText', (item?.options || []).join('\n'))}<label class="field">Nomor jawaban benar<select name="correctIndex">${(item?.options || ['', '', '']).map((_, i) => `<option value="${i}" ${Number(item?.correctIndex ?? 0) === i ? 'selected' : ''}>Pilihan ${i + 1}</option>`).join('')}</select></label>${area('Penjelasan jawaban', 'explanation', item?.explanation || '')}</div>`;
    return card(heading, 'Isi konten dengan bahasa yang jelas. Simpan untuk memperbarui halaman publik.', `<form id="item-form">${contents}${actions(item ? 'Simpan Edit' : 'Tambah')}</form>`);
  }
  function listRows(collection) {
    const items = state[collection] || [];
    if (!items.length) return '<div class="empty">Belum ada konten. Gunakan formulir di atas untuk menambahkannya.</div>';
    return `<div class="list">${items.map((item) => {
      const title = item.title || item.question || item.text;
      const sub = collection === 'materials' ? `${item.type === 'harm' ? 'HARM' : 'RICE'} · ${item.badge || ''}` : collection === 'questions' ? `${item.options.length} pilihan jawaban` : 'Tampil pada checklist rujukan';
      return `<article class="list-row"><div><div class="row-title">${esc(title)}</div><div class="row-sub">${esc(sub)}</div></div><div class="row-actions"><button class="small-button" data-edit="${esc(item.id)}">Edit</button><button class="small-button danger" data-delete="${esc(item.id)}">Hapus</button></div></article>`;
    }).join('')}</div>`;
  }
  function renderCollection(collection) {
    editing = editing && state[collection].some((item) => item.id === editing) ? editing : null;
    panel.innerHTML = itemForm(collection) + card('Konten tersimpan', 'Gunakan Edit untuk mengubah konten atau Hapus untuk menghapusnya.', listRows(collection));
    const form = document.getElementById('item-form');
    if (collection === 'questions') {
      const optionsInput = form.querySelector('[name="optionsText"]');
      const correctSelect = form.querySelector('[name="correctIndex"]');
      const syncAnswerOptions = () => {
        const count = optionsInput.value.split(/\r?\n/).map((line) => line.trim()).filter(Boolean).length;
        const selected = Number(correctSelect.value) || 0;
        correctSelect.innerHTML = Array.from({ length: Math.max(2, count) }, (_, index) => `<option value="${index}" ${selected === index ? 'selected' : ''}>Pilihan ${index + 1}</option>`).join('');
      };
      optionsInput.addEventListener('input', syncAnswerOptions);
      syncAnswerOptions();
    }
    form.addEventListener('reset', () => { editing = null; setTimeout(() => renderCollection(collection), 0); });
    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      const values = Object.fromEntries(new FormData(form));
      if (collection === 'questions') { values.options = values.optionsText.split(/\r?\n/).map((v) => v.trim()).filter(Boolean); delete values.optionsText; values.correctIndex = Number(values.correctIndex); }
      try {
        const url = editing ? `/api/admin/${collection}/${encodeURIComponent(editing)}` : `/api/admin/${collection}`;
        await request(url, { method: editing ? 'PUT' : 'POST', body: JSON.stringify(values) });
        editing = null; await load(); render(); say('Konten berhasil disimpan.');
      } catch (err) { say(err.message, true); }
    });
    panel.querySelectorAll('[data-edit]').forEach((button) => button.addEventListener('click', () => { editing = button.dataset.edit; renderCollection(collection); }));
    panel.querySelectorAll('[data-delete]').forEach((button) => button.addEventListener('click', async () => {
      try { await request(`/api/admin/${collection}/${encodeURIComponent(button.dataset.delete)}`, { method: 'DELETE' }); editing = null; await load(); render(); say('Konten berhasil dihapus.'); }
      catch (err) { say(err.message, true); }
    }));
  }

  function renderVideo() {
    const v = state.video || {};
    const initialType = v.type || (v.url?.startsWith('data:video/') ? 'upload' : 'youtube');
    const isUploadedData = Boolean(v.url && v.url.startsWith('data:video/'));
    const chapters = Array.from({ length: 4 }, (_, i) => v.chapters?.[i] || { time: '', title: '', caption: '' });

    panel.innerHTML = card(
      'Video Edukatif Utama (±22 Detik)',
      'Unggah langsung file video .mp4 / .webm (maksimal 3,2 MB) atau tempel tautan YouTube / Google Drive / MP4.',
      `<form id="video-form">
        <div class="form-grid">
          ${field('Judul section di halaman utama', 'sectionTitle', v.sectionTitle || 'Video Edukatif Simulasi Pertolongan Pertama', 'text', true)}
          ${field('Judul video utama', 'title', v.title || '', 'text', true)}
          ${field('Durasi video (MM:SS)', 'duration', v.duration || '00:22', 'text', false, '00:22')}
          <label class="field">Sumber video
            <select name="type" id="video-source-type">
              <option value="upload" ${initialType === 'upload' ? 'selected' : ''}>Upload File Video (.mp4 / .webm — maks 3,2 MB)</option>
              <option value="youtube" ${initialType === 'youtube' ? 'selected' : ''}>Link YouTube</option>
              <option value="gdrive" ${initialType === 'gdrive' ? 'selected' : ''}>Link Google Drive</option>
              <option value="mp4" ${initialType === 'mp4' ? 'selected' : ''}>Link Direct MP4 (HTTPS)</option>
            </select>
          </label>
          ${area('Ringkasan singkat (tampil di preview beranda)', 'previewSummary', v.previewSummary || '', true, true)}
          ${area('Deskripsi lengkap (tampil di halaman Video Edukatif)', 'description', v.description || '')}

          <div id="video-upload-box" class="field full" style="${initialType === 'upload' ? '' : 'display:none;'}">
            Pilih file video (.mp4 / .webm, maksimal 3,2 MB)
            <div style="margin-top:8px;padding:14px;border:1px solid #cbd5e1;border-radius:12px;background:#f8fafc;">
              <input type="file" id="video-file-input" accept="video/mp4,video/webm" />
              <p style="font-size:12px;color:#64748b;margin:6px 0 0;">Tips: Untuk video 22 detik, ekspor resolusi 720p di CapCut atau kirim ke WhatsApp lalu unduh ulang agar ukuran file di bawah 3 MB.</p>
              <div id="video-upload-preview-wrap" style="margin-top:12px;${isUploadedData ? '' : 'display:none;'}">
                <video id="video-upload-preview" controls playsinline style="width:100%;max-height:260px;border-radius:10px;background:#0f172a;" src="${isUploadedData ? esc(v.url) : ''}"></video>
                <button type="button" id="remove-uploaded-video" class="small-button danger" style="margin-top:8px;">Hapus File Video</button>
              </div>
            </div>
          </div>

          <div id="video-link-box" class="field full" style="${initialType !== 'upload' ? '' : 'display:none;'}">
            <label class="field full">URL video (YouTube / Google Drive / MP4 HTTPS)
              <input type="url" id="video-link-input" value="${!isUploadedData ? esc(v.url || '') : ''}" placeholder="https://www.youtube.com/watch?v=... atau https://drive.google.com/file/d/.../view" maxlength="1000" />
            </label>
          </div>

          <input type="hidden" name="url" id="video-final-url" value="${esc(v.url || '')}" />
          ${area('Poin kunci pembelajaran (satu poin per baris)', 'keypointsText', (v.keypoints || []).join('\n'))}
        </div>

        <details style="margin-top:18px;border:1px solid #e2e8f0;border-radius:12px;padding:12px 14px;">
          <summary style="cursor:pointer;font-weight:700;font-size:14px;">Chapter Timestamps (Opsional — boleh dikosongkan untuk video singkat 22 detik)</summary>
          <div class="chapter-grid" style="margin-top:12px;">
            ${chapters.map((ch, i) => `<div class="chapter-card"><strong>Chapter ${i + 1}</strong><label class="field">Waktu (MM:SS)<input name="chapterTime${i}" value="${esc(ch.time)}" placeholder="00:05"></label><label class="field">Judul<input name="chapterTitle${i}" value="${esc(ch.title)}"></label><label class="field">Poin / caption<input name="chapterCaption${i}" value="${esc(ch.caption)}"></label></div>`).join('')}
          </div>
        </details>
        ${actions()}
      </form>`
    );

    const form = document.getElementById('video-form');
    const typeSelect = document.getElementById('video-source-type');
    const uploadBox = document.getElementById('video-upload-box');
    const linkBox = document.getElementById('video-link-box');
    const fileInput = document.getElementById('video-file-input');
    const linkInput = document.getElementById('video-link-input');
    const finalUrlInput = document.getElementById('video-final-url');
    const previewWrap = document.getElementById('video-upload-preview-wrap');
    const previewVideo = document.getElementById('video-upload-preview');
    const removeVideoBtn = document.getElementById('remove-uploaded-video');
    const durationInput = form.querySelector('[name="duration"]');

    let uploadedDataUrl = isUploadedData ? v.url : '';

    const syncSourceMode = () => {
      const mode = typeSelect.value;
      if (mode === 'upload') {
        uploadBox.style.display = 'block';
        linkBox.style.display = 'none';
        finalUrlInput.value = uploadedDataUrl;
      } else {
        uploadBox.style.display = 'none';
        linkBox.style.display = 'block';
        finalUrlInput.value = linkInput.value.trim();
      }
    };

    typeSelect.addEventListener('change', syncSourceMode);
    linkInput.addEventListener('input', () => {
      if (typeSelect.value !== 'upload') finalUrlInput.value = linkInput.value.trim();
    });

    fileInput.addEventListener('change', async (e) => {
      const file = e.target.files?.[0];
      if (!file) return;
      const maxBytes = 3.2 * 1024 * 1024;
      if (file.size > maxBytes) {
        fileInput.value = '';
        say(`Ukuran file ${(file.size / (1024 * 1024)).toFixed(2)} MB melebihi batas 3,2 MB. Silakan kompres video terlebih dahulu.`, true);
        return;
      }
      try {
        const dataUrl = await readFileAsDataUrl(file);
        uploadedDataUrl = dataUrl;
        finalUrlInput.value = dataUrl;
        previewVideo.src = dataUrl;
        previewWrap.style.display = 'block';
        previewVideo.onloadedmetadata = () => {
          if (Number.isFinite(previewVideo.duration) && previewVideo.duration > 0) {
            const total = Math.round(previewVideo.duration);
            const mm = String(Math.floor(total / 60)).padStart(2, '0');
            const ss = String(total % 60).padStart(2, '0');
            durationInput.value = `${mm}:${ss}`;
          }
        };
        say('Video berhasil dimuat. Klik "Simpan Perubahan" untuk menyimpan ke website.');
      } catch (err) {
        say(err.message, true);
      }
    });

    removeVideoBtn.addEventListener('click', () => {
      fileInput.value = '';
      uploadedDataUrl = '';
      finalUrlInput.value = '';
      previewVideo.src = '';
      previewWrap.style.display = 'none';
    });

    form.addEventListener('reset', () => setTimeout(() => renderVideo(), 0));
    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      syncSourceMode();
      const values = Object.fromEntries(new FormData(e.currentTarget));
      const filledChapters = chapters
        .map((_, i) => ({ time: values[`chapterTime${i}`]?.trim() || '', title: values[`chapterTitle${i}`]?.trim() || '', caption: values[`chapterCaption${i}`]?.trim() || '' }))
        .filter((ch) => ch.time || ch.title || ch.caption);

      const data = {
        sectionTitle: values.sectionTitle,
        title: values.title,
        previewSummary: values.previewSummary,
        description: values.description,
        duration: values.duration || '00:22',
        type: values.type,
        url: values.url,
        keypoints: values.keypointsText.split(/\r?\n/).map((x) => x.trim()).filter(Boolean),
        chapters: filledChapters
      };

      try {
        state.video = await request('/api/admin/video', { method: 'PUT', body: JSON.stringify(data) });
        say('Video edukatif berhasil disimpan dan langsung aktif di website.');
      } catch (err) {
        say(err.message, true);
      }
    });
  }

  function renderScores() {
    const scores = state.scores || [];
    const average = scores.length ? (scores.reduce((sum, score) => sum + score.score / Math.max(score.total, 1), 0) / scores.length * 100).toFixed(0) : 0;
    const rows = scores.length ? `<div class="table-wrap"><table><thead><tr><th>Waktu</th><th>Nama siswa</th><th>Kelas</th><th>Skor</th></tr></thead><tbody>${scores.map((row) => `<tr><td>${esc(new Date(`${row.createdAt.replace(' ', 'T')}Z`).toLocaleString('id-ID'))}</td><td>${esc(row.studentName)}</td><td>${esc(row.className || '—')}</td><td><b>${row.score} / ${row.total}</b></td></tr>`).join('')}</tbody></table></div>` : '<div class="empty">Belum ada hasil kuis tersimpan.</div>';
    panel.innerHTML = `<div class="scores-summary"><div class="stat"><b>${scores.length}</b><span>Catatan skor</span></div><div class="stat"><b>${average}%</b><span>Rata-rata nilai</span></div></div>${card('Hasil kuis siswa', 'Skor dihitung di server dari kunci jawaban yang tersimpan. Maksimal 500 entri terbaru ditampilkan.', `<div class="toolbar"><h2>Riwayat skor</h2><a class="button primary" href="/api/admin/scores.csv">Ekspor CSV</a></div>${rows}`)}`;
  }
  function render() {
    document.getElementById('page-title').textContent = titles[current];
    document.querySelectorAll('.tab').forEach((tab) => tab.classList.toggle('active', tab.dataset.tab === current));
    if (current === 'profile') renderProfile();
    else if (current === 'video') renderVideo();
    else if (current === 'scores') renderScores();
    else renderCollection(current);
  }
  async function load() { state = await request('/api/admin/content'); }
  async function start() {
    try {
      token = (await request(tokenUrl)).csrfToken;
      const sessionData = await request('/api/session');
      if (!sessionData.authenticated) return location.replace('/admin/login');
      document.getElementById('admin-email').textContent = sessionData.email;
      await load(); render();
    } catch (error) { if (!error.message.includes('Sesi admin')) say(error.message, true); }
  }
  document.getElementById('tabs').addEventListener('click', (e) => { const tab = e.target.closest('[data-tab]'); if (tab) { current = tab.dataset.tab; editing = null; render(); } });
  document.getElementById('logout').addEventListener('click', async () => { try { await request('/api/admin/logout', { method: 'POST', body: '{}' }); location.replace('/admin/login'); } catch (err) { say(err.message, true); } });
  start();
})();
