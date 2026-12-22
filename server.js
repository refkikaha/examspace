require('dotenv').config();
const express = require('express');
const session = require('express-session');
const SQLiteStore = require('connect-sqlite3')(session);
const path = require('path');
const crypto = require('crypto');
const db = require('./db');
const { validateSoalTable } = require('./lib/validateSoal');
const { extractImagesFromHtml } = require('./lib/extractImages');
const { convertDocxBufferToHtml } = require('./lib/convertDocx');
const multer = require('multer');
const fs = require('fs');
const { getSetting } = require('./lib/settings');
const { isConfigured: googleDriveConfigured, uploadOriginalDocx: uploadOriginalDocxToDrive } = require('./lib/googleDrive');
const { isConfigured: telegramConfigured, sendMessage: sendTelegramMessage } = require('./lib/telegram');
const { autoUpdateSelesai } = require('./lib/autoStatus');
const { nowInAppTz } = require('./lib/time');
const adminRoutes = require('./routes/admin');

const uploadDocx = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 15 * 1024 * 1024 },
  fileFilter: (req, file, cb) => {
    const ok = file.originalname.toLowerCase().endsWith('.docx');
    cb(ok ? null : new Error('File harus berformat .docx'), ok);
  }
});

const LOCAL_STORAGE_DIR = path.join(__dirname, 'uploads_local');

const app = express();
app.set('view engine', 'ejs');
app.set('views', path.join(__dirname, 'views'));
app.use(express.json({ limit: '15mb' })); // soal + gambar base64 bisa lumayan besar
app.use(express.urlencoded({ extended: true, limit: '15mb' }));
app.use(express.static(path.join(__dirname, 'public')));

app.use(session({
  store: new SQLiteStore({ db: 'sessions.sqlite', dir: path.join(__dirname, 'data') }),
  secret: process.env.SESSION_SECRET || 'ganti-secret-ini',
  resave: false,
  saveUninitialized: false,
  cookie: { maxAge: 1000 * 60 * 60 * 8 } // 8 jam
}));

// Cek & update status 'terjadwal' -> 'selesai' otomatis tiap ada request masuk,
// biar status selalu akurat di halaman manapun (beranda, dashboard, riwayat, detail)
// tanpa perlu cron job terpisah.
app.use((req, res, next) => {
  try {
    autoUpdateSelesai();
  } catch (err) {
    console.error('[autoStatus] gagal update status otomatis:', err.message);
  }
  next();
});

app.use('/admin', adminRoutes);

function generateKode() {
  const tgl = new Date();
  const ymd = tgl.toISOString().slice(0, 10).replace(/-/g, '');
  const rand = crypto.randomBytes(2).toString('hex').toUpperCase();
  return `CBT-${ymd}-${rand}`;
}

// Homepage
app.get('/', (req, res) => {
  const totalPengajuan = db.prepare('SELECT COUNT(*) as c FROM pengajuan').get().c;
  const totalSoal = db.prepare('SELECT COALESCE(SUM(jumlah_soal),0) as c FROM pengajuan').get().c;
  const totalSelesai = db.prepare("SELECT COUNT(*) as c FROM pengajuan WHERE status = 'selesai'").get().c;

  const { date: today } = nowInAppTz();
  const sedangBerlangsung = db.prepare(`
    SELECT * FROM pengajuan WHERE tanggal_ujian = ? AND status != 'selesai' ORDER BY jam_ujian
  `).all(today);
  const akanDatang = db.prepare(`
    SELECT * FROM pengajuan WHERE tanggal_ujian > ? AND status != 'selesai' ORDER BY tanggal_ujian, jam_ujian LIMIT 6
  `).all(today);
  const templateUrl = getSetting('template_url', '');

  res.render('home', { totalPengajuan, totalSoal, totalSelesai, sedangBerlangsung, akanDatang, templateUrl });
});

// Halaman form pengajuan
app.get('/ajukan-ujian', (req, res) => {
  res.render('index');
});

// AJAX: validasi live begitu dosen pilih file .docx, TANPA menyimpan apa pun
app.post('/api/validate-preview', uploadDocx.single('soal_docx'), async (req, res) => {
  if (!req.file) {
    return res.json({ ok: false, errors: ['File belum dipilih atau bukan .docx.'], warnings: [], totalSoal: 0, soalList: [] });
  }
  try {
    const { html } = await convertDocxBufferToHtml(req.file.buffer);
    const result = validateSoalTable(html);
    res.json(result);
  } catch (err) {
    console.error('[validate-preview] gagal baca docx:', err.message);
    res.json({ ok: false, errors: ['Gagal membaca file. Pastikan file adalah .docx yang valid dan tidak corrupt.'], warnings: [], totalSoal: 0, soalList: [] });
  }
});

// Submit pengajuan
app.post('/ajukan', uploadDocx.single('soal_docx'), async (req, res) => {
  const { nama_dosen, mata_kuliah, program_studi, jenis_ujian, tanggal_ujian, jam_ujian, durasi_menit, jumlah_mahasiswa } = req.body;
  const JENIS_UJIAN_VALID = ['Sumatif 1', 'Sumatif 2', 'UTS', 'UAS'];
  const PROGRAM_STUDI_VALID = ['Keperawatan', 'Fisioterapi', 'Adminkes'];

  if (!nama_dosen || !mata_kuliah || !program_studi || !jenis_ujian || !tanggal_ujian || !jam_ujian || !durasi_menit || !jumlah_mahasiswa) {
    return res.status(400).render('index', { error: 'Semua field wajib diisi.', form: req.body });
  }
  const durasiAngka = parseInt(durasi_menit, 10);
  if (!Number.isInteger(durasiAngka) || durasiAngka <= 0 || durasiAngka > 600) {
    return res.status(400).render('index', { error: 'Durasi ujian harus angka menit antara 1-600.', form: req.body });
  }
  const jumlahMhsAngka = parseInt(jumlah_mahasiswa, 10);
  if (!Number.isInteger(jumlahMhsAngka) || jumlahMhsAngka <= 0 || jumlahMhsAngka > 2000) {
    return res.status(400).render('index', { error: 'Jumlah mahasiswa harus angka antara 1-2000.', form: req.body });
  }
  if (!PROGRAM_STUDI_VALID.includes(program_studi)) {
    return res.status(400).render('index', { error: 'Program studi tidak valid.', form: req.body });
  }
  if (!JENIS_UJIAN_VALID.includes(jenis_ujian)) {
    return res.status(400).render('index', { error: 'Jenis ujian tidak valid.', form: req.body });
  }
  if (!req.file) {
    return res.status(400).render('index', { error: 'File soal (.docx) wajib diunggah.', form: req.body });
  }

  let soalHtml;
  try {
    const converted = await convertDocxBufferToHtml(req.file.buffer);
    soalHtml = converted.html;
  } catch (err) {
    console.error('[ajukan] gagal baca docx:', err.message);
    return res.status(400).render('index', {
      error: 'Gagal membaca file. Pastikan file adalah .docx yang valid dan tidak corrupt.', form: req.body
    });
  }

  const validasi = validateSoalTable(soalHtml);
  if (!validasi.ok) {
    // Validasi ulang di server (jangan percaya validasi client doang) —
    // tampilkan error yang sama, dosen harus perbaiki file Word lalu upload ulang.
    return res.status(400).render('index', {
      error: 'Tabel soal tidak sesuai template.',
      validasiErrors: validasi.errors,
      form: req.body
    });
  }

  const { cleanHtml, images } = extractImagesFromHtml(soalHtml);
  const kode = generateKode();

  const stmt = db.prepare(`
    INSERT INTO pengajuan (kode, nama_dosen, mata_kuliah, program_studi, jenis_ujian, tanggal_ujian, jam_ujian, durasi_menit, jumlah_mahasiswa, jumlah_soal, soal_html_raw, soal_html_clean, status)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'diajukan')
  `);
  stmt.run(kode, nama_dosen, mata_kuliah, program_studi, jenis_ujian, tanggal_ujian, jam_ujian, durasiAngka, jumlahMhsAngka, validasi.totalSoal, soalHtml, cleanHtml);

  // Simpan HTML soal + gambar di disk lokal LXC ini (dipakai buat preview di panel admin).
  saveSoalLocally(kode, cleanHtml, images).catch((err) => {
    console.error(`[local-storage] gagal simpan soal untuk ${kode}:`, err.message);
  });

  // Fire-and-forget: kirim file .docx ASLI (apa adanya dari dosen) ke Google Drive.
  if (googleDriveConfigured()) {
    const sanitizeForFilename = (v) => String(v || '').replace(/[\\/:*?"<>|]/g, '-').trim();
    const fileName = `${sanitizeForFilename(jenis_ujian)} - ${sanitizeForFilename(mata_kuliah)} - ${sanitizeForFilename(tanggal_ujian)}.docx`;
    uploadOriginalDocxToDrive(req.file.buffer, fileName)
      .then(({ url, fileId }) => {
        db.prepare('UPDATE pengajuan SET gdrive_soal_link = ?, gdrive_file_id = ? WHERE kode = ?').run(url, fileId, kode);
      })
      .catch((err) => {
        console.error(`[gdrive] gagal upload docx asli untuk ${kode}:`, err.message);
      });
  }

  // Fire-and-forget: notifikasi Telegram ke grup admin, gak nge-block response ke dosen.
  if (telegramConfigured()) {
    const link = process.env.APP_BASE_URL ? `\n🔗 ${process.env.APP_BASE_URL}/admin/pengajuan/${kode}` : '';
    const pesan = `🆕 *Pengajuan Ujian CBT Baru*
📚 Mata Kuliah: ${mata_kuliah}
🏫 Program Studi: ${program_studi}
🏷️ Jenis Ujian: ${jenis_ujian}
👤 Dosen: ${nama_dosen}
🗓️ Tanggal: ${tanggal_ujian}, Jam: ${jam_ujian} (${durasiAngka} menit)
👥 Jumlah Mahasiswa: ${jumlahMhsAngka}
📝 Jumlah Soal: ${validasi.totalSoal}
🔑 Kode: \`${kode}\`${link}`;
    sendTelegramMessage(pesan).catch((err) => {
      console.error(`[telegram] gagal kirim notifikasi untuk ${kode}:`, err.message);
    });
  }

  res.render('sukses', { kode, totalSoal: validasi.totalSoal });
});

async function saveSoalLocally(kode, htmlWithCid, images) {
  const folder = path.join(LOCAL_STORAGE_DIR, kode);
  fs.mkdirSync(folder, { recursive: true });
  for (const img of images) {
    fs.writeFileSync(path.join(folder, img.fileName), img.buffer);
  }
  fs.writeFileSync(path.join(folder, 'soal.html'), htmlWithCid, 'utf-8');
  db.prepare('UPDATE pengajuan SET soal_path = ?, updated_at = CURRENT_TIMESTAMP WHERE kode = ?')
    .run(`local:${folder}`, kode);
}

const PORT = process.env.PORT || 3000;
app.listen(PORT, () => {
  console.log(`SI-CBT jalan di port ${PORT}`);
});
