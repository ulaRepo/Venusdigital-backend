const jwt = require('jsonwebtoken');
const User = require('../models/user.model');
const { roles } = require('./constants');

const JWT_SECRET = process.env.JWT_SECRET || (process.env.NODE_ENV === 'production' ? null : 'development-only-jwt-secret-change-me');
if (!JWT_SECRET) {
  throw new Error('JWT_SECRET must be set in production');
}

// Auth is JWT-only (not express-session for login/register).
const maxAge = 14 * 24 * 60 * 60;
const maxAgeRemember = 30 * 24 * 60 * 60;

function createToken(id, options = {}) {
  const remember = !!(options && options.remember);
  const expiresIn = remember ? maxAgeRemember : maxAge;
  return jwt.sign({ id: String(id) }, JWT_SECRET, { expiresIn });
}

function getTokenFromReq(req) {
  // Prefer Authorization Bearer first.
  // iOS Safari often blocks cross-site cookies; Android may still send the jwt cookie.
  // Admin "login as user" updates localStorage token, so Bearer is the source of truth after that.
  const header = req.headers.authorization || req.headers.Authorization || '';
  if (typeof header === 'string' && header.startsWith('Bearer ')) {
    const t = header.slice(7).trim();
    if (t) return t;
  }
  const cookieToken = req.cookies && req.cookies.jwt;
  if (cookieToken) return cookieToken;
  return null;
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

function requireAdmin(req, res, next) {
  if (!req.user || req.user.role !== roles.admin) {
    return res.status(403).json({ error: 'Not authorized', success: false, message: 'Not authorized' });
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

module.exports = { requireAuth, requireAdmin, checkUser, createToken, maxAge, maxAgeRemember, JWT_SECRET, getTokenFromReq };
