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
  const field = (label, key, value, type = 'text', full = false) => `<label class="field${full ? ' full' : ''}">${label}<input type="${type}" name="${key}" value="${esc(value)}" maxlength="${type === 'email' ? 180 : 1000}"></label>`;
  const area = (label, key, value, full = true, short = false) => `<label class="field${full ? ' full' : ''}">${label}<textarea name="${key}" class="${short ? 'short' : ''}" maxlength="4000">${esc(value)}</textarea></label>`;
  const actions = (submit = 'Simpan Perubahan') => `<div class="form-actions"><button class="button primary" type="submit">${submit}</button><button class="button outline" type="reset">Reset</button></div>`;
  const card = (title, hint, body) => `<section class="card"><h2>${title}</h2><p class="hint">${hint}</p>${body}</section>`;
  function renderProfile() {
    const d = state.profile || {};
    panel.innerHTML = card('Data profil penelitian', 'Data ini ditampilkan pada profil peneliti di halaman utama.', `<form id="profile-form" class="form-grid">${field('Nama lengkap', 'name', d.name)}${field('NIM / ID peneliti', 'studentId', d.studentId)}${field('Email', 'email', d.email, 'email')}${field('Program studi / fakultas', 'program', d.program)}${field('Universitas / institusi', 'institution', d.institution)}${field('Dosen pembimbing', 'advisor', d.advisor)}${field('Sasaran & lokasi uji coba', 'audience', d.audience)}${area('Judul penelitian', 'researchTitle', d.researchTitle, true, true)}<div class="field full">${actions()}</div></form>`);
    document.getElementById('profile-form').addEventListener('submit', async (e) => { e.preventDefault(); try { state.profile = await request('/api/admin/profile', { method: 'PUT', body: JSON.stringify(Object.fromEntries(new FormData(e.currentTarget))) }); say('Profil peneliti berhasil disimpan.'); } catch (err) { say(err.message, true); } });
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
    const chapters = Array.from({ length: 4 }, (_, i) => v.chapters?.[i] || { time: '', title: '', caption: '' });
    panel.innerHTML = card('Video utama', 'Gunakan URL MP4 HTTPS langsung atau tautan video YouTube. Empat chapter wajib diisi.', `<form id="video-form"><div class="form-grid">${field('Judul video', 'title', v.title || '', 'text', true)}<label class="field">Jenis URL<select name="type"><option value="youtube" ${v.type !== 'mp4' ? 'selected' : ''}>YouTube</option><option value="mp4" ${v.type === 'mp4' ? 'selected' : ''}>MP4</option></select></label>${field('URL video', 'url', v.url || '', 'url', true)}${area('Deskripsi', 'description', v.description || '')}${area('Poin kunci (satu poin per baris)', 'keypointsText', (v.keypoints || []).join('\n'))}</div><h2 style="margin:22px 0 11px">4 chapter video</h2><div class="chapter-grid">${chapters.map((ch, i) => `<div class="chapter-card"><strong>Chapter ${i + 1}</strong><label class="field">Waktu (MM:SS)<input name="chapterTime${i}" value="${esc(ch.time)}" placeholder="01:20" required></label><label class="field">Judul<input name="chapterTitle${i}" value="${esc(ch.title)}" required></label><label class="field">Poin / caption<input name="chapterCaption${i}" value="${esc(ch.caption)}"></label></div>`).join('')}</div><p class="video-note">YouTube akan ditampilkan dalam iframe privacy-enhanced. MP4 menggunakan elemen video HTML5. Pastikan URL dapat diakses oleh siswa.</p>${actions()}</form>`);
    document.getElementById('video-form').addEventListener('submit', async (e) => {
      e.preventDefault(); const values = Object.fromEntries(new FormData(e.currentTarget));
      const data = { title: values.title, type: values.type, url: values.url, description: values.description, keypoints: values.keypointsText.split(/\r?\n/).map((x) => x.trim()).filter(Boolean), chapters: chapters.map((_, i) => ({ time: values[`chapterTime${i}`], title: values[`chapterTitle${i}`], caption: values[`chapterCaption${i}`] })) };
      try { state.video = await request('/api/admin/video', { method: 'PUT', body: JSON.stringify(data) }); say('Data video berhasil disimpan.'); }
      catch (err) { say(err.message, true); }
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
