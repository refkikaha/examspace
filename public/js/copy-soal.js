const btnCopy = document.getElementById('btn-copy-soal');
// Nyalin dari div tersembunyi (gambar base64 asli), BUKAN dari #soal-preview-content yang
// keliatan di layar — soalnya versi yang keliatan itu gambarnya cuma link ke server kita,
// gak bakal muncul kalau di-paste ke aplikasi lain kayak SIEXAM.
const previewEl = document.getElementById('soal-copy-source');

if (btnCopy && previewEl) {
  const originalLabel = btnCopy.textContent;

  btnCopy.addEventListener('click', () => {
    // Select seluruh isi div preview (persis kayak select manual + Ctrl+C),
    // biar struktur tabel-nya ikut ke-copy, bukan cuma teks polos.
    const range = document.createRange();
    range.selectNodeContents(previewEl);
    const selection = window.getSelection();
    selection.removeAllRanges();
    selection.addRange(range);

    let success = false;
    try {
      success = document.execCommand('copy');
    } catch (err) {
      success = false;
    }
    selection.removeAllRanges();

    if (success) {
      btnCopy.textContent = '✓ Tersalin!';
      btnCopy.classList.add('btn-copied');
    } else {
      btnCopy.textContent = '✗ Gagal, coba select manual';
    }
    setTimeout(() => {
      btnCopy.textContent = originalLabel;
      btnCopy.classList.remove('btn-copied');
    }, 2000);
  });
}
