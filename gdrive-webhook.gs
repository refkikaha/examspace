/**
 * Web App endpoint buat aplikasi SI-CBT: simpan file soal (.docx asli) ke Google Drive,
 * dan buang file itu lagi (ke Trash) kalau pengajuannya dihapus dari panel admin.
 *
 * CARA PASANG / UPDATE:
 * 1. Buka project Apps Script yang sudah ada (https://script.google.com)
 * 2. Ganti seluruh isi dengan kode ini, lalu isi lagi SECRET di bawah
 *    (HARUS SAMA PERSIS dengan GDRIVE_WEBHOOK_SECRET di .env server CBT)
 * 3. Deploy -> Manage deployments -> ikon pensil -> Version: "New version" -> Deploy
 *    (wajib deploy versi baru, kalau tidak URL /exec masih menjalankan kode lama)
 * 4. Kalau pertama kali: tipe "Web app", Execute as: Me, Who has access: Anyone,
 *    lalu copy URL /exec jadi GDRIVE_WEBHOOK_URL di .env
 *
 * Catatan: setelah update ini muncul prompt izin baru dari Google — approve saja
 * (izin ke Drive sudah ada sebelumnya; ini cuma konfirmasi ulang untuk versi baru).
 */

var SECRET = 'GANTI_DENGAN_SECRET_KAMU_YANG_SAMA_DENGAN_.ENV';

function doPost(e) {
  try {
    var data = JSON.parse(e.postData.contents);

    if (data.secret !== SECRET) {
      return jsonResponse({ ok: false, error: 'Unauthorized (secret tidak cocok)' });
    }

    if (data.action === 'delete') {
      return handleDelete(data);
    }
    return handleUpload(data);
  } catch (err) {
    return jsonResponse({ ok: false, error: err.message });
  }
}

function handleUpload(data) {
  if (!data.folderId) {
    return jsonResponse({ ok: false, error: 'folderId kosong' });
  }
  var folder = DriveApp.getFolderById(data.folderId);
  var decoded = Utilities.base64Decode(data.base64Data);
  var blob = Utilities.newBlob(decoded, data.mimeType, data.fileName);
  var file = folder.createFile(blob);

  return jsonResponse({
    ok: true,
    fileId: file.getId(),
    url: file.getUrl()
  });
}

function handleDelete(data) {
  if (!data.fileId) {
    return jsonResponse({ ok: false, error: 'fileId kosong' });
  }

  var file;
  try {
    file = DriveApp.getFileById(data.fileId);
  } catch (err) {
    // File sudah tidak ada / sudah dihapus manual -> anggap beres
    return jsonResponse({ ok: true, alreadyGone: true });
  }

  // Pengaman: webhook ini cuma boleh membuang file yang beneran ada di folder arsip SI-CBT
  // (folderId dikirim dari server), supaya kalau secret bocor pun tidak bisa dipakai
  // menghapus file lain di Drive. (Dulu pengamannya cek nama file diawali "CBT-", tapi
  // nama file sekarang formatnya "Jenis Ujian - Mata Kuliah - Tanggal.docx", jadi diganti
  // cek folder, yang lebih akurat.)
  if (data.folderId) {
    var parents = file.getParents();
    var adaDiFolder = false;
    while (parents.hasNext()) {
      if (parents.next().getId() === data.folderId) { adaDiFolder = true; break; }
    }
    if (!adaDiFolder) {
      return jsonResponse({ ok: false, error: 'Ditolak: file tidak ada di folder arsip SI-CBT yang diharapkan' });
    }
  }

  file.setTrashed(true); // ke Trash (bisa dipulihkan 30 hari), bukan hapus permanen
  return jsonResponse({ ok: true });
}

function jsonResponse(obj) {
  return ContentService
    .createTextOutput(JSON.stringify(obj))
    .setMimeType(ContentService.MimeType.JSON);
}
