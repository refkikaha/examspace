const cheerio = require('cheerio');

/**
 * Pecah HTML hasil convert docx jadi dua bagian buat preview/download:
 *  - deskripsiHtml : semua isi di ATAS tabel (kop institusi, prodi, mata kuliah, catatan, dst)
 *  - tabelHtml     : tabel soal yang HANYA berisi header + soal yang terisi
 *                    (template punya 100 slot; kalau cuma 25 terisi, yang tampil 25 saja)
 * Definisi "terisi" sama dengan validator: kolom Isi pada baris Soal tidak kosong.
 */
function splitSoalPreview(html) {
  const fallback = { deskripsiHtml: '', tabelHtml: html || '', jumlahTerisi: 0 };
  if (!html) return fallback;

  const $ = cheerio.load(html, null, false);
  const $table = $('table').first();
  if (!$table.length) return fallback;

  const $ancestors = $table.parents();
  const $top = $ancestors.length ? $ancestors.last() : $table;
  const deskripsiHtml = $top.prevAll().toArray().reverse().map((el) => $.html(el)).join('');

  const rows = $table.find('tr').toArray();
  const cell = (tr, i) => $(tr).children('td,th').eq(i);
  const start = rows.findIndex((tr) => cell(tr, 0).text().trim() === '1');
  if (start === -1) {
    return { deskripsiHtml, tabelHtml: $.html($table), jumlahTerisi: 0 };
  }

  const selected = rows.slice(0, start); // baris header
  let jumlahTerisi = 0;
  for (let i = start; i < rows.length; i += 6) {
    if (cell(rows[i], 2).text().trim() === '') break; // slot kosong -> sisanya diabaikan
    selected.push(...rows.slice(i, i + 6));
    jumlahTerisi++;
  }

  const tabelHtml = '<table>' + selected.map((tr) => $.html(tr)).join('') + '</table>';
  return { deskripsiHtml, tabelHtml, jumlahTerisi };
}

module.exports = { splitSoalPreview };
