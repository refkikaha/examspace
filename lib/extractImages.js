const cheerio = require('cheerio');
const crypto = require('crypto');

/**
 * Ambil semua <img src="data:...;base64,..."> di dalam HTML soal,
 * ganti src jadi placeholder "cid:<id>", kembalikan HTML bersih + daftar buffer gambar.
 * Ini dijalankan sebelum simpan ke DB, biar kolom TEXT gak bengkak base64.
 */
function extractImagesFromHtml(html) {
  if (!html) return { cleanHtml: html, images: [] };
  const $ = cheerio.load(html, null, false);
  const images = [];

  $('img').each((_, el) => {
    const src = $(el).attr('src') || '';
    const match = src.match(/^data:(image\/\w+);base64,(.+)$/);
    if (!match) return;
    const mime = match[1];
    const ext = mime.split('/')[1] || 'png';
    const buffer = Buffer.from(match[2], 'base64');
    const id = crypto.randomUUID();
    const fileName = `${id}.${ext}`;
    images.push({ id, fileName, buffer, mime });
    $(el).attr('src', `cid:${id}`).attr('data-filename', fileName);
  });

  return { cleanHtml: $.html(), images };
}

module.exports = { extractImagesFromHtml };
