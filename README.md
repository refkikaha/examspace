# SI-CBT — Sistem Pengajuan Ujian CBT

MVP: form pengajuan + validasi tabel soal (posisi-kolom-based, sesuai template SIEXAM) +
arsip ke SQLite + penyimpanan file: lokal di `uploads_local/` (gambar, HTML, nilai, analisis) dan
file Word asli di Google Drive lewat webhook Apps Script.

Catatan: Nextcloud sudah TIDAK dipakai lagi (dihapus dari kode). Penyimpanan cukup lokal + Google Drive.

## Yang sudah jalan
- Homepage dengan hero, stats live dari DB, feature cards, FAQ
- Form pengajuan (dosen, mata kuliah, program studi [Keperawatan/Fisioterapi/Adminkes], jenis ujian
  [Sumatif 1/Sumatif 2/UTS/UAS], tanggal, jam, durasi ujian [menit, 1-600], jumlah mahasiswa [1-2000])
  di `/ajukan-ujian`. Durasi & jumlah mahasiswa juga bisa diedit admin di halaman detail (buat benerin
  pengajuan lama yang diajukan sebelum field ini ada, sama kayak Program Studi/Jenis Ujian)
- Upload file soal (.docx sesuai template) + validasi live (AJAX) begitu file dipilih, sebelum submit
  (konversi docx→HTML pakai `mammoth`, lalu divalidasi pakai logic yang sama persis dengan yang
  dulu dipakai untuk validasi hasil paste — jadi lebih robust karena gak bergantung ke perilaku
  clipboard browser yang beda-beda, dan dosen gak perlu ribet copy-paste tabel secara manual)
- Validasi server-side ulang saat submit (tidak percaya validasi client saja)
- Ekstraksi gambar inline (base64) dari sel soal jadi file terpisah
- HTML soal + gambar disimpan lokal di `uploads_local/<kode>/` (dipakai buat preview di panel admin)
- **Google Drive (opsional)**: file `.docx` ASLI yang diupload dosen
  otomatis dikirim ke folder Google Drive lewat webhook Google Apps Script (pola sama kayak SI Zoom
  yang rekap ke Google Sheets). Nama file di Drive formatnya `<Jenis Ujian> - <Mata Kuliah> - <Tanggal Ujian>.docx`
  (karakter yang gak aman buat nama file otomatis diganti strip). Link file yang tersimpan muncul
  sebagai tombol "File Asli di Google Drive" di halaman detail admin. Setup:
  1. Buka `gdrive-webhook.gs` (dikirim terpisah), ikuti instruksi di komentar paling atas file itu
     untuk deploy sebagai Web App di https://script.google.com
  2. Isi `.env`: `GDRIVE_WEBHOOK_URL` (URL hasil deploy, diakhiri `/exec`) dan `GDRIVE_WEBHOOK_SECRET`
     (harus sama persis dengan `SECRET` yang diisi di kode Apps Script)
  3. Di halaman **Pengaturan** (admin), isi **Folder ID Google Drive** tujuan (ambil dari URL folder
     Drive-nya) — field ini boleh diganti kapan saja tanpa restart app
  4. Kalau `GDRIVE_WEBHOOK_URL`/`SECRET` kosong di `.env`, fitur ini otomatis nonaktif (dilewati diam-diam,
     tidak bikin submit gagal)
- **Admin panel** (`/admin`) dengan login session-based (bcrypt + tabel `users` di SQLite):
  - Dua role: `admin` (akses penuh — ubah status, upload nilai, kelola user) dan `viewer` (cuma bisa lihat pengajuan + download soal/nilai)
  - Dashboard: list semua pengajuan + summary cards (total, per status)
  - Detail per pengajuan: preview soal dibagi dua — Bagian 1 deskripsi di atas tabel (kop, prodi, mata kuliah, catatan) dan Bagian 2 tabel yang HANYA berisi soal terisi (misal 25 dari 100 slot template) — tombol "Copy Tabel Soal" (copy rich-HTML ke clipboard buat paste ke SIEXAM — disalin dari div tersembunyi
    `#soal-copy-source` yang gambarnya base64 utuh, BUKAN dari preview yang keliatan di layar yang gambarnya
    cuma link ke server; kalau nyalin dari preview, gambar hilang pas di-paste ke SIEXAM karena SIEXAM gak
    nge-fetch link eksternal — lihat `routes/admin.js` var `tabelHtmlForCopy`), update status + Program Studi + Jenis Ujian (khusus admin — dua field terakhir ini sengaja bisa diedit di sini juga, buat benerin pengajuan lama yang diajukan sebelum kedua field itu ada di form, atau salah pilih waktu submit; kalau kosong, muncul hint "(kosong — pengajuan lama sebelum field ini ada)" di sebelah dropdown-nya). Tombol Download Soal / File Asli di Drive / Buka Link Nilai / Buka Link Analisis sudah dihapus dari halaman detail (pintasannya pindah ke menu Galeri)
  - Tombol **Hapus** di daftar pengajuan (dashboard & riwayat, khusus admin): menghapus baris database (termasuk HTML preview), folder file lokal (gambar, soal.html, file nilai/analisis yang diupload), dan memindahkan file Word asli di Google Drive ke Trash lewat webhook (aksi `delete`; file di Trash masih bisa dipulihkan 30 hari). Kalau penghapusan di Drive gagal, data tetap dihapus dan muncul peringatan berisi link file Drive untuk dihapus manual.
  - Kartu Hasil Nilai & Hasil Analisis Soal di detail punya link kecil "Buka" ke folder arsip Drive yang sama dengan menu Galeri. Tidak ada input per ujian — semuanya lewat link folder di Pengaturan
  - Halaman Profil (`/admin/profile`): ganti username/password akun sendiri (role apapun)
  - Halaman Kelola User (`/admin/users`, khusus admin): tambah/edit/hapus user, pilih role. Edit bisa ganti
    username dan/atau reset password user lain (password opsional — kosongkan kalau cuma mau ganti username),
    berguna kalau ada user yang lupa password
  - Halaman Riwayat Ujian (`/admin/riwayat`): daftar pengajuan berstatus "selesai"
  - Halaman Laporan (`/admin/laporan`, admin & viewer): rekap pengajuan dengan filter kombinasi
    (tahun, program studi, jenis ujian, status), ringkasan per status, matrix Program Studi × Jenis
    Ujian, daftar detail, dan tombol **Export ke Excel** (`.xlsx`, sheet Ringkasan + Detail, pakai
    `exceljs`). Admin punya tombol Hapus langsung dari daftar ini (balik ke Laporan dengan filter
    yang sama); viewer cuma bisa lihat & export, tidak ada tombol Hapus
  - Halaman Galeri (`/admin/galeri`, admin & viewer): pintasan ke 3 folder arsip Google Drive — Arsip Soal (dari Folder ID upload), Arsip Nilai, Arsip Analisis Soal
  - Halaman Pengaturan (`/admin/settings`, khusus admin): link download template soal (tampil di beranda), Folder ID Drive untuk upload soal, link folder Arsip Nilai & Arsip Analisis Soal untuk Galeri (semua field link hanya menerima http:// atau https://)
  - Toggle **Kunci Arsip & Preview Soal** di Pengaturan (default TERKUNCI): kalau aktif, role `viewer` tidak bisa membuka kartu Arsip Soal di Galeri, tidak bisa melihat Bagian 2 — Tabel Soal di detail (server tidak mengirim HTML-nya sama sekali, bukan cuma disembunyikan CSS), dan endpoint `download-soal` ditolak (403). Role `admin` selalu bisa melihat semuanya terlepas dari status kunci
  - Navigasi pakai sidebar (bukan navbar atas), collapse jadi baris horizontal di layar sempit
  - Akun admin pertama otomatis dibuat dari `.env` (`ADMIN_USERNAME`/`ADMIN_PASSWORD`) saat pertama kali jalan
- **Notifikasi Telegram (opsional)**: tiap ada pengajuan baru masuk, bot kirim pesan ke grup
  (mata kuliah, jenis ujian, dosen, tanggal/jam, jumlah soal, kode, + link langsung ke halaman
  detail admin kalau `APP_BASE_URL` diisi). Pakai bot yang sama dengan Zoom/GumWifi, `TELEGRAM_CHAT_ID`
  boleh beda supaya masuk ke grup terpisah. Kosongkan `TELEGRAM_BOT_TOKEN`/`TELEGRAM_CHAT_ID` di `.env`
  kalau belum mau dipakai — gagal kirim cuma di-log, tidak menggagalkan pengajuan dosen
- Homepage: tombol "Login Admin" di navbar, tombol "Download Template Soal" (kalau linknya sudah diisi
  admin di Pengaturan), dan section "Jadwal Ujian" (Sedang Berlangsung hari ini + Akan Datang, 6 terdekat)

## Yang belum / sengaja disederhanakan dulu (lanjutan)
- Kolom DB `nilai_path` / `analisis_path` sudah tidak dipakai (input per ujian dihapus); dibiarkan supaya data lama aman, tidak ditampilkan di mana pun
- Belum ada retry otomatis kalau upload ke Google Drive gagal (baru di-log ke console) — bisa ditambah cron pengecekan `gdrive_file_id IS NULL`
- Kolom DB lama bernama `nextcloud_*` otomatis di-rename jadi `soal_path`/`nilai_path`/`analisis_path` saat app pertama kali jalan (migrasi otomatis, data tetap utuh)
- Integrasi otomatis ke SIEXAM (Opsi B) belum digarap — masih manual copy-paste dari halaman admin nanti
- Halaman cek-status untuk dosen sengaja dihapus (tidak ada proses yang butuh itu) — dosen cukup simpan kode sebagai referensi
- "Sedang Berlangsung" di beranda cuma dihitung dari tanggal (belum ada jam selesai ujian yang dilacak), jadi definisinya "tanggal ujian = hari ini dan belum ditandai selesai" — bukan cek jam mulai/selesai yang presisi
- Status `terjadwal` otomatis berubah jadi `selesai` begitu tanggal_ujian + jam_ujian sudah lewat dari waktu sekarang **menurut zona waktu aplikasi** (`APP_TIMEZONE` di `.env`, default `Asia/Makassar`/WITA — server LXC jalan di UTC, jadi tanpa ini ujian baru dianggap lewat 8 jam terlambat; beranda "Jadwal Ujian" juga memakai zona waktu yang sama) (`lib/autoStatus.js`, dicek tiap ada request masuk lewat middleware di `server.js` — bukan cron job terpisah). Status `diajukan` yang lewat waktunya TIDAK ikut auto-selesai (sengaja dibiarkan, karena berarti belum sempat ditinjau admin)

## Deploy ke LXC baru

1. **Provisioning LXC** (ikuti pattern yang sudah biasa dipakai):
   ```bash
   # Dari Proxmox host, setelah container dibuat (Ubuntu 24.04 LTS)
   pct set <VMID> --nameserver 8.8.8.8 --searchdomain ""
   ```

2. **Install Node.js 20 + PM2** di dalam LXC:
   ```bash
   curl -fsSL https://deb.nodesource.com/setup_20.x | sudo -E bash -
   sudo apt install -y nodejs
   sudo npm install -g pm2
   ```

3. **Transfer file** (scp per file/folder dari laptop, bukan zip kalau cuma revisi kecil nanti):
   ```bash
   scp -r si-cbt/ refki@<IP-LXC>:/var/www/si-cbt
   ```

4. **Install dependency & siapkan .env**:
   ```bash
   cd /var/www/si-cbt
   npm install
   cp .env.example .env
   nano .env   # isi GDRIVE_WEBHOOK_* (kalau dipakai), dan WAJIB ganti ADMIN_PASSWORD + SESSION_SECRET
   mkdir -p data
   ```

5. **Jalankan dengan PM2**:
   ```bash
   pm2 start server.js --name si-cbt
   pm2 save
   pm2 startup   # ikuti instruksi yang muncul biar auto-start saat boot
   ```

6. **Nginx reverse proxy** (contoh, sesuaikan domain `si.cbt`):
   ```nginx
   server {
       listen 80;
       server_name si.cbt;
       location / {
           proxy_pass http://127.0.0.1:3000;
           proxy_set_header Host $host;
           proxy_set_header X-Real-IP $remote_addr;
       }
   }
   ```
   ```bash
   sudo ln -s /etc/nginx/sites-available/si-cbt /etc/nginx/sites-enabled/
   sudo nginx -t && sudo systemctl reload nginx
   ```

7. **DNS lokal**: tambahkan `si.cbt` ke static DNS Mikrotik seperti app lain, atau daftarkan di Command Center kalau sudah ada mekanisme otomatisnya.

8. **UFW**: buka port yang perlu (biasanya cuma 80/443 dari Nginx, port 3000 Node tidak perlu exposed keluar LXC).

## Catatan penting soal validasi tabel

Validator (`lib/validateSoal.js`) sengaja **posisi-kolom-based**, bukan cek teks header,
karena SIEXAM sendiri juga begitu — dia cuma butuh strukturnya benar mulai dari soal No. 1
(1 baris "Soal" + 5 baris "Jawaban", tepat 1 opsi bernilai non-0). Baris jawaban kosong dan
variasi kecil di header dibiarkan lolos, sesuai template asli yang punya 100 slot soal siap pakai.

**Sel yang digabung (merge cells) selalu DITOLAK**, di kolom mana pun (misal kolom "No" yang di-merge
jadi 1 sel sepanjang 6 baris per soal). Alasannya: SIEXAM sama sekali tidak bisa membaca tabel yang
ada sel digabung, padahal parser kita sebenarnya bisa "menebak" strukturnya lewat expand rowspan —
jadi kalau tidak ditolak eksplisit, file seperti itu lolos di sini tapi gagal di SIEXAM. Pengecekannya
ada di `lib/validateSoal.js` (scan atribut `rowspan`/`colspan` > 1 sebelum validasi struktur), dan pesan
error-nya menyertakan cuplikan teks di sekitar sel yang di-merge supaya gampang dicari di Word.

Kalau nanti mau ditambah integrasi otomatis ke SIEXAM (Opsi B), titik masuknya paling gampang
adalah route `POST /ajukan` di `server.js` (setelah `saveSoalLocally`) — tinggal ditambah langkah yang
POST ke endpoint import SIEXAM (setelah endpoint-nya ketemu dari DevTools Network tab).
