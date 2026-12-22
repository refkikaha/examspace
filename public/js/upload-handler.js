const fileInput = document.getElementById('soal_docx_input');
const statusBox = document.getElementById('validasi-status');
const btnSubmit = document.getElementById('btn-submit');

fileInput.addEventListener('change', async () => {
  if (!fileInput.files.length) {
    btnSubmit.disabled = true;
    return;
  }
  const file = fileInput.files[0];

  if (!file.name.toLowerCase().endsWith('.docx')) {
    statusBox.className = 'validasi-status error';
    statusBox.textContent = 'File harus berformat .docx (bukan .doc, .pdf, atau lainnya).';
    btnSubmit.disabled = true;
    return;
  }

  await runValidation(file);
});

async function runValidation(file) {
  statusBox.className = 'validasi-status loading';
  statusBox.textContent = 'Memvalidasi format soal...';
  btnSubmit.disabled = true;

  const formData = new FormData();
  formData.append('soal_docx', file);

  try {
    const res = await fetch('/api/validate-preview', { method: 'POST', body: formData });
    const data = await res.json();

    if (data.ok) {
      statusBox.className = 'validasi-status ok';
      statusBox.textContent = `✓ Format valid — ${data.totalSoal} soal terdeteksi.`;
      btnSubmit.disabled = false;
    } else {
      statusBox.className = 'validasi-status error';
      statusBox.innerHTML = '✗ Format tidak sesuai template:<ul>' +
        data.errors.map((e) => `<li>${e}</li>`).join('') + '</ul>' +
        'Perbaiki di file Word Anda, lalu upload ulang.';
      btnSubmit.disabled = true;
    }
  } catch (err) {
    statusBox.className = 'validasi-status error';
    statusBox.textContent = 'Gagal menghubungi server validasi. Coba lagi.';
    btnSubmit.disabled = true;
  }
}

document.getElementById('form-pengajuan').addEventListener('submit', (e) => {
  if (btnSubmit.disabled) {
    e.preventDefault();
    alert('File soal belum valid. Perbaiki dulu sebelum mengirim.');
  }
});
