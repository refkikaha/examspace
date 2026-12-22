require('dotenv').config();
const { getSetting } = require('./settings');

function isConfigured() {
  return Boolean(process.env.GDRIVE_WEBHOOK_URL && process.env.GDRIVE_WEBHOOK_SECRET);
}

async function callWebhook(payload, timeoutMs) {
  const res = await fetch(process.env.GDRIVE_WEBHOOK_URL, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ secret: process.env.GDRIVE_WEBHOOK_SECRET, ...payload }),
    signal: timeoutMs ? AbortSignal.timeout(timeoutMs) : undefined
  });
  const data = await res.json();
  if (!data.ok) {
    throw new Error(data.error || 'Respons webhook Google Drive tidak ok.');
  }
  return data;
}

/**
 * Kirim file asli (buffer) ke Google Drive lewat webhook Apps Script.
 * Folder tujuan diambil dari setting 'gdrive_folder_id' (diatur admin di /admin/settings),
 * sedangkan URL webhook + secret-nya di .env (jangan taruh di form admin, itu kredensial).
 * @returns {{url: string, fileId: string}}
 */
async function uploadOriginalDocx(buffer, fileName) {
  const folderId = getSetting('gdrive_folder_id', '');
  if (!folderId) {
    throw new Error('Folder ID Google Drive belum diatur di halaman Pengaturan.');
  }
  const data = await callWebhook({
    folderId,
    fileName,
    mimeType: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    base64Data: buffer.toString('base64')
  });
  return { url: data.url, fileId: data.fileId };
}

/**
 * Buang file arsip dari Google Drive (dipindah ke Trash Drive, bukan hapus permanen,
 * jadi masih bisa dipulihkan dari Trash dalam 30 hari kalau salah hapus).
 * folderId dikirim juga supaya Apps Script bisa verifikasi file itu beneran ada di
 * folder arsip SI-CBT sebelum dihapus (dulu pengamannya cek awalan nama file "CBT-",
 * tapi itu gak berlaku lagi sejak nama file diganti format "Jenis - Mata Kuliah - Tanggal").
 */
async function deleteFile(fileId, folderId) {
  return callWebhook({ action: 'delete', fileId, folderId }, 20000);
}

// Ambil file ID dari link Drive (buat data lama yang cuma punya URL, belum punya kolom file ID)
function extractFileId(url) {
  if (!url) return null;
  const m = url.match(/\/d\/([a-zA-Z0-9_-]+)/) || url.match(/[?&]id=([a-zA-Z0-9_-]+)/);
  return m ? m[1] : null;
}

module.exports = { isConfigured, uploadOriginalDocx, deleteFile, extractFileId };
