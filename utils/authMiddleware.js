const jwt = require('jsonwebtoken');
const User = require('../models/user.model');

// Project-2 style secret
const JWT_SECRET = process.env.JWT_SECRET || 'piuscandothis';
const ADMIN_EMAIL = String(process.env.ADMIN_EMAIL || '').toLowerCase().trim();

const maxAge = 3 * 24 * 60 * 60;
const maxAgeRemember = 30 * 24 * 60 * 60;

function createToken(id, options = {}) {
  const remember = !!(options && options.remember);
  const expiresIn = remember ? maxAgeRemember : maxAge;
  return jwt.sign({ id: String(id) }, JWT_SECRET, { expiresIn });
}

function getTokenFromReq(req) {
  const cookieToken = req.cookies && req.cookies.jwt;
  if (cookieToken) return cookieToken;
  const header = req.headers.authorization || req.headers.Authorization || '';
  if (typeof header === 'string' && header.startsWith('Bearer ')) {
    const t = header.slice(7).trim();
    if (t) return t;
  }
  return null;
}

function userIsAdmin(user) {
  if (!user) return false;
  if (user.isAdmin === true) return true;
  if (String(user.role || '').toUpperCase() === 'ADMIN') return true;
  if (ADMIN_EMAIL && String(user.email || '').toLowerCase().trim() === ADMIN_EMAIL) return true;
  return false;
}

async function findUserFromToken(token) {
  const decoded = jwt.verify(token, JWT_SECRET);
  const user = await User.findById(decoded.id).select('-password -resetPasswordToken -resetPasswordExpires');
  if (!user) return null;
  if (user.tokensInvalidBefore && decoded.iat) {
    const invalidBeforeMs = new Date(user.tokensInvalidBefore).getTime();
    if (Number.isFinite(invalidBeforeMs) && (decoded.iat * 1000) < invalidBeforeMs) {
      const err = new Error('Token invalidated');
      err.name = 'TokenInvalidatedError';
      throw err;
    }
  }
  return user;
}

async function requireAuth(req, res, next) {
  const token = getTokenFromReq(req);
  if (!token) {
    return res.status(401).json({ error: 'Not authenticated', success: false, message: 'Unauthorized. Please login.' });
  }
  try {
    const user = await findUserFromToken(token);
    if (!user) {
      return res.status(401).json({ error: 'User not found', success: false, message: 'User not found.' });
    }
    if (user.status === 'blocked') {
      return res.status(403).json({ error: 'Account blocked', success: false, message: 'Your account has been blocked. Please contact support.' });
    }
    req.user = user;
    res.locals.user = user;
    return next();
  } catch (error) {
    return res.status(401).json({ error: 'Invalid or expired token', success: false, message: 'Invalid or expired token.' });
  }
}

/**
 * Admin access without a multi-role system:
 * - isAdmin flag on the user, OR
 * - primary ADMIN_EMAIL from env
 * No bounce for valid sessions.
 */
function requireAdmin(req, res, next) {
  if (!req.user) {
    return res.status(403).json({ error: 'Not authorized', success: false, message: 'Not authorized' });
  }
  if (!userIsAdmin(req.user)) {
    return res.status(403).json({ error: 'Not authorized', success: false, message: 'Admin access required' });
  }
  return next();
}

async function checkUser(req, res, next) {
  const token = getTokenFromReq(req);
  if (!token) {
    res.locals.user = null;
    return next();
  }
  try {
    const user = await findUserFromToken(token);
    res.locals.user = user || null;
    if (user) req.user = user;
  } catch (_) {
    res.locals.user = null;
  }
  return next();
}

module.exports = {
  requireAuth,
  requireAdmin,
  checkUser,
  createToken,
  maxAge,
  maxAgeRemember,
  JWT_SECRET,
  getTokenFromReq,
  userIsAdmin,
  ADMIN_EMAIL,
};
