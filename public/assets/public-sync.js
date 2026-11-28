(() => {
  const esc = (value = '') => String(value).replace(/[&<>"']/g, (char) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[char]));
  const cls = 'rounded-2xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 p-5';
  let csrfToken = '';
  function setText(node, value) { if (node && value) node.textContent = value; }
  function renderMaterials(items, type, targetId) {
    const target = document.getElementById(targetId); if (!target) return;
    const records = items.filter((item) => item.type === type);
    target.innerHTML = `<div class="grid grid-cols-1 md:grid-cols-2 gap-5 mt-6">${records.map((item) => `<article class="${cls}"><div class="flex items-center gap-3 mb-3"><span class="w-11 h-11 rounded-xl ${type === 'harm' ? 'bg-harm-600' : 'bg-medical-600'} text-white font-extrabold text-xl flex items-center justify-center">${esc(item.letter || item.title.slice(0, 1))}</span><div><span class="text-[11px] font-bold uppercase tracking-wider text-medical-600">${esc(item.badge || (type === 'harm' ? 'Dilarang • Fase Akut' : 'Langkah RICE'))}</span><h3 class="text-base font-extrabold text-slate-900 dark:text-white">${esc(item.title)}</h3></div></div><p class="text-xs text-slate-600 dark:text-slate-300"><b>Arti:</b> ${esc(item.arti)}</p><p class="text-xs text-slate-700 dark:text-slate-200 mt-2"><b>${type === 'harm' ? 'Hindari:' : 'Cara:'}</b> ${esc(item.cara)}</p><p class="text-xs text-amber-800 dark:text-amber-300 bg-amber-50 dark:bg-amber-950/40 rounded-xl p-3 mt-3"><b>Perhatian:</b> ${esc(item.perhatian)}</p></article>`).join('')}</div>`;
  }
  function renderRedFlags(items) {
    const container = document.getElementById('redflags-checklist'); if (!container) return;
    container.innerHTML = items.map((item, index) => `<label class="redflag-row flex items-center gap-4 p-4 rounded-2xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700/80 hover:border-harm-400 transition-all cursor-pointer select-none"><input type="checkbox" class="redflag-check w-5 h-5 rounded text-harm-600 focus:ring-harm-500 border-slate-300 cursor-pointer shrink-0" /><span class="text-xs sm:text-sm font-semibold text-slate-800 dark:text-slate-100">${index + 1}. ${esc(item.text)}</span></label>`).join('');
    container.querySelectorAll('.redflag-check').forEach((check) => check.addEventListener('change', updateRedFlagStatus));
    const reset = document.getElementById('reset-redflags-btn'); if (reset) reset.onclick = () => { container.querySelectorAll('input').forEach((input) => { input.checked = false; }); updateRedFlagStatus(); };
  }
  function updateRedFlagStatus() {
    const count = document.querySelectorAll('#redflags-checklist .redflag-check:checked').length;
    setText(document.getElementById('redflags-title'), count ? `PERINGATAN RUJUKAN: ${count} Tanda Bahaya Ditemukan (${count}/${document.querySelectorAll('#redflags-checklist .redflag-check').length})` : `Belum Ada Tanda Bahaya Dipilih (0/${document.querySelectorAll('#redflags-checklist .redflag-check').length})`);
  }
  function renderQuiz(questions) {
    const container = document.getElementById('quiz-container'); if (!container) return;
    container.innerHTML = `<form id="student-quiz"><div class="rounded-2xl bg-medical-50 dark:bg-medical-950/30 border border-medical-200 dark:border-medical-800 p-4 mb-5 grid sm:grid-cols-2 gap-3"><label class="text-xs font-bold">Nama siswa<input required maxlength="120" name="studentName" class="block w-full mt-1 rounded-lg border border-slate-300 p-2.5 text-slate-900" autocomplete="name"></label><label class="text-xs font-bold">Kelas / jurusan<input maxlength="120" name="className" class="block w-full mt-1 rounded-lg border border-slate-300 p-2.5 text-slate-900" placeholder="Contoh: XI TKJ"></label></div>${questions.map((question, questionIndex) => `<fieldset class="p-5 sm:p-6 rounded-2xl bg-slate-50/60 dark:bg-slate-800/30 border border-slate-200/80 dark:border-slate-800 space-y-3 mb-5"><legend class="text-sm sm:text-base font-bold text-slate-900 dark:text-white">${questionIndex + 1}. ${esc(question.question)}</legend>${question.options.map((option, optionIndex) => `<label class="block p-3 rounded-xl border border-slate-200 dark:border-slate-700 text-xs sm:text-sm cursor-pointer"><input type="radio" name="${esc(question.id)}" value="${optionIndex}" required> <span class="ml-1">${esc(option)}</span></label>`).join('')}</fieldset>`).join('')}<button class="px-5 py-3 rounded-xl bg-medical-600 text-white font-bold text-sm" type="submit">Kirim jawaban & simpan skor</button><p class="text-xs text-slate-500 mt-3">Nama dan kelas digunakan untuk rekap hasil kuis penelitian.</p><p id="quiz-submit-message" class="mt-4 font-bold text-sm" role="status"></p></form>`;
    const form = document.getElementById('student-quiz');
    form.addEventListener('submit', async (event) => {
      event.preventDefault(); const data = new FormData(form);
      const answers = questions.map((q) => ({ id: q.id, selectedIndex: Number(data.get(q.id)) }));
      const resultEl = document.getElementById('quiz-submit-message');
      try {
        const response = await fetch('/api/quiz/submit', { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-CSRF-Token': csrfToken }, credentials: 'same-origin', body: JSON.stringify({ studentName: data.get('studentName'), className: data.get('className'), answers }) });
        const result = await response.json(); if (!response.ok) throw new Error(result.error || 'Tidak dapat menyimpan hasil.');
        resultEl.textContent = `Hasil tersimpan — skor ${result.score} / ${result.total}. Terima kasih sudah belajar.`;
        resultEl.className = 'mt-4 font-bold text-sm text-emerald-700 dark:text-emerald-300';
        form.querySelectorAll('input,button').forEach((input) => { input.disabled = true; });
      } catch (error) { resultEl.textContent = error.message; resultEl.className = 'mt-4 font-bold text-sm text-red-600'; }
    });
  }
  function youtubeId(url) {
    try {
      const parsed = new URL(url); if (!['youtube.com', 'www.youtube.com', 'm.youtube.com', 'youtu.be', 'www.youtube-nocookie.com'].includes(parsed.hostname)) return '';
      if (parsed.hostname.includes('youtu.be')) return parsed.pathname.slice(1).split('/')[0].replace(/[^\w-]/g, '');
      const id = parsed.searchParams.get('v') || parsed.pathname.match(/\/(?:embed|shorts)\/([^/?]+)/)?.[1] || '';
      return id.replace(/[^\w-]/g, '');
    } catch { return ''; }
  }
  function googleDriveEmbedUrl(url) {
    try {
      const parsed = new URL(url);
      if (parsed.hostname !== 'drive.google.com') return '';
      const match = parsed.pathname.match(/\/file\/d\/([^/]+)/);
      if (match) return `https://drive.google.com/file/d/${encodeURIComponent(match[1])}/preview`;
      const id = parsed.searchParams.get('id');
      return id ? `https://drive.google.com/file/d/${encodeURIComponent(id)}/preview` : '';
    } catch { return ''; }
  }
  function renderVideo(video) {
    if (!video) return;
    const durationText = video.duration || '00:22';
    setText(document.getElementById('active-video-title'), video.title);
    setText(document.getElementById('active-video-description'), video.description);
    setText(document.getElementById('active-video-duration-label'), `Durasi: ${durationText}`);
    setText(document.getElementById('player-slide-title'), video.title);

    const stage = document.getElementById('video-stage');
    if (stage && video.url) {
      if (stage.nextElementSibling) stage.nextElementSibling.hidden = true;
      stage.classList.remove('p-5', 'sm:p-8');
      if (video.type === 'upload' || video.url.startsWith('data:video/') || (video.type === 'mp4' && /^https:\/\//i.test(video.url))) {
        stage.innerHTML = `<video controls playsinline preload="metadata" class="w-full h-full object-contain bg-black" src="${esc(video.url)}" aria-label="${esc(video.title)}"></video>`;
      } else if (video.type === 'gdrive' || video.url.includes('drive.google.com')) {
        const embed = googleDriveEmbedUrl(video.url);
        if (embed) stage.innerHTML = `<iframe class="absolute inset-0 w-full h-full" src="${embed}" title="${esc(video.title)}" allow="autoplay; fullscreen" allowfullscreen></iframe>`;
      } else {
        const id = youtubeId(video.url);
        if (id) stage.innerHTML = `<iframe class="absolute inset-0 w-full h-full" src="https://www.youtube-nocookie.com/embed/${encodeURIComponent(id)}" title="${esc(video.title)}" allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share" referrerpolicy="strict-origin-when-cross-origin" allowfullscreen></iframe>`;
      }
    }

    const keypoints = document.getElementById('active-video-keypoints');
    if (keypoints) {
      keypoints.innerHTML = (video.keypoints || []).map((point) => `<li class="flex items-start gap-2.5"><span class="w-5 h-5 rounded-full bg-medical-100 dark:bg-medical-950 text-medical-700 dark:text-medical-300 flex items-center justify-center text-xs font-bold shrink-0 mt-0.5">&#10003;</span><span>${esc(point)}</span></li>`).join('');
    }

    const chaptersBox = document.getElementById('video-chapters');
    const playerChaptersWrap = document.getElementById('player-chapters-list')?.parentElement;
    const validChapters = Array.isArray(video.chapters) ? video.chapters.filter((ch) => ch && (ch.time || ch.title)) : [];
    if (chaptersBox) {
      if (validChapters.length) {
        chaptersBox.hidden = false;
        chaptersBox.innerHTML = validChapters.map((chapter) => `<div class="rounded-xl border border-slate-200 dark:border-slate-700 p-3"><p class="font-bold text-xs">${esc(chapter.time)} · ${esc(chapter.title)}</p><p class="text-xs text-slate-500 mt-1">${esc(chapter.caption)}</p></div>`).join('');
      } else {
        chaptersBox.hidden = true;
      }
    }
    if (playerChaptersWrap && !validChapters.length) {
      playerChaptersWrap.hidden = true;
    }

    const homeVideoCard = document.querySelector('#page-home [data-video-id]');
    if (homeVideoCard) {
      const homeSection = homeVideoCard.closest('section');
      if (homeSection && video.sectionTitle) setText(homeSection.querySelector('h2'), video.sectionTitle);
      const durBadge = homeVideoCard.querySelector('.font-mono.font-bold');
      if (durBadge) durBadge.textContent = durationText;
      const thumbBox = homeVideoCard.firstElementChild;
      if (thumbBox && video.url) {
        if (video.type === 'upload' || video.url.startsWith('data:video/') || video.type === 'mp4') {
          const existingSvg = thumbBox.querySelector('svg');
          if (existingSvg) existingSvg.outerHTML = `<video muted playsinline preload="metadata" class="absolute inset-0 w-full h-full object-cover opacity-85" src="${esc(video.url)}"></video>`;
        } else {
          const ytId = youtubeId(video.url);
          const existingSvg = thumbBox.querySelector('svg');
          if (ytId && existingSvg) existingSvg.outerHTML = `<img src="https://i.ytimg.com/vi/${encodeURIComponent(ytId)}/hqdefault.jpg" alt="${esc(video.title)}" class="absolute inset-0 w-full h-full object-cover opacity-85" />`;
        }
      }
    }
    document.querySelectorAll('#page-home [data-video-title]').forEach((el) => el.textContent = video.title);
    document.querySelectorAll('#page-home [data-video-description]').forEach((el) => el.textContent = video.previewSummary || video.description);
  }
  async function apply() {
    try {
      const [tokenResult, contentResponse] = await Promise.all([fetch('/api/csrf', { credentials: 'same-origin' }).then((r) => r.json()), fetch('/api/public/content', { credentials: 'same-origin' }).then((r) => r.json())]);
      csrfToken = tokenResult.csrfToken;
      const content = contentResponse;
      if (window.__riceHarmApplyContent) window.__riceHarmApplyContent(content);
      renderMaterials(content.materials || [], 'harm', 'harm-material-cards');
      renderRedFlags(content.redFlags || []);
      renderQuiz(content.questions || []);
      renderVideo(content.video || {});
      const profileSection = document.getElementById('profil-peneliti');
      if (profileSection) {
        const p = content.profile || {};
        const avatarBox = profileSection.querySelector('.w-28.h-28');
        if (avatarBox && p.photoUrl && (/^data:image\//i.test(p.photoUrl) || /^https:\/\//i.test(p.photoUrl))) {
          avatarBox.innerHTML = `<img src="${esc(p.photoUrl)}" alt="Foto ${esc(p.name || 'Peneliti')}" class="w-full h-full object-cover" />`;
        }
        setText(profileSection.querySelector('[data-profile-name]'), p.name);
        setText(profileSection.querySelector('[data-profile-id]'), `NIM / ID Peneliti: ${p.studentId || ''}`);
        setText(profileSection.querySelector('[data-profile-email]'), p.email);
        const emailButton = profileSection.querySelector('#copy-researcher-email'); if (emailButton && p.email) emailButton.dataset.email = p.email;
        setText(profileSection.querySelector('[data-profile-title]'), `“${p.researchTitle || ''}”`);
        setText(profileSection.querySelector('[data-profile-program]'), p.program);
        setText(profileSection.querySelector('[data-profile-institution]'), p.institution);
        setText(profileSection.querySelector('[data-profile-advisor]'), p.advisor);
        setText(profileSection.querySelector('[data-profile-audience]'), p.audience);
      }
    } catch (error) { console.error('Konten server belum dapat dimuat:', error); }
  }
  document.addEventListener('DOMContentLoaded', apply);
})();
