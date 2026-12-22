const express = require('express');
const bcrypt = require('bcryptjs');
const path = require('path');
const fs = require('fs');
const cheerio = require('cheerio');
const db = require('../db');
const { requireLogin, requireRole } = require('../lib/auth');
const { splitSoalPreview } = require('../lib/splitSoal');
const { isConfigured: googleDriveConfigured, deleteFile: deleteDriveFile, extractFileId } = require('../lib/googleDrive');
const { getSetting, setSetting } = require('../lib/settings');
const { buildLaporanWorkbook, buildMatrix, PROGRAM_STUDI, JENIS_UJIAN } = require('../lib/laporanExcel');

const router = express.Router();

const LOCAL_STORAGE_DIR = path.join(__dirname, '..', 'uploads_local');

// Default TERKUNCI kalau setting belum pernah diisi sama sekali — cuma nilai 'false' persis
// yang dianggap "dibuka", jadi kalau ada typo/nilai lain, jatuhnya tetap aman (terkunci).
function isSoalLocked() {
  return getSetting('soal_locked', 'true') !== 'false';
}

// Pesan sementara (flash) lewat session, dibaca sekali lalu dihapus
function takeFlash(req) {
  const f = req.session.flash || null;
  delete req.session.flash;
  return f;
}

// ===== Login =====
router.get('/login', (req, res) => {
  if (req.session && req.session.userId) return res.redirect('/admin');
  res.render('admin/login', { error: null });
});

router.post('/login', (req, res) => {
  const { username, password } = req.body;
  const user = db.prepare('SELECT * FROM users WHERE username = ?').get(username);

  if (!user || !bcrypt.compareSync(password || '', user.password_hash)) {
    return res.status(401).render('admin/login', { error: 'Username atau password salah.' });
  }

  req.session.userId = user.id;
  req.session.username = user.username;
  req.session.role = user.role;
  res.redirect('/admin');
});

router.post('/logout', (req, res) => {
  req.session.destroy(() => res.redirect('/admin/login'));
});

// Semua route di bawah ini wajib login (role apapun: admin atau viewer)
router.use(requireLogin);

function viewCtx(req, extra) {
  return { username: req.session.username, role: req.session.role, ...extra };
}

// ===== Dashboard: list semua pengajuan (admin & viewer) =====
router.get('/', (req, res) => {
  const daftar = db.prepare('SELECT * FROM pengajuan ORDER BY created_at DESC').all();
  res.render('admin/dashboard', viewCtx(req, { daftar, active: 'dashboard', flash: takeFlash(req) }));
});

// ===== Riwayat: ujian yang sudah selesai (admin & viewer) =====
router.get('/riwayat', (req, res) => {
  const daftar = db.prepare(`SELECT * FROM pengajuan WHERE status = 'selesai' ORDER BY tanggal_ujian DESC`).all();
  res.render('admin/riwayat', viewCtx(req, { daftar, active: 'riwayat', flash: takeFlash(req) }));
});

// Bangun klausa WHERE + params dari filter kombinasi (tahun/prodi/jenis/status) — dipakai bareng
// oleh halaman Laporan dan export Excel-nya, biar hasilnya selalu konsisten.
function buildLaporanFilter(query) {
  const where = [];
  const params = [];
  if (query.tahun && query.tahun !== 'semua') {
    where.push(`strftime('%Y', tanggal_ujian) = ?`);
    params.push(query.tahun);
  }
  if (query.program_studi) { where.push('program_studi = ?'); params.push(query.program_studi); }
  if (query.jenis_ujian) { where.push('jenis_ujian = ?'); params.push(query.jenis_ujian); }
  if (query.status) { where.push('status = ?'); params.push(query.status); }
  return { sql: where.length ? `WHERE ${where.join(' AND ')}` : '', params };
}

// ===== Laporan: rekap per tahun dengan filter kombinasi (admin & viewer) =====
router.get('/laporan', (req, res) => {
  const filters = {
    tahun: req.query.tahun || String(new Date().getFullYear()),
    program_studi: req.query.program_studi || '',
    jenis_ujian: req.query.jenis_ujian || '',
    status: req.query.status || ''
  };
  const { sql, params } = buildLaporanFilter(filters);
  const daftar = db.prepare(`SELECT * FROM pengajuan ${sql} ORDER BY tanggal_ujian DESC`).all(...params);
  const tahunList = db.prepare(`
    SELECT DISTINCT strftime('%Y', tanggal_ujian) as t FROM pengajuan ORDER BY t DESC
  `).all().map((r) => r.t).filter(Boolean);
  if (!tahunList.includes(filters.tahun) && filters.tahun !== 'semua') tahunList.unshift(filters.tahun);

  const matrix = buildMatrix(daftar);
  const qs = new URLSearchParams(filters).toString();

  res.render('admin/laporan', viewCtx(req, {
    daftar, matrix, tahunList, filters, qs,
    PROGRAM_STUDI, JENIS_UJIAN, active: 'laporan'
  }));
});

// ===== Export Laporan ke Excel (admin & viewer) =====
router.get('/laporan/export', async (req, res) => {
  const filters = {
    tahun: req.query.tahun || String(new Date().getFullYear()),
    program_studi: req.query.program_studi || '',
    jenis_ujian: req.query.jenis_ujian || '',
    status: req.query.status || ''
  };
  const { sql, params } = buildLaporanFilter(filters);
  const daftar = db.prepare(`SELECT * FROM pengajuan ${sql} ORDER BY tanggal_ujian DESC`).all(...params);

  const workbook = await buildLaporanWorkbook(daftar, filters);
  const namaFile = `Laporan-CBT-${filters.tahun === 'semua' ? 'SemuaTahun' : filters.tahun}.xlsx`;
  res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
  res.setHeader('Content-Disposition', `attachment; filename="${namaFile}"`);
  await workbook.xlsx.write(res);
  res.end();
});

// ===== Galeri: pintasan ke folder arsip di Google Drive (admin & viewer) =====
router.get('/galeri', (req, res) => {
  const folderSoal = getSetting('gdrive_folder_id', '');
  const locked = isSoalLocked() && req.session.role !== 'admin';
  const links = [
    { icon: '📄', title: 'Arsip Soal', desc: 'Folder file Word soal asli dari dosen.',
      url: locked ? '' : (folderSoal ? `https://drive.google.com/drive/folders/${encodeURIComponent(folderSoal)}` : ''),
      locked },
    { icon: '📊', title: 'Arsip Nilai', desc: 'Folder hasil nilai ujian.', url: getSetting('arsip_nilai_url', '') },
    { icon: '🧪', title: 'Arsip Analisis Soal', desc: 'Folder hasil analisis soal.', url: getSetting('arsip_analisis_url', '') }
  ];
  res.render('admin/galeri', viewCtx(req, { links, active: 'galeri' }));
});

// ===== Detail satu pengajuan (admin & viewer) =====
router.get('/pengajuan/:kode', (req, res) => {
  const item = db.prepare('SELECT * FROM pengajuan WHERE kode = ?').get(req.params.kode);
  if (!item) return res.status(404).send('Pengajuan tidak ditemukan.');

  let soalHtmlForPreview = item.soal_html_clean || '';
  if (soalHtmlForPreview) {
    const $ = cheerio.load(soalHtmlForPreview, null, false);
    $('img[data-filename]').each((_, el) => {
      const filename = $(el).attr('data-filename');
      $(el).attr('src', `/admin/pengajuan/${item.kode}/file/${encodeURIComponent(filename)}`);
    });
    soalHtmlForPreview = $.html();
  }

  const split = splitSoalPreview(soalHtmlForPreview);
  const locked = isSoalLocked() && req.session.role !== 'admin';
  // Kalau terkunci buat role ini, jangan kirim tabelHtml sama sekali ke browser —
  // bukan cuma disembunyikan pakai CSS, biar gak bisa diintip lewat "view source".
  const tabelHtml = locked ? null : split.tabelHtml;

  // Versi khusus buat tombol "Copy Tabel Soal" — dibikin dari soal_html_raw (gambar masih
  // base64 utuh, belum diganti link server kayak versi preview di atas). Tombol Copy nyalin
  // dari sini (div tersembunyi), bukan dari preview yang keliatan — soalnya kalau nyalin dari
  // preview, gambarnya cuma ke-link ke server kita, dan pas di-paste ke SIEXAM gambarnya
  // kosong karena SIEXAM gak nge-fetch link eksternal. Gambar base64 di sini beneran nempel
  // di clipboard, jadi muncul normal pas di-paste ke SIEXAM — sama kayak copy langsung dari Word.
  const tabelHtmlForCopy = locked ? null : splitSoalPreview(item.soal_html_raw).tabelHtml;

  res.render('admin/detail', viewCtx(req, {
    item, deskripsiHtml: split.deskripsiHtml, tabelHtml, tabelHtmlForCopy, jumlahTerisi: split.jumlahTerisi, soalLocked: locked,
    arsipNilaiUrl: getSetting('arsip_nilai_url', ''),
    arsipAnalisisUrl: getSetting('arsip_analisis_url', ''),
    PROGRAM_STUDI, JENIS_UJIAN,
    info: req.query.info || null, active: 'dashboard'
  }));
});

// ===== Serve file gambar soal / hasil nilai / hasil analisis (disimpan lokal) — admin & viewer =====
router.get('/pengajuan/:kode/file/:filename', (req, res) => {
  const filePath = path.join(LOCAL_STORAGE_DIR, path.basename(req.params.kode), path.basename(req.params.filename));
  if (!fs.existsSync(filePath)) return res.status(404).send('File tidak ditemukan.');
  res.download(filePath);
});

// ===== Download soal sebagai file HTML mandiri (gambar sudah embed base64) — admin & viewer =====
router.get('/pengajuan/:kode/download-soal', (req, res) => {
  if (isSoalLocked() && req.session.role !== 'admin') {
    return res.status(403).send('Tabel soal masih dikunci admin. Hubungi admin untuk membukanya.');
  }
  const item = db.prepare('SELECT * FROM pengajuan WHERE kode = ?').get(req.params.kode);
  if (!item) return res.status(404).send('Pengajuan tidak ditemukan.');

  const esc = (v) => String(v || '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const { deskripsiHtml, tabelHtml } = splitSoalPreview(item.soal_html_raw);
  const html = `<!DOCTYPE html><html lang="id"><head><meta charset="UTF-8">
<title>Soal - ${esc(item.mata_kuliah)} (${esc(item.kode)})</title>
<style>body{font-family:sans-serif;padding:2rem} table{border-collapse:collapse;width:100%}
td,th{border:1px solid #ccc;padding:6px 8px} img{max-width:400px}</style></head>
<body><h1>${esc(item.mata_kuliah)}</h1><p>Dosen: ${esc(item.nama_dosen)} — ${esc(item.tanggal_ujian)} ${esc(item.jam_ujian)}</p>
${deskripsiHtml}${tabelHtml}</body></html>`;

  res.set('Content-Disposition', `attachment; filename="soal-${item.kode}.html"`);
  res.set('Content-Type', 'text/html');
  res.send(html);
});

// ===== Profil akun sendiri (admin & viewer, cuma bisa edit akun sendiri) =====
router.get('/profile', (req, res) => {
  res.render('admin/profile', viewCtx(req, { error: null, success: req.query.success || null, active: 'profile' }));
});

router.post('/profile', (req, res) => {
  const { username, current_password, new_password } = req.body;
  const user = db.prepare('SELECT * FROM users WHERE id = ?').get(req.session.userId);

  if (!bcrypt.compareSync(current_password || '', user.password_hash)) {
    return res.status(401).render('admin/profile', viewCtx(req, { error: 'Password saat ini salah.', success: null, active: 'profile' }));
  }

  const newHash = new_password ? bcrypt.hashSync(new_password, 10) : user.password_hash;
  try {
    db.prepare('UPDATE users SET username = ?, password_hash = ? WHERE id = ?')
      .run(username || user.username, newHash, user.id);
    req.session.username = username || user.username;
    res.redirect('/admin/profile?success=1');
  } catch (err) {
    res.status(400).render('admin/profile', viewCtx(req, { error: 'Username sudah dipakai.', success: null, active: 'profile' }));
  }
});

// ===== Kelola user — KHUSUS admin =====
router.get('/users', requireRole('admin'), (req, res) => {
  const daftarUser = db.prepare('SELECT id, username, role, created_at FROM users ORDER BY created_at').all();
  res.render('admin/users', viewCtx(req, { daftarUser, error: null, active: 'users' }));
});

router.post('/users', requireRole('admin'), (req, res) => {
  const { username, password, role } = req.body;
  if (!username || !password) {
    const daftarUser = db.prepare('SELECT id, username, role, created_at FROM users ORDER BY created_at').all();
    return res.status(400).render('admin/users', viewCtx(req, { daftarUser, error: 'Username & password wajib diisi.', active: 'users' }));
  }
  try {
    const hash = bcrypt.hashSync(password, 10);
    db.prepare('INSERT INTO users (username, password_hash, role) VALUES (?, ?, ?)')
      .run(username, hash, role === 'admin' ? 'admin' : 'viewer');
    res.redirect('/admin/users');
  } catch (err) {
    const daftarUser = db.prepare('SELECT id, username, role, created_at FROM users ORDER BY created_at').all();
    res.status(400).render('admin/users', viewCtx(req, { daftarUser, error: 'Username sudah dipakai.', active: 'users' }));
  }
});

// Edit username & password user lain — antisipasi kalau user lupa password, admin yang resetin.
// Password opsional: kosongkan field-nya kalau cuma mau ganti username, password lama tetap jalan.
router.post('/users/:id/edit', requireRole('admin'), (req, res) => {
  const { username, password } = req.body;
  const redirectWithError = (error) => {
    const daftarUser = db.prepare('SELECT id, username, role, created_at FROM users ORDER BY created_at').all();
    return res.status(400).render('admin/users', viewCtx(req, { daftarUser, error, active: 'users' }));
  };

  if (!username) return redirectWithError('Username wajib diisi.');

  try {
    if (password) {
      const hash = bcrypt.hashSync(password, 10);
      db.prepare('UPDATE users SET username = ?, password_hash = ? WHERE id = ?').run(username, hash, req.params.id);
    } else {
      db.prepare('UPDATE users SET username = ? WHERE id = ?').run(username, req.params.id);
    }
    // Kalau admin barusan edit akun sendiri, samakan nama yang tampil di sidebar biar gak basi
    if (Number(req.params.id) === req.session.userId) req.session.username = username;
    res.redirect('/admin/users');
  } catch (err) {
    redirectWithError('Username sudah dipakai.');
  }
});

router.post('/users/:id/delete', requireRole('admin'), (req, res) => {
  if (Number(req.params.id) === req.session.userId) {
    return res.status(400).send('Tidak bisa menghapus akun sendiri.');
  }
  db.prepare('DELETE FROM users WHERE id = ?').run(req.params.id);
  res.redirect('/admin/users');
});

// ===== Pengaturan (link download template) — KHUSUS admin =====
router.get('/settings', requireRole('admin'), (req, res) => {
  res.render('admin/settings', viewCtx(req, {
    templateUrl: getSetting('template_url', ''),
    gdriveFolderId: getSetting('gdrive_folder_id', ''),
    arsipNilaiUrl: getSetting('arsip_nilai_url', ''),
    arsipAnalisisUrl: getSetting('arsip_analisis_url', ''),
    gdriveWebhookReady: Boolean(process.env.GDRIVE_WEBHOOK_URL && process.env.GDRIVE_WEBHOOK_SECRET),
    soalLocked: isSoalLocked(),
    success: req.query.success || null, error: req.query.error || null, active: 'settings'
  }));
});

router.post('/settings', requireRole('admin'), (req, res) => {
  // Field URL cuma boleh http(s):// — link ini ditampilkan sebagai href di halaman lain,
  // jadi yang lain (misal javascript:) ditolak dan nilai lama dibiarkan.
  let invalid = false;
  for (const key of ['template_url', 'arsip_nilai_url', 'arsip_analisis_url']) {
    if (req.body[key] === undefined) continue;
    const raw = (req.body[key] || '').trim();
    if (raw && !/^https?:\/\//i.test(raw)) { invalid = true; continue; }
    setSetting(key, raw);
  }
  if (req.body.gdrive_folder_id !== undefined) setSetting('gdrive_folder_id', (req.body.gdrive_folder_id || '').trim());
  if (req.body.save_lock !== undefined) setSetting('soal_locked', req.body.soal_locked === 'on' ? 'true' : 'false');
  res.redirect(invalid ? '/admin/settings?error=url' : '/admin/settings?success=1');
});

// ===== Update status — KHUSUS admin =====
router.post('/pengajuan/:kode/status', requireRole('admin'), (req, res) => {
  const { status, catatan_admin, program_studi, jenis_ujian, durasi_menit, jumlah_mahasiswa } = req.body;
  const item = db.prepare('SELECT * FROM pengajuan WHERE kode = ?').get(req.params.kode);
  if (!item) return res.status(404).send('Pengajuan tidak ditemukan.');

  const statusBaru = ['diajukan', 'terjadwal', 'selesai'].includes(status) ? status : item.status;
  // Field-field ini sengaja boleh diubah di sini juga — buat benerin pengajuan lama yang
  // diajukan sebelum field-field ini ada di form, atau salah isi waktu submit.
  const prodiBaru = PROGRAM_STUDI.includes(program_studi) ? program_studi : item.program_studi;
  const jenisBaru = JENIS_UJIAN.includes(jenis_ujian) ? jenis_ujian : item.jenis_ujian;
  const durasiParsed = parseInt(durasi_menit, 10);
  const durasiBaru = Number.isInteger(durasiParsed) && durasiParsed > 0 && durasiParsed <= 600 ? durasiParsed : item.durasi_menit;
  const mhsParsed = parseInt(jumlah_mahasiswa, 10);
  const mhsBaru = Number.isInteger(mhsParsed) && mhsParsed > 0 && mhsParsed <= 2000 ? mhsParsed : item.jumlah_mahasiswa;

  db.prepare(`
    UPDATE pengajuan SET status = ?, catatan_admin = ?, program_studi = ?, jenis_ujian = ?,
      durasi_menit = ?, jumlah_mahasiswa = ?, updated_at = CURRENT_TIMESTAMP
    WHERE kode = ?
  `).run(statusBaru, catatan_admin || null, prodiBaru, jenisBaru, durasiBaru, mhsBaru, req.params.kode);

  res.redirect(`/admin/pengajuan/${req.params.kode}?info=status_updated`);
});

// ===== Hapus pengajuan beserta semua file-nya — KHUSUS admin =====
router.post('/pengajuan/:kode/delete', requireRole('admin'), async (req, res) => {
  const rawBack = req.body.back || '';
  let back = '/admin';
  if (rawBack === 'riwayat') back = '/admin/riwayat';
  else if (rawBack.startsWith('laporan')) back = '/admin/' + rawBack; // "laporan" atau "laporan?tahun=2026&..."
  const item = db.prepare('SELECT * FROM pengajuan WHERE kode = ?').get(req.params.kode);
  const finish = (flash) => { req.session.flash = flash; req.session.save(() => res.redirect(back)); };
  if (!item) return finish({ type: 'warn', text: 'Pengajuan tidak ditemukan (mungkin sudah dihapus).' });

  // 1) File Word asli di Google Drive -> dipindah ke Trash Drive lewat webhook Apps Script
  let driveWarning = null;
  const fileId = item.gdrive_file_id || extractFileId(item.gdrive_soal_link);
  if (fileId) {
    if (!googleDriveConfigured()) {
      driveWarning = 'webhook Google Drive belum diatur di .env';
    } else {
      try {
        await deleteDriveFile(fileId, getSetting('gdrive_folder_id', ''));
      } catch (err) {
        console.error(`[gdrive] gagal hapus file Drive untuk ${item.kode}:`, err.message);
        driveWarning = err.message;
      }
    }
  }

  // 2) File lokal (gambar soal, soal.html, dan sisa file nilai/analisis versi lama kalau ada)
  const folder = path.join(LOCAL_STORAGE_DIR, item.kode);
  if (path.resolve(folder).startsWith(path.resolve(LOCAL_STORAGE_DIR) + path.sep)) {
    fs.rmSync(folder, { recursive: true, force: true });
  }

  // 3) Baris database (termasuk HTML preview yang tersimpan di dalamnya)
  db.prepare('DELETE FROM pengajuan WHERE kode = ?').run(item.kode);

  if (driveWarning) {
    return finish({
      type: 'warn',
      text: `Pengajuan ${item.kode} dihapus, tapi file Word di Google Drive GAGAL dihapus otomatis (${driveWarning}). Hapus manual lewat link ini:`,
      link: item.gdrive_soal_link || null
    });
  }
  finish({
    type: 'ok',
    text: `Pengajuan ${item.kode} berhasil dihapus beserta seluruh file-nya${fileId ? ' (file Word di Google Drive dipindah ke Trash)' : ''}.`
  });
});

module.exports = router;
