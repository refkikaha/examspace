# Catatan teknis

Dokumen ini untuk yang mau memasang integrasi atau mengubah kodenya. Pengenalan umum ada di [README](../README.md).

## Penyimpanan data

| Data | Lokasi |
|---|---|
| Pengajuan, pengguna, pengaturan | SQLite, `data/cbt.sqlite` |
| Sesi login | SQLite, `data/sessions.sqlite` |
| HTML dan gambar soal | `uploads_local/<kode>/` |
| File Word asli | Google Drive, kalau diaktifkan |

`db.js` menambahkan kolom baru secara otomatis saat aplikasi dijalankan, jadi tidak ada perintah migrasi terpisah.

## Validasi soal

`mammoth` mengubah `.docx` menjadi HTML, lalu `lib/validateSoal.js` memeriksa tabelnya. Pemeriksaan jalan dua kali: saat file dipilih dan saat form dikirim.

Validator memeriksa **posisi kolom**, bukan teks judulnya. Pembacaan dimulai dari baris bernomor `1` dan berhenti di nomor pertama yang kosong.

File ditolak kalau:
- jumlah tabelnya bukan tepat satu
- ada sel yang digabung (`rowspan` atau `colspan` lebih dari 1)
- urutannya bukan 1 baris Soal dan 5 baris Jawaban
- jumlah jawaban bernilai selain `0` bukan tepat satu

Sel gabungan ditolak karena aplikasi ujian tujuan tidak bisa membacanya, walaupun parser di sini sebenarnya bisa.

## Menyalin soal ke aplikasi ujian

Tombol **Copy Tabel Soal** menyalin dari elemen tersembunyi `#soal-copy-source` yang gambarnya tersimpan sebagai base64. Gambar di pratinjau hanya berupa link ke server, jadi akan hilang kalau disalin langsung dari sana. Elemen ini disembunyikan dengan `clip`, bukan `display:none`, karena elemen `display:none` tidak bisa diseleksi.

## Status pengajuan

`diajukan` → `terjadwal` → `selesai`

Perubahan `terjadwal` ke `selesai` diperiksa setiap ada request (`lib/autoStatus.js`) memakai zona waktu `APP_TIMEZONE`. Status `diajukan` tidak pernah selesai otomatis, karena berarti belum ditinjau admin.

## Peran pengguna

| | `admin` | `viewer` |
|---|:---:|:---:|
| Melihat pengajuan, riwayat, laporan | ✅ | ✅ |
| Ekspor laporan ke Excel | ✅ | ✅ |
| Melihat tabel soal saat terkunci | ✅ | ❌ |
| Mengubah status dan menghapus pengajuan | ✅ | ❌ |
| Mengelola pengguna dan pengaturan | ✅ | ❌ |

Kunci soal aktif secara bawaan. Selama terkunci, server tidak mengirim isi tabel soal ke `viewer` sama sekali.

## Google Drive

1. Buat project di [Google Apps Script](https://script.google.com), lalu tempel isi `gdrive-webhook.gs`.
2. Isi `SECRET` dengan string acak di dalam tanda kutip.
3. Deploy sebagai **Web app**: *Execute as* **Me**, *Who has access* **Anyone**.
4. Isi `GDRIVE_WEBHOOK_URL` dengan URL yang berakhiran `/exec`, dan `GDRIVE_WEBHOOK_SECRET` dengan nilai yang sama seperti `SECRET`.
5. Jalankan ulang aplikasi, lalu isi **Folder ID** tujuan di menu Pengaturan.

Setiap kali skripnya diubah, deploy ulang lewat **Manage deployments → New version**. Tanpa itu, URL `/exec` tetap menjalankan kode lama.

Kalau upload ke Drive gagal, pengajuan tetap tersimpan dan kesalahannya dicatat di log. Belum ada pengiriman ulang otomatis.

## Telegram

1. Buat bot lewat [@BotFather](https://t.me/BotFather), lalu masukkan ke grup tujuan.
2. Isi `TELEGRAM_BOT_TOKEN` dan `TELEGRAM_CHAT_ID`. ID grup diawali tanda minus.
3. Isi `APP_BASE_URL` kalau ingin ada link ke halaman detail di pesannya.

## Yang belum ada

- Pengiriman soal otomatis ke aplikasi ujian
- Pengiriman ulang otomatis untuk upload Drive yang gagal
- Pembatasan percobaan login
