<div align="center">

# 📝 ExamSpace

**Sistem pengajuan ujian CBT untuk kampus.**
Dosen mengajukan jadwal dan mengunggah soal, sistem memeriksa format soalnya, admin tinggal memproses.

![Node.js](https://img.shields.io/badge/Node.js-20%2B-5fe08a?style=flat-square&logo=nodedotjs&logoColor=111&labelColor=fff)
![Express](https://img.shields.io/badge/Express-4-aeecff?style=flat-square&logo=express&logoColor=111&labelColor=fff)
![SQLite](https://img.shields.io/badge/SQLite-3-fff3a3?style=flat-square&logo=sqlite&logoColor=111&labelColor=fff)
![Lisensi MIT](https://img.shields.io/badge/Lisensi-MIT-ffcdf3?style=flat-square&labelColor=fff)

[Fitur](#-fitur) · [Cara kerja](#-cara-kerja) · [Coba di komputer](#-coba-di-komputer) · [Pasang di server](#-pasang-di-server) · [Format soal](#-format-soal)

<img src="docs/screenshots/beranda.png" alt="Halaman beranda ExamSpace" width="860">

</div>

## 💡 Kenapa dibuat

Aplikasi ujian CBT biasanya mengimpor soal dari tabel Word. Kalau tabelnya berubah sedikit saja, misalnya ada sel yang digabung atau baris yang kurang, impornya gagal tanpa penjelasan. Admin lalu harus mencari kesalahannya satu per satu.

ExamSpace memeriksa file soal **sebelum** dikirim dan menunjukkan nomor soal yang bermasalah, jadi dosen bisa langsung memperbaikinya sendiri.

## ✨ Fitur

**Untuk dosen**
- Mengajukan ujian tanpa perlu akun
- Format file `.docx` diperiksa otomatis begitu dipilih, lengkap dengan letak kesalahannya
- Soal bergambar didukung
- Jadwal ujian hari ini dan yang akan datang tampil di beranda

**Untuk admin**
- Dashboard, riwayat, dan detail setiap pengajuan
- Pratinjau soal yang hanya menampilkan nomor terisi, dengan tombol salin tabel beserta gambarnya
- Status berubah otomatis menjadi *selesai* setelah jadwal ujian lewat
- Laporan dengan filter tahun, program studi, jenis ujian, dan status, bisa diekspor ke Excel
- Dua peran pengguna: `admin` (akses penuh) dan `viewer` (hanya melihat)
- Soal bisa dikunci dari `viewer` sampai waktunya dibuka

**Integrasi opsional**
- Arsip file Word asli ke Google Drive
- Notifikasi Telegram setiap ada pengajuan baru

## 📸 Tampilan

| Form pengajuan | Dashboard admin |
|:---:|:---:|
| <img src="docs/screenshots/form-pengajuan.png" alt="Form pengajuan dengan hasil validasi soal" width="420"> | <img src="docs/screenshots/dashboard.png" alt="Dashboard admin berisi daftar pengajuan" width="420"> |
| **Laporan** | **Detail pengajuan** |
| <img src="docs/screenshots/laporan.png" alt="Halaman laporan dengan filter dan rekap" width="420"> | <img src="docs/screenshots/detail.png" alt="Detail pengajuan dan pratinjau soal" width="420"> |

<details>
<summary>Tampilan di HP</summary>
<br>
<img src="docs/screenshots/mobile.png" alt="Dashboard admin di layar HP" width="280">
</details>

Semua data pada gambar adalah data contoh.

## 🔄 Cara kerja

```mermaid
flowchart LR
    A[Dosen isi form<br>dan pilih file .docx] --> B{Format soal<br>sesuai?}
    B -- Tidak --> C[Tampilkan nomor soal<br>yang bermasalah]
    C --> A
    B -- Ya --> D[(Tersimpan<br>di SQLite)]
    D --> E[Admin meninjau<br>dan menjadwalkan]
    D -. opsional .-> F[Google Drive]
    D -. opsional .-> G[Telegram]
    E --> H[Selesai otomatis<br>setelah jadwal lewat]
```

## 🚀 Coba di komputer

Butuh [Node.js](https://nodejs.org) 20.18 atau lebih baru.

```bash
git clone https://github.com/refkikaha/examspace.git
cd examspace
npm install
cp .env.example .env
mkdir -p data
```

Buka `.env`, ganti `ADMIN_PASSWORD` dan `SESSION_SECRET`, lalu jalankan:

```bash
npm start
```

- Beranda: <http://localhost:3000>
- Panel admin: <http://localhost:3000/admin>

Untuk mencoba form pengajuan, pakai file [`docs/contoh-soal.docx`](docs/contoh-soal.docx).

## ⚙️ Konfigurasi

Semua pengaturan ada di file `.env`.

| Variabel | Wajib | Kegunaan |
|---|:---:|---|
| `ADMIN_USERNAME`, `ADMIN_PASSWORD` | ✅ | Akun admin pertama, dibuat saat aplikasi pertama kali jalan |
| `SESSION_SECRET` | ✅ | String acak panjang untuk mengamankan sesi login |
| `PORT` | | Port aplikasi, bawaannya `3000` |
| `DB_PATH` | | Lokasi file database SQLite |
| `APP_TIMEZONE` | | Zona waktu jadwal ujian, bawaannya `Asia/Makassar` |
| `APP_BASE_URL` | | Alamat aplikasi, dipakai untuk link di pesan Telegram |
| `GDRIVE_WEBHOOK_URL`, `GDRIVE_WEBHOOK_SECRET` | | Arsip ke Google Drive |
| `TELEGRAM_BOT_TOKEN`, `TELEGRAM_CHAT_ID` | | Notifikasi Telegram |

`SESSION_SECRET` bisa dibuat dengan `openssl rand -hex 32`. Fitur Google Drive dan Telegram nonaktif selama variabelnya kosong. Cara menyiapkannya ada di [catatan teknis](docs/catatan-teknis.md).

## 🖥️ Pasang di server

Contoh untuk Ubuntu dengan PM2 dan Nginx, setelah langkah instalasi di atas selesai di server:

```bash
sudo npm install -g pm2
pm2 start server.js --name examspace
pm2 save
pm2 startup
```

```nginx
server {
    listen 80;
    server_name ujian.contoh.ac.id;
    client_max_body_size 50m;

    location / {
        proxy_pass http://127.0.0.1:3000;
        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;
    }
}
```

Memperbarui ke versi terbaru:

```bash
git pull
npm install
pm2 restart examspace
```

> [!IMPORTANT]
> Folder `data/`, `uploads_local/`, dan file `.env` tidak ikut tersimpan di Git. Cadangkan ketiganya secara terpisah.

## 📄 Format soal

File soal berupa `.docx` dengan **satu tabel** berisi empat kolom. Setiap soal terdiri dari 1 baris `Soal` dan 5 baris `Jawaban`.

| No | Jenis | Isi | Jawaban |
|:---:|---|---|:---:|
| 1 | Soal | Planet yang paling dekat dengan matahari adalah? | |
| | Jawaban | Venus | 0 |
| | Jawaban | Merkurius | 1 |
| | Jawaban | Mars | 0 |
| | Jawaban | Bumi | 0 |
| | Jawaban | Jupiter | 0 |

- Tepat satu jawaban bernilai selain `0` untuk setiap soal
- Sel tidak boleh digabung (*merge cells*)
- Baris jawaban boleh dikosongkan kalau pilihannya kurang dari lima
- Teks lain, seperti nama mata kuliah dan petunjuk, ditulis di atas tabel

## 🗂️ Struktur folder

```text
examspace/
├── server.js            Halaman publik dan pengajuan
├── db.js                Database dan migrasi otomatis
├── routes/admin.js      Panel admin
├── lib/                 Validasi soal, Google Drive, Telegram, Excel
├── views/               Tampilan (EJS)
├── public/              CSS dan JavaScript
├── gdrive-webhook.gs    Skrip Google Apps Script untuk arsip Drive
└── docs/                Catatan teknis, contoh soal, dan gambar
```

## 📬 Masukan

Menemukan masalah atau punya usulan? Silakan buka [issue](https://github.com/refkikaha/examspace/issues). Jangan menyertakan soal ujian, data mahasiswa, atau isi `.env`.

## ⚖️ Lisensi

[MIT](LICENSE)
