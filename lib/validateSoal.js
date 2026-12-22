const cheerio = require('cheerio');

/**
 * Aturan yang dicek (hasil diskusi):
 * - Ditolak: >1 <table> dalam 1 file, 0 table, pola grup bukan 1 Soal + 5 Jawaban,
 *   atau kunci jawaban tidak tepat 1 baris non-zero dalam satu grup.
 * - TIDAK ditolak: baris Jawaban dengan Isi kosong, nilai kunci jawaban selain "1"
 *   (asal cuma satu yang non-zero), teks header berbeda (header diabaikan sepenuhnya,
 *   kita cari langsung baris dengan No == 1 sebagai titik mulai).
 */

function cellIsNonZero(text) {
  const t = (text || '').trim();
  if (t === '' || t === '0') return false;
  return true;
}

function expandRowsToGrid($, $table) {
  const rows = $table.find('tr').toArray();
  const grid = [];
  const pending = {}; // colIndex -> { text, html, remaining }

  rows.forEach((tr) => {
    const cells = $(tr).find('td,th').toArray();
    const rowValues = [];
    let colPointer = 0;

    const fillPending = () => {
      while (pending[colPointer] && pending[colPointer].remaining > 0) {
        rowValues[colPointer] = pending[colPointer];
        pending[colPointer].remaining--;
        if (pending[colPointer].remaining === 0) delete pending[colPointer];
        colPointer++;
      }
    };

    fillPending();
    cells.forEach((td) => {
      fillPending();
      const $td = $(td);
      const text = $td.text().trim();
      const html = $td.html() || '';
      const rowspan = parseInt($td.attr('rowspan') || '1', 10);
      const colspan = parseInt($td.attr('colspan') || '1', 10);
      for (let c = 0; c < colspan; c++) {
        const cellObj = { text, html };
        rowValues[colPointer] = cellObj;
        if (rowspan > 1) pending[colPointer] = { ...cellObj, remaining: rowspan - 1 };
        colPointer++;
      }
      fillPending();
    });
    fillPending();
    grid.push(rowValues);
  });

  return grid;
}

/**
 * @param {string} rawHtml - HTML hasil convert file .docx (lihat lib/convertDocx.js)
 * @returns {{ ok: boolean, errors: string[], warnings: string[], totalSoal: number, soalList: object[] }}
 */
function validateSoalTable(rawHtml) {
  const errors = [];
  const warnings = [];

  if (!rawHtml || !rawHtml.trim()) {
    return { ok: false, errors: ['File tidak terbaca atau kosong. Pastikan file .docx-nya berisi tabel soal.'], warnings, totalSoal: 0, soalList: [] };
  }

  const $ = cheerio.load(rawHtml);
  const tables = $('table');

  if (tables.length === 0) {
    return {
      ok: false,
      errors: ['Tidak ada tabel terdeteksi di dalam file. Pastikan file .docx yang diupload masih memakai tabel soal sesuai template, jangan dihapus atau diganti jadi teks biasa.'],
      warnings, totalSoal: 0, soalList: []
    };
  }
  if (tables.length > 1) {
    return {
      ok: false,
      errors: [`Terdeteksi ${tables.length} tabel dalam 1 file. Hanya boleh 1 tabel soal sesuai template — jangan menambah tabel baru di file yang sama.`],
      warnings, totalSoal: 0, soalList: []
    };
  }

  // SIEXAM tidak bisa membaca tabel yang selnya digabung (merge cells) sama sekali — walaupun
  // secara posisi kolom masih bisa "ditebak" benar (makanya ada logic expand rowspan di bawah),
  // kita tetap TOLAK dari awal kalau ketemu merge, biar konsisten sama batasan SIEXAM yang
  // sebenarnya, bukan cuma batasan parser kita sendiri.
  const $mergedCells = $(tables[0]).find('td[rowspan], td[colspan], th[rowspan], th[colspan]').filter((_, el) => {
    const rs = parseInt($(el).attr('rowspan') || '1', 10);
    const cs = parseInt($(el).attr('colspan') || '1', 10);
    return rs > 1 || cs > 1;
  });
  if ($mergedCells.length > 0) {
    const cuplikan = $($mergedCells[0]).closest('tr').text().trim().replace(/\s+/g, ' ').slice(0, 60);
    return {
      ok: false,
      errors: [`Terdeteksi sel yang digabung (merge cells) di tabel, dekat teks: "${cuplikan}...". SIEXAM tidak bisa membaca tabel yang ada sel digabung — pastikan semua sel di tabel soal terpisah, tidak ada yang di-merge (cek menu Table Tools > Merge Cells di Word, pastikan tidak ada bekas penggabungan).`],
      warnings, totalSoal: 0, soalList: []
    };
  }

  const grid = expandRowsToGrid($, $(tables[0]));

  // Cari baris pertama dengan kolom "No" (index 0) == "1"
  let startIdx = -1;
  for (let i = 0; i < grid.length; i++) {
    const col0 = grid[i][0];
    if (col0 && col0.text.trim() === '1') { startIdx = i; break; }
  }

  if (startIdx === -1) {
    return {
      ok: false,
      errors: ['Tidak ditemukan baris dengan nomor soal "1". Pastikan tabel di file masih sesuai template (kolom No dimulai dari 1) dan strukturnya tidak diubah.'],
      warnings, totalSoal: 0, soalList: []
    };
  }

  const soalList = [];
  let idx = startIdx;
  let soalNumber = 1;

  while (idx < grid.length) {
    const soalRow = grid[idx];
    const soalIsi = soalRow[2] ? soalRow[2].text.trim() : '';

    // Slot kosong (template nyisain sampai 100 nomor) -> berhenti, ini bukan error
    if (soalIsi === '') break;

    const jenisSoal = (soalRow[1] ? soalRow[1].text : '').toLowerCase();
    if (!jenisSoal.includes('soal')) {
      errors.push(`Soal no. ${soalNumber}: baris pertama grup seharusnya berjenis "Soal", tapi ditemukan "${soalRow[1] ? soalRow[1].text : '(kosong)'}". Struktur tabel kemungkinan sudah diubah.`);
      break;
    }

    if (idx + 5 >= grid.length) {
      errors.push(`Soal no. ${soalNumber}: jumlah baris jawaban tidak lengkap (tabel terpotong sebelum 5 opsi jawaban).`);
      break;
    }

    const jawabanRows = grid.slice(idx + 1, idx + 6);
    let nonZeroCount = 0;
    const opsi = [];

    jawabanRows.forEach((row, i) => {
      const jenis = (row[1] ? row[1].text : '').toLowerCase();
      if (!jenis.includes('jawaban')) {
        errors.push(`Soal no. ${soalNumber}, opsi ke-${i + 1}: baris seharusnya berjenis "Jawaban", tapi ditemukan "${row[1] ? row[1].text : '(kosong)'}". Struktur tabel kemungkinan sudah diubah.`);
      }
      const isiOpsi = row[2] ? row[2].text.trim() : '';
      const isiHtml = row[2] ? row[2].html : '';
      const nilai = row[3] ? row[3].text.trim() : '';
      if (cellIsNonZero(nilai)) nonZeroCount++;
      opsi.push({ text: isiOpsi, html: isiHtml, nilai });
    });

    if (nonZeroCount !== 1) {
      errors.push(`Soal no. ${soalNumber}: kunci jawaban tidak valid — ditemukan ${nonZeroCount} opsi bernilai non-0 (harus tepat 1).`);
    }

    soalList.push({
      nomor: soalNumber,
      isi_text: soalIsi,
      isi_html: soalRow[2] ? soalRow[2].html : '',
      opsi
    });

    idx += 6;
    soalNumber++;
  }

  if (soalList.length === 0 && errors.length === 0) {
    errors.push('Tidak ada soal yang terbaca dari tabel.');
  }

  return {
    ok: errors.length === 0,
    errors,
    warnings,
    totalSoal: soalList.length,
    soalList
  };
}

module.exports = { validateSoalTable };
