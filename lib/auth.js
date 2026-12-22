function requireLogin(req, res, next) {
  if (req.session && req.session.userId) return next();
  return res.redirect('/admin/login');
}

// Dipakai setelah requireLogin, buat batasi aksi tertentu (kelola user, ubah status, upload nilai) ke role tertentu
function requireRole(role) {
  return (req, res, next) => {
    if (req.session && req.session.role === role) return next();
    return res.status(403).send('Anda tidak punya akses ke halaman ini.');
  };
}

module.exports = { requireLogin, requireRole };
