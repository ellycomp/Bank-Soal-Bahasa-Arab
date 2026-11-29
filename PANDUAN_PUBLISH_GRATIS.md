# Panduan Publish Gratis — Bank Soal Bahasa Arab

Aplikasi ini **100% statis (frontend)** sehingga **tidak memerlukan server berbayar** dan dapat dipublikasikan secara **gratis selamanya** untuk kebutuhan sekolah/pendidikan. Database menggunakan **Google Sheets** dan penyimpanan naskah menggunakan **Google Drive** milik sekolah/guru.

---

## Pilihan 1 (Paling Mudah & Tanpa Pengaturan Domain Tambahan): Firebase Hosting (Paket Spark — Gratis)

Keunggulan: domain `*.web.app` otomatis diizinkan untuk login **Google Drive & Google Sheets**.

1. Unduh / ekspor kode proyek ini ke komputer Anda.
2. Jalankan perintah berikut di folder proyek:
   ```bash
   npm install
   npm run build
   npx firebase-tools login
   npx firebase-tools deploy --only hosting --project gen-lang-client-0741261683
   ```
3. Website langsung aktif di `https://gen-lang-client-0741261683.web.app` (Gratis).

---

## Pilihan 2 (Paling Cepat via GitHub): Vercel / Netlify / Cloudflare Pages (Gratis)

Semua file konfigurasi (`vercel.json`, `netlify.toml`, `public/_redirects`) sudah disiapkan otomatis.

1. Unggah proyek ini ke repositori **GitHub** gratis.
2. Pilih salah satu layanan hosting gratis berikut lalu klik **Import Git Repository**:
   - **Vercel** (`https://vercel.com`) — Build Command: `npm run build`, Output: `dist`
   - **Netlify** (`https://app.netlify.com`) — Build Command: `npm run build`, Publish: `dist`
   - **Cloudflare Pages** (`https://pages.cloudflare.com`) — Build Command: `npm run build`, Output: `dist` (bandwidth tanpa batas)
3. **Langkah penting agar Login Google Drive & Sheets aktif di domain baru:**
   - Buka **Firebase Console** (`https://console.firebase.google.com`) → pilih proyek `gen-lang-client-0741261683`.
   - Masuk ke **Authentication → Settings → Authorized domains**.
   - Klik **Add domain** lalu masukkan domain gratis Anda (misalnya `bank-soal-qudwah.vercel.app` atau `bank-soal-qudwah.netlify.app`).

---

## Pilihan 3: GitHub Pages (Gratis Tanpa Akun Tambahan)

File workflow `.github/workflows/deploy-pages.yml` sudah tersedia.

1. Push proyek ke branch `main` di GitHub.
2. Buka tab **Settings → Pages** di repositori GitHub Anda, lalu pilih **Source: GitHub Actions**.
3. Setelah selesai, tambahkan domain `<username>.github.io` ke **Firebase Console → Authentication → Settings → Authorized domains**.
