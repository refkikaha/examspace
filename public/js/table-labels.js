// Isi data-label tiap sel dari teks header kolom, dipakai CSS untuk tampilan kartu di layar kecil.
document.addEventListener('DOMContentLoaded', function () {
  document.querySelectorAll('table.admin-table').forEach(function (table) {
    var heads = Array.from(table.querySelectorAll('thead th')).map(function (th) { return th.textContent.trim(); });
    table.querySelectorAll('tbody tr').forEach(function (tr) {
      Array.from(tr.children).forEach(function (td, i) {
        if (!td.hasAttribute('data-label') && heads[i]) td.setAttribute('data-label', heads[i]);
      });
    });
  });
});
