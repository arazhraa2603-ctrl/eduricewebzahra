# EduRICE — Vercel + Turso

Aplikasi ini menggunakan **Express di Vercel Functions** dan **SQLite persisten di Turso Cloud** melalui libSQL. Jangan mengganti Turso dengan file SQLite lokal pada deployment Vercel: filesystem Function bersifat sementara. Berkas publik di `public/` disajikan sebagai static assets Vercel.

## Deploy dari GitHub ke Vercel

### 1. Unggah source ke GitHub

1. Buat repository baru di GitHub.
2. Ekstrak ZIP proyek ini, lalu unggah **isi folder proyek** ke root repository: `server.js`, `package.json`, `package-lock.json`, `vercel.json`, `seed.json`, `.env.example`, dan folder `public/`.
3. Pastikan `.env` tidak pernah diunggah. File itu masuk `.gitignore`.

### 2. Hubungkan database Turso

Di Vercel, buka **Storage/Marketplace**, tambahkan integrasi **Turso**, lalu hubungkan database SQLite ke project yang akan dipakai. Integrasi Vercel menyediakan `TURSO_DATABASE_URL` dan `TURSO_AUTH_TOKEN` untuk aplikasi. Kode membuat tabel dan memuat data contoh otomatis pada akses pertama.

### 2b. Aktifkan penyimpanan video (Vercel Blob)

Video RICE dan HARM diunggah dari panel admin (menu **Video Edukasi**) langsung ke Vercel Blob, sehingga tidak dibatasi ukuran request Function. Di Vercel buka **Storage → Create → Blob**, lalu hubungkan ke project. Integrasi ini menyediakan `BLOB_READ_WRITE_TOKEN` secara otomatis; tanpa variabel itu tombol unggah menampilkan pesan bahwa penyimpanan belum aktif. Jika belum ada video yang diunggah, situs memakai `/videos/rice.mp4` dan `/videos/harm.mp4` dari folder `public/videos/`.

File `public/assets/blob-client.js` adalah hasil bundel `@vercel/blob/client` (tanpa build step di Vercel). Bangun ulang bila versi paket berubah:

```bash
npx esbuild entry.js --bundle --minify --format=iife --platform=browser --target=es2020 --outfile=public/assets/blob-client.js
```

dengan `entry.js` berisi `import { upload } from '@vercel/blob/client'; window.EduriceBlob = { upload };`.

### 3. Impor repository di Vercel

1. Pilih **Add New → Project → Import Git Repository** dan pilih repository tadi.
2. Biarkan **Root Directory** pada root repository.
3. Framework Express terdeteksi dari `server.js`; biarkan Build Command dan Output Directory pada nilai default/kosong.
4. Di **Environment Variables**, isi untuk Production:
   - `SESSION_SECRET`: string acak minimal 32 karakter.
   - `ADMIN_EMAIL`: email admin pertama.
   - `ADMIN_PASSWORD`: kata sandi unik minimal 12 karakter.
5. Pastikan `TURSO_DATABASE_URL` dan `TURSO_AUTH_TOKEN` tersedia dari integrasi Turso untuk environment yang dipakai.
6. Tekan **Deploy**. Setelah deploy selesai, login lewat `/admin/login`.

Buat secret aman dengan PowerShell:

```powershell
node -e "console.log(require('crypto').randomBytes(48).toString('hex'))"
```

Set `SESSION_SECRET` langsung di pengaturan Vercel; jangan commit nilainya ke GitHub. Password hanya digunakan saat akun admin pertama dibuat. Database Turso menyimpan hash password dan sesi. Jangan mengganti `ADMIN_EMAIL` sesudah akun pertama dibuat. Untuk mengganti password admin yang sudah ada, lakukan perubahan hash melalui prosedur administrasi database yang aman.

## Setelah deploy

- Halaman utama: `/`
- Materi: `/materi`
- Video: `/video-edukatif`
- Panel admin: `/admin`
- Login admin: `/admin/login`
- Periksa bahwa semua route di atas bekerja saat dimuat langsung atau di-refresh.
- Di panel admin, lengkapi placeholder profil peneliti dan ganti URL video contoh/kosong sebelum membagikan situs.
- Push commit ke branch yang terhubung untuk membuat deployment baru otomatis.

## Pengembangan lokal

Salin `.env.example` menjadi `.env`, isi semua variabel termasuk kredensial database Turso, lalu jalankan:

```powershell
npm install
npm start
```

Buka `http://localhost:3000`. Untuk menguji konfigurasi Vercel secara lokal, hubungkan repository dengan Vercel CLI dan jalankan `vercel dev` setelah environment variables tersedia.

## Isi dan keamanan

- CRUD profil peneliti, materi RICE/HARM, tanda bahaya, video utama, serta bank soal.
- Dua video (RICE dan HARM) diunggah dari panel admin ke Vercel Blob; URL-nya disimpan di Turso.
- Kuis memeriksa jawaban di server, menyimpan nama/kelas/skor, dan menyediakan CSV untuk admin.
- Login memakai bcrypt, sesi HTTP-only yang tersimpan di Turso, token CSRF, pembatasan login per alamat IP yang tersimpan di Turso, dan header keamanan.
- `vercel.json` mengarahkan refresh `/materi`, `/video-edukatif`, `/admin`, dan `/admin/login` ke halaman statis yang benar.

## Rute API

- Publik: `GET /api/public/content`, `GET /api/csrf`, `POST /api/quiz/submit`.
- Admin: `POST /api/admin/login`, `POST /api/admin/logout`, `GET /api/admin/content`.
- CRUD koleksi: `/api/admin/materials`, `/api/admin/redFlags`, `/api/admin/questions`.
- Profil: `PUT /api/admin/profile`. Video: `POST /api/admin/blob-upload` (token upload), `PUT|DELETE /api/admin/videos/:slot` (`rice` atau `harm`).
- Ekspor skor: `GET /api/admin/scores.csv`.

Semua endpoint admin selain login memerlukan sesi. Request yang mengubah data memerlukan `X-CSRF-Token` dari `GET /api/csrf`.
