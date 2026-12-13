const jwt = require('jsonwebtoken');

const verifyToken = (req, res, next) => {
  const token = req.headers['authorization']?.split(' ')[1];
  if (!token) return res.status(403).json({ success: false, message: 'Akses ditolak, token tidak ada', data: null });

  try {
    const decoded = jwt.verify(token, process.env.JWT_SECRET);
    req.user = decoded;
    next();
  } catch (error) {
    res.status(401).json({ success: false, message: 'Token tidak valid', data: null });
  }
};

const requireAdmin = (req, res, next) => {
  if (req.user.role !== 'admin') {
    return res.status(403).json({ success: false, message: 'Membutuhkan hak akses admin utama', data: null });
  }
  next();
};

const requireStudioAdmin = (req, res, next) => {
  if (req.user.role === 'admin') {
    return next();
  }
  if (req.user.role === 'studio_admin' && req.user.studio_id) {
    return next();
  }
  return res.status(403).json({ success: false, message: 'Membutuhkan hak akses admin studio', data: null });
};

module.exports = { verifyToken, requireAdmin, requireStudioAdmin };
