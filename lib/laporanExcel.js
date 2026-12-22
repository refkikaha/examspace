const ExcelJS = require('exceljs');

const PROGRAM_STUDI = ['Keperawatan', 'Fisioterapi', 'Adminkes'];
const JENIS_UJIAN = ['Sumatif 1', 'Sumatif 2', 'UTS', 'UAS'];

/**
 * Hitung matrix Program Studi x Jenis Ujian dari daftar pengajuan (hasil query yang sudah difilter).
 */
function buildMatrix(daftar) {
  const matrix = {};
  PROGRAM_STUDI.forEach((p) => {
    matrix[p] = {};
    JENIS_UJIAN.forEach((j) => { matrix[p][j] = 0; });
  });
  daftar.forEach((row) => {
    if (matrix[row.program_studi] && row.jenis_ujian in matrix[row.program_studi]) {
      matrix[row.program_studi][row.jenis_ujian]++;
    }
  });
  return matrix;
}

function filterLabel(filters) {
  const parts = [];
  parts.push(filters.tahun && filters.tahun !== 'semua' ? `Tahun ${filters.tahun}` : 'Semua Tahun');
  if (filters.program_studi) parts.push(filters.program_studi);
  if (filters.jenis_ujian) parts.push(filters.jenis_ujian);
  if (filters.status) parts.push(`Status: ${filters.status}`);
  return parts.join(' · ');
}

/**
 * @param {object[]} daftar - hasil query pengajuan yang sudah difilter
 * @param {object} filters - { tahun, program_studi, jenis_ujian, status } buat ditulis di header laporan
 */
async function buildLaporanWorkbook(daftar, filters) {
  const workbook = new ExcelJS.Workbook();
  workbook.creator = 'SI-CBT';
  workbook.created = new Date();

  // ===== Sheet 1: Ringkasan =====
  const ring = workbook.addWorksheet('Ringkasan');
  ring.addRow(['Laporan Pengajuan Ujian CBT']).font = { bold: true, size: 14 };
  ring.addRow([filterLabel(filters)]);
  ring.addRow([`Dicetak: ${new Date().toLocaleString('id-ID')}`]);
  ring.addRow([]);

  const totalSelesai = daftar.filter((d) => d.status === 'selesai').length;
  const totalTerjadwal = daftar.filter((d) => d.status === 'terjadwal').length;
  const totalDiajukan = daftar.filter((d) => d.status === 'diajukan').length;
  ring.addRow(['Total Pengajuan', daftar.length]);
  ring.addRow(['Diajukan', totalDiajukan]);
  ring.addRow(['Terjadwal', totalTerjadwal]);
  ring.addRow(['Selesai', totalSelesai]);
  ring.addRow([]);

  ring.addRow(['Rekap per Program Studi x Jenis Ujian']).font = { bold: true };
  const headerRow = ring.addRow(['Program Studi', ...JENIS_UJIAN, 'Total']);
  headerRow.font = { bold: true };
  const matrix = buildMatrix(daftar);
  PROGRAM_STUDI.forEach((p) => {
    const counts = JENIS_UJIAN.map((j) => matrix[p][j]);
    const total = counts.reduce((a, b) => a + b, 0);
    ring.addRow([p, ...counts, total]);
  });
  const grandTotal = JENIS_UJIAN.map((j) => PROGRAM_STUDI.reduce((sum, p) => sum + matrix[p][j], 0));
  const grandRow = ring.addRow(['Total', ...grandTotal, daftar.length]);
  grandRow.font = { bold: true };
  ring.columns.forEach((col) => { col.width = 16; });
  ring.getColumn(1).width = 20;

  // ===== Sheet 2: Detail =====
  const detail = workbook.addWorksheet('Detail');
  detail.columns = [
    { header: 'Kode', key: 'kode', width: 20 },
    { header: 'Program Studi', key: 'program_studi', width: 16 },
    { header: 'Jenis Ujian', key: 'jenis_ujian', width: 14 },
    { header: 'Mata Kuliah', key: 'mata_kuliah', width: 30 },
    { header: 'Dosen', key: 'nama_dosen', width: 24 },
    { header: 'Tanggal Ujian', key: 'tanggal_ujian', width: 14 },
    { header: 'Jam', key: 'jam_ujian', width: 10 },
    { header: 'Durasi (menit)', key: 'durasi_menit', width: 14 },
    { header: 'Jumlah Mahasiswa', key: 'jumlah_mahasiswa', width: 16 },
    { header: 'Jumlah Soal', key: 'jumlah_soal', width: 12 },
    { header: 'Status', key: 'status', width: 12 },
    { header: 'Catatan Admin', key: 'catatan_admin', width: 30 }
  ];
  detail.getRow(1).font = { bold: true };
  daftar.forEach((row) => detail.addRow(row));

  return workbook;
}

module.exports = { buildLaporanWorkbook, buildMatrix, PROGRAM_STUDI, JENIS_UJIAN };
