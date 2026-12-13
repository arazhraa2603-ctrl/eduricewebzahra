require('dotenv').config();

const path = require('node:path');
const crypto = require('node:crypto');
const express = require('express');
const session = require('express-session');
const { createClient } = require('@libsql/client');
const bcrypt = require('bcryptjs');
const helmet = require('helmet');
const { handleUpload } = require('@vercel/blob/client');

async function main() {
const app = express();
const PORT = Number(process.env.PORT || 3000);
const isProduction = process.env.NODE_ENV === 'production' || Boolean(process.env.VERCEL);
const sessionSecret = process.env.SESSION_SECRET;
const adminEmail = String(process.env.ADMIN_EMAIL || '').trim().toLowerCase();
const adminPassword = process.env.ADMIN_PASSWORD || '';

if (!sessionSecret || sessionSecret.length < 32) {
  throw new Error('SESSION_SECRET wajib diisi dengan string acak minimal 32 karakter.');
}
if (!adminEmail || adminPassword.length < 12) {
  throw new Error('ADMIN_EMAIL dan ADMIN_PASSWORD (minimal 12 karakter) wajib diatur sebelum server dijalankan.');
}

const databaseUrl = process.env.TURSO_DATABASE_URL;
const databaseToken = process.env.TURSO_AUTH_TOKEN || process.env.TURSO_DATABASE_TURSO_AUTH_TOKEN;
if (!databaseUrl || !databaseToken) throw new Error('TURSO_DATABASE_URL dan TURSO_AUTH_TOKEN wajib diatur. Buat database Turso dan hubungkan ke project Vercel.');
const db = createClient({ url: databaseUrl, authToken: databaseToken });
const q = (sql) => ({
  async get(...args) { const result = await db.execute({ sql, args }); return result.rows[0] ? { ...result.rows[0] } : undefined; },
  async all(...args) { const result = await db.execute({ sql, args }); return result.rows.map((row) => ({ ...row })); },
  async run(...args) { const result = await db.execute({ sql, args }); return { changes: Number(result.rowsAffected || 0), lastInsertRowid: Number(result.lastInsertRowid || 0) }; }
});
const migrations = [
  'CREATE TABLE IF NOT EXISTS admins (id INTEGER PRIMARY KEY AUTOINCREMENT, email TEXT NOT NULL UNIQUE, password_hash TEXT NOT NULL, created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP)',
  'CREATE TABLE IF NOT EXISTS content (collection TEXT NOT NULL, id TEXT NOT NULL, payload TEXT NOT NULL, position INTEGER NOT NULL DEFAULT 0, updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP, PRIMARY KEY(collection, id))',
  'CREATE TABLE IF NOT EXISTS quiz_scores (id INTEGER PRIMARY KEY AUTOINCREMENT, student_name TEXT NOT NULL, class_name TEXT NOT NULL DEFAULT \'\', score INTEGER NOT NULL, total INTEGER NOT NULL, answers_json TEXT NOT NULL, created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP)',
  'CREATE TABLE IF NOT EXISTS sessions (sid TEXT PRIMARY KEY, expired INTEGER NOT NULL, sess TEXT NOT NULL)',
  'CREATE TABLE IF NOT EXISTS login_attempts (ip_hash TEXT PRIMARY KEY, window_start INTEGER NOT NULL, attempts INTEGER NOT NULL)',
  'CREATE INDEX IF NOT EXISTS idx_sessions_expired ON sessions(expired)',
  'CREATE INDEX IF NOT EXISTS idx_scores_created ON quiz_scores(created_at DESC)'
];
await db.batch(migrations, 'write');
const configuredAdmin = await q('SELECT id FROM admins WHERE email = ?').get(adminEmail);
if (!configuredAdmin) {
  const anyAdmin = await q('SELECT id FROM admins LIMIT 1').get();
  if (anyAdmin) throw new Error('ADMIN_EMAIL berbeda dari akun admin yang sudah ada di database Turso.');
  await q('INSERT OR IGNORE INTO admins(email, password_hash) VALUES (?, ?)').run(adminEmail, bcrypt.hashSync(adminPassword, 12));
}

app.disable('x-powered-by');
app.set('trust proxy', isProduction ? 1 : false);
app.use(helmet({
  contentSecurityPolicy: {
    directives: {
      defaultSrc: ["'self'"],
      scriptSrc: ["'self'", "'unsafe-inline'", 'https://cdn.tailwindcss.com'],
      styleSrc: ["'self'", "'unsafe-inline'", 'https://fonts.googleapis.com'],
      fontSrc: ["'self'", 'https://fonts.gstatic.com', 'data:'],
      imgSrc: ["'self'", 'data:', 'blob:', 'https:'],
      mediaSrc: ["'self'", 'data:', 'blob:', 'https:'],
      frameSrc: ['https://www.youtube-nocookie.com', 'https://www.youtube.com', 'https://drive.google.com'],
      connectSrc: ["'self'", 'https://vercel.com', 'https://*.vercel-storage.com'],
      objectSrc: ["'none'"],
      baseUri: ["'self'"],
      formAction: ["'self'"]
    }
  },
  crossOriginEmbedderPolicy: false
}));
app.use(express.json({ limit: '4.5mb' }));
app.use(express.urlencoded({ extended: false, limit: '32kb' }));
app.use(session({
  name: 'riceharm.sid',
  secret: sessionSecret,
  store: new (class extends session.Store {
    get(sid, callback) {
      q('SELECT sess, expired FROM sessions WHERE sid=?').get(sid).then((row) => {
        if (!row || Number(row.expired) < Date.now()) { if (row) this.destroy(sid, () => {}); return callback(null, null); }
        callback(null, JSON.parse(row.sess));
      }).catch(callback);
    }
    set(sid, sess, callback = () => {}) {
      const expires = sess.cookie?.expires ? new Date(sess.cookie.expires).getTime() : Date.now() + (sess.cookie?.maxAge || 8 * 60 * 60 * 1000);
      q('INSERT INTO sessions(sid, expired, sess) VALUES(?, ?, ?) ON CONFLICT(sid) DO UPDATE SET expired=excluded.expired, sess=excluded.sess').run(sid, expires, JSON.stringify(sess)).then(() => callback(null)).catch(callback);
    }
    destroy(sid, callback = () => {}) { q('DELETE FROM sessions WHERE sid=?').run(sid).then(() => callback(null)).catch(callback); }
    touch(sid, sess, callback = () => {}) { this.set(sid, sess, callback); }
  })(),
  resave: false,
  saveUninitialized: false,
  rolling: true,
  cookie: { httpOnly: true, sameSite: 'lax', secure: isProduction, maxAge: 8 * 60 * 60 * 1000 }
}));

const collections = new Set(['materials', 'redFlags', 'questions']);
// Dua video edukasi dengan id tetap. File video diunggah langsung ke Vercel Blob dari panel admin;
// di database hanya disimpan URL-nya. Jika belum ada, situs memakai /videos/rice.mp4 dan /videos/harm.mp4.
const videoSlots = new Set(['rice', 'harm']);
const singletons = new Set(['profile', 'video']);
const readCollection = async (name) => (await q('SELECT id, payload, position FROM content WHERE collection = ? ORDER BY position, id').all(name)).map((row) => ({ id: row.id, ...JSON.parse(row.payload) }));
const readOne = async (name) => {
  const row = await q('SELECT id, payload FROM content WHERE collection = ? ORDER BY position LIMIT 1').get(name);
  return row ? { id: row.id, ...JSON.parse(row.payload) } : null;
};
const writeContent = (collection, id, payload, position = 0) => q(`
  INSERT INTO content(collection, id, payload, position, updated_at) VALUES (?, ?, ?, ?, CURRENT_TIMESTAMP)
  ON CONFLICT(collection, id) DO UPDATE SET payload=excluded.payload, position=excluded.position, updated_at=CURRENT_TIMESTAMP
`).run(collection, id, JSON.stringify(payload), position);

const seed = require('./seed.json');
if (!(await q('SELECT id FROM content LIMIT 1').get())) {
  const seedRows = [];
  for (const kind of ['profile', 'materials', 'redFlags', 'questions', 'video']) {
    const value = seed[kind];
    if (Array.isArray(value)) value.forEach((item, index) => seedRows.push({ sql: 'INSERT OR IGNORE INTO content(collection, id, payload, position) VALUES (?, ?, ?, ?)', args: [kind, item.id, JSON.stringify(Object.fromEntries(Object.entries(item).filter(([key]) => key !== 'id'))), index] }));
    else if (value) seedRows.push({ sql: 'INSERT OR IGNORE INTO content(collection, id, payload, position) VALUES (?, ?, ?, ?)', args: [kind, kind, JSON.stringify(value), 0] });
  }
  if (seedRows.length) await db.batch(seedRows, 'write');
}

function cleanString(value, max = 4000) {
  if (typeof value !== 'string') return '';
  return value.trim().slice(0, max);
}
function makeId(value) {
  const slug = cleanString(value, 80).toLowerCase().normalize('NFKD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 64);
  return slug || crypto.randomUUID();
}
async function publicContent() {
  const [profile, materials, redFlags, questions, video, videos] = await Promise.all([
    readOne('profile'), readCollection('materials'), readCollection('redFlags'), readCollection('questions'), readOne('video'), readCollection('videos')
  ]);
  return {
    videos,
    profile: profile || {},
    materials,
    redFlags,
    questions: questions.map(({ correctIndex, ...question }) => question),
    video: video || {}
  };
}
function csrfToken(req) {
  if (!req.session.csrfToken) req.session.csrfToken = crypto.randomBytes(32).toString('hex');
  return req.session.csrfToken;
}
function requireCsrf(req, res, next) {
  const supplied = req.get('x-csrf-token') || '';
  const expected = req.session.csrfToken || '';
  const goodLength = supplied.length === expected.length && expected.length > 0;
  if (!goodLength || !crypto.timingSafeEqual(Buffer.from(supplied), Buffer.from(expected))) {
    return res.status(403).json({ error: 'Token keamanan tidak valid. Muat ulang halaman dan coba lagi.' });
  }
  next();
}
function requireAdmin(req, res, next) {
  if (!req.session.adminId) return res.status(401).json({ error: 'Silakan login sebagai admin.' });
  next();
}
function validateItem(collection, body) {
  const item = body && typeof body === 'object' && !Array.isArray(body) ? body : {};
  if (collection === 'materials') {
    const type = item.type === 'harm' ? 'harm' : 'rice';
    const fields = ['letter', 'title', 'badge', 'arti', 'cara', 'perhatian'];
    const clean = Object.fromEntries(fields.map((key) => [key, cleanString(item[key], 2000)]));
    if (!clean.title || !clean.arti || !clean.cara) throw new Error('Judul, arti, dan cara wajib diisi.');
    if (!clean.letter) clean.letter = clean.title.slice(0, 1).toUpperCase();
    return { type, ...clean };
  }
  if (collection === 'redFlags') {
    const text = cleanString(item.text, 1000);
    if (!text) throw new Error('Teks tanda bahaya wajib diisi.');
    return { text };
  }
  if (collection === 'questions') {
    const question = cleanString(item.question, 2000);
    const explanation = cleanString(item.explanation, 2000);
    const options = Array.isArray(item.options) ? item.options.slice(0, 8).map((v) => cleanString(v, 800)) : [];
    const correctIndex = Number(item.correctIndex);
    if (!question || options.length < 2 || options.some((v) => !v) || !Number.isInteger(correctIndex) || correctIndex < 0 || correctIndex >= options.length) {
      throw new Error('Soal memerlukan pertanyaan, minimal 2 opsi, dan indeks jawaban benar yang valid.');
    }
    return { question, options, correctIndex, explanation };
  }
  throw new Error('Jenis konten tidak didukung.');
}
function validateVideoSlot(body) {
  const data = body && typeof body === 'object' && !Array.isArray(body) ? body : {};
  const title = cleanString(data.title, 300);
  const description = cleanString(data.description, 3000);
  const url = cleanString(data.url, 1000);
  if (url) {
    let parsed;
    try { parsed = new URL(url); } catch { throw new Error('Alamat video tidak valid.'); }
    if (parsed.protocol !== 'https:' || !/\.public\.blob\.vercel-storage\.com$/i.test(parsed.hostname)) {
      throw new Error('Video harus diunggah melalui tombol "Pilih video" di panel admin.');
    }
  }
  return { title, description, url };
}
function validateSingleton(kind, body) {
  const data = body && typeof body === 'object' && !Array.isArray(body) ? body : {};
  if (kind === 'profile') {
    const fields = { name: 120, studentId: 80, email: 180, researchTitle: 500, program: 200, institution: 200, advisor: 180, audience: 180 };
    const clean = Object.fromEntries(Object.entries(fields).map(([key, limit]) => [key, cleanString(data[key], limit)]));
    if (clean.email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(clean.email)) throw new Error('Format email tidak valid.');
    const photoUrl = cleanString(data.photoUrl, 350000);
    if (photoUrl && !/^data:image\/(png|jpeg|jpg|webp|gif);base64,/i.test(photoUrl) && !/^https:\/\//i.test(photoUrl)) {
      throw new Error('Format foto profil tidak valid.');
    }
    clean.photoUrl = photoUrl;
    return clean;
  }
  const sectionTitle = cleanString(data.sectionTitle, 300);
  const title = cleanString(data.title, 300);
  const previewSummary = cleanString(data.previewSummary, 600);
  const description = cleanString(data.description, 3000);
  const duration = cleanString(data.duration, 20) || '00:22';
  const url = cleanString(data.url, 4500000);
  const allowedTypes = new Set(['youtube', 'mp4', 'upload', 'gdrive']);
  const type = allowedTypes.has(data.type) ? data.type : '';
  const keypoints = Array.isArray(data.keypoints) ? data.keypoints.slice(0, 20).map((v) => cleanString(v, 500)).filter(Boolean) : [];
  const chapters = Array.isArray(data.chapters) ? data.chapters.slice(0, 4).map((chapter) => ({
    time: cleanString(chapter.time, 8), title: cleanString(chapter.title, 200), caption: cleanString(chapter.caption, 500)
  })).filter((chapter) => chapter.time || chapter.title || chapter.caption) : [];

  if (!title || !description || !url || !type) throw new Error('Judul video, deskripsi, sumber video, dan file/URL video wajib diisi.');

  if (type === 'upload' || url.startsWith('data:video/')) {
    if (!/^data:video\/(mp4|webm|ogg|quicktime);base64,/i.test(url)) {
      throw new Error('Format file video harus MP4 atau WebM.');
    }
  } else {
    let parsedUrl;
    try { parsedUrl = new URL(url); } catch { throw new Error('URL video tidak valid.'); }
    if (parsedUrl.protocol !== 'https:') throw new Error('URL video harus menggunakan HTTPS.');
    if (type === 'youtube' && !['youtube.com', 'www.youtube.com', 'm.youtube.com', 'youtu.be', 'www.youtu.be', 'www.youtube-nocookie.com'].includes(parsedUrl.hostname.toLowerCase())) {
      throw new Error('URL harus berasal dari YouTube.');
    }
    if (type === 'gdrive' && parsedUrl.hostname.toLowerCase() !== 'drive.google.com') {
      throw new Error('URL harus berasal dari drive.google.com.');
    }
  }

  if (chapters.some((chapter) => !/^\d{1,2}:[0-5]\d$/.test(chapter.time) || !chapter.title)) {
    throw new Error('Jika chapter diisi, gunakan format waktu MM:SS yang valid beserta judul chapter.');
  }

  return { sectionTitle, title, previewSummary, description, duration, url, type, keypoints, chapters };
}

async function loginRateLimit(req, res, next) {
  try {
    const now = Date.now();
    const ipHash = crypto.createHmac('sha256', sessionSecret).update(req.ip || 'unknown').digest('hex');
    await q(`INSERT INTO login_attempts(ip_hash, window_start, attempts) VALUES (?, ?, 1)
      ON CONFLICT(ip_hash) DO UPDATE SET
      attempts=CASE WHEN login_attempts.window_start <= ? THEN 1 ELSE login_attempts.attempts + 1 END,
      window_start=CASE WHEN login_attempts.window_start <= ? THEN excluded.window_start ELSE login_attempts.window_start END`).run(ipHash, now, now - 900000, now - 900000);
    const row = await q('SELECT attempts FROM login_attempts WHERE ip_hash=?').get(ipHash);
    if (Number(row.attempts) > 8) return res.status(429).json({ error: 'Terlalu banyak percobaan login. Coba lagi 15 menit lagi.' });
    next();
  } catch (error) { next(error); }
}
app.get('/api/csrf', (req, res) => res.json({ csrfToken: csrfToken(req) }));
app.get('/api/session', (req, res) => res.json({ authenticated: Boolean(req.session.adminId), email: req.session.adminEmail || null }));
app.get('/api/public/content', async (req, res) => res.json(await publicContent()));

app.post('/api/admin/login', loginRateLimit, requireCsrf, async (req, res, next) => {
  try {
    const email = cleanString(req.body.email, 180).toLowerCase();
    const password = typeof req.body.password === 'string' ? req.body.password : '';
    const admin = await q('SELECT id, email, password_hash FROM admins WHERE email = ?').get(email);
    if (!admin || !(await bcrypt.compare(password, admin.password_hash))) return res.status(401).json({ error: 'Email atau kata sandi salah.' });
    req.session.regenerate((err) => {
      if (err) return next(err);
      req.session.adminId = admin.id;
      req.session.adminEmail = admin.email;
      req.session.csrfToken = crypto.randomBytes(32).toString('hex');
      req.session.save((saveErr) => saveErr ? next(saveErr) : res.json({ ok: true, email: admin.email }));
    });
  } catch (error) { next(error); }
});
app.post('/api/admin/logout', requireAdmin, requireCsrf, (req, res, next) => req.session.destroy((err) => err ? next(err) : res.clearCookie('riceharm.sid', { httpOnly: true, sameSite: 'lax', secure: isProduction }).json({ ok: true })));

app.get('/api/admin/content', requireAdmin, async (req, res) => res.json({ ...await publicContent(), scores: await q('SELECT id, student_name AS studentName, class_name AS className, score, total, created_at AS createdAt FROM quiz_scores ORDER BY id DESC LIMIT 500').all() }));
// Token upload video langsung dari browser ke Vercel Blob (menghindari batas 4,5 MB body Function).
app.post('/api/admin/blob-upload', requireAdmin, requireCsrf, async (req, res) => {
  if (!process.env.BLOB_READ_WRITE_TOKEN) return res.status(503).json({ error: 'Penyimpanan video (Vercel Blob) belum diaktifkan di Vercel.' });
  try {
    const result = await handleUpload({
      body: req.body,
      request: req,
      onBeforeGenerateToken: async (pathname) => {
        if (!/^videos\/(rice|harm)-[\w.-]+\.(mp4|webm|mov)$/i.test(pathname)) throw new Error('Nama file video tidak valid.');
        return {
          allowedContentTypes: ['video/mp4', 'video/webm', 'video/quicktime'],
          maximumSizeInBytes: 200 * 1024 * 1024,
          addRandomSuffix: true
        };
      }
    });
    res.json(result);
  } catch (error) { res.status(400).json({ error: error.message }); }
});
app.put('/api/admin/videos/:slot', requireAdmin, requireCsrf, async (req, res) => {
  const { slot } = req.params;
  if (!videoSlots.has(slot)) return res.status(404).json({ error: 'Video tidak ditemukan.' });
  try {
    const data = validateVideoSlot(req.body);
    await writeContent('videos', slot, data, slot === 'rice' ? 0 : 1);
    res.json({ id: slot, ...data });
  } catch (error) { res.status(400).json({ error: error.message }); }
});
app.delete('/api/admin/videos/:slot', requireAdmin, requireCsrf, async (req, res) => {
  if (!videoSlots.has(req.params.slot)) return res.status(404).json({ error: 'Video tidak ditemukan.' });
  await q('DELETE FROM content WHERE collection=? AND id=?').run('videos', req.params.slot);
  res.json({ ok: true });
});
app.post('/api/admin/:collection', requireAdmin, requireCsrf, async (req, res) => {
  const { collection } = req.params;
  if (!collections.has(collection)) return res.status(404).json({ error: 'Koleksi tidak ditemukan.' });
  try {
    const data = validateItem(collection, req.body);
    const id = makeId(req.body.id || req.body.title || req.body.question || req.body.text);
    const maxPosition = (await q('SELECT COALESCE(MAX(position), -1) AS max FROM content WHERE collection=?').get(collection)).max;
    await writeContent(collection, id, data, maxPosition + 1);
    res.status(201).json({ id, ...data });
  } catch (error) { res.status(400).json({ error: error.message }); }
});
app.put('/api/admin/:collection/:id', requireAdmin, requireCsrf, async (req, res) => {
  const { collection, id } = req.params;
  if (!collections.has(collection)) return res.status(404).json({ error: 'Koleksi tidak ditemukan.' });
  try {
    const current = await q('SELECT position FROM content WHERE collection=? AND id=?').get(collection, id);
    if (!current) return res.status(404).json({ error: 'Konten tidak ditemukan.' });
    const data = validateItem(collection, req.body);
    await writeContent(collection, id, data, current.position);
    res.json({ id, ...data });
  } catch (error) { res.status(400).json({ error: error.message }); }
});
app.delete('/api/admin/:collection/:id', requireAdmin, requireCsrf, async (req, res) => {
  if (!collections.has(req.params.collection)) return res.status(404).json({ error: 'Koleksi tidak ditemukan.' });
  const result = await q('DELETE FROM content WHERE collection=? AND id=?').run(req.params.collection, req.params.id);
  if (!result.changes) return res.status(404).json({ error: 'Konten tidak ditemukan.' });
  res.json({ ok: true });
});
app.put('/api/admin/:kind', requireAdmin, requireCsrf, async (req, res) => {
  const { kind } = req.params;
  if (!singletons.has(kind)) return res.status(404).json({ error: 'Konten tidak ditemukan.' });
  try {
    const data = validateSingleton(kind, req.body);
    const existing = await readOne(kind);
    const id = existing?.id || kind;
    await writeContent(kind, id, data, 0);
    res.json({ id, ...data });
  } catch (error) { res.status(400).json({ error: error.message }); }
});

app.post('/api/quiz/submit', requireCsrf, async (req, res) => {
  const studentName = cleanString(req.body.studentName, 120);
  const className = cleanString(req.body.className, 120);
  const answers = req.body.answers;
  const questions = await readCollection('questions');
  if (!studentName || !Array.isArray(answers) || answers.length !== questions.length) return res.status(400).json({ error: 'Nama siswa dan seluruh jawaban wajib diisi.' });
  let score = 0;
  const submitted = [];
  for (const question of questions) {
    const answer = answers.find((entry) => entry && entry.id === question.id);
    const selectedIndex = Number(answer?.selectedIndex);
    if (!Number.isInteger(selectedIndex) || selectedIndex < 0 || selectedIndex >= question.options.length) return res.status(400).json({ error: 'Jawaban tidak valid.' });
    const correct = selectedIndex === question.correctIndex;
    if (correct) score += 1;
    submitted.push({ id: question.id, selectedIndex, correct });
  }
  const result = await q('INSERT INTO quiz_scores(student_name, class_name, score, total, answers_json) VALUES (?, ?, ?, ?, ?)').run(studentName, className, score, questions.length, JSON.stringify(submitted));
  res.status(201).json({ id: result.lastInsertRowid, score, total: questions.length, feedback: 'Hasil kuis tersimpan. Terima kasih sudah belajar.' });
});

app.get('/api/admin/scores.csv', requireAdmin, async (req, res) => {
  const rows = await q('SELECT id, student_name, class_name, score, total, created_at FROM quiz_scores ORDER BY id DESC').all();
  const cell = (value) => {
    let text = String(value ?? '').replace(/[\r\n]+/g, ' ');
    if (/^[=+\-@\t]/.test(text)) text = `'${text}`;
    return `"${text.replace(/"/g, '""')}"`;
  };
  const csv = ['ID,Nama Siswa,Kelas,Skor,Total,Waktu', ...rows.map((r) => [r.id, r.student_name, r.class_name, r.score, r.total, r.created_at].map(cell).join(','))].join('\r\n');
  res.setHeader('Content-Type', 'text/csv; charset=utf-8');
  res.setHeader('Content-Disposition', 'attachment; filename="riwayat-skor-rice-harm.csv"');
  res.send(`\uFEFF${csv}`);
});

const publicDir = path.join(__dirname, 'public');
app.use('/assets', express.static(path.join(publicDir, 'assets'), { maxAge: isProduction ? '1d' : 0 }));
app.get('/admin/login', (req, res) => res.sendFile(path.join(publicDir, 'admin-login.html')));
app.get('/admin', (req, res) => res.sendFile(path.join(publicDir, 'admin.html')));
app.get(['/','/materi','/video-edukatif'], (req, res) => res.sendFile(path.join(publicDir, 'index.html')));
app.use((req, res) => req.path.startsWith('/api/')
  ? res.status(404).json({ error: 'API route tidak ditemukan.' })
  : res.status(404).type('html').send('<!doctype html><html lang="id"><meta charset="utf-8"><title>Halaman tidak ditemukan</title><body><h1>Halaman tidak ditemukan</h1><p><a href="/">Kembali ke beranda</a></p></body></html>'));
app.use((err, req, res, next) => {
  console.error(err);
  if (res.headersSent) return next(err);
  res.status(500).json({ error: 'Terjadi kesalahan server.' });
});

app.listen(PORT, () => console.log(`RICE·HARM Care berjalan di http://localhost:${PORT}`));
}

main().catch((error) => { console.error(error); process.exitCode = 1; });
