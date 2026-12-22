const db = require('../db');
const { nowInAppTz } = require('./time');

/**
 * Ubah status 'terjadwal' jadi 'selesai' otomatis begitu tanggal_ujian + jam_ujian
 * sudah lewat dari waktu sekarang (zona waktu aplikasi, default WITA). Hanya berlaku buat
 * status 'terjadwal' — pengajuan yang masih 'diajukan' (belum sempat dijadwalkan admin)
 * sengaja dibiarkan apa adanya, karena itu perlu ditinjau manual, bukan di-skip otomatis.
 */
function autoUpdateSelesai(now = new Date()) {
  const { date, time } = nowInAppTz(now);

  db.prepare(`
    UPDATE pengajuan
    SET status = 'selesai', updated_at = CURRENT_TIMESTAMP
    WHERE status = 'terjadwal'
      AND (tanggal_ujian < ? OR (tanggal_ujian = ? AND jam_ujian <= ?))
  `).run(date, date, time);
}

module.exports = { autoUpdateSelesai };
