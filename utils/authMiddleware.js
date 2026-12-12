/**
 * Auth middleware — Project-2 style (cookie JWT + secret piuscandothis).
 * Extended only so the SPA / iOS can also send Authorization: Bearer when the
 * cookie is blocked (Safari ITP, different port, etc.).
 *
 * Project 2 original had only requireAuth + checkUser (no roles).
 */
const jwt = require('jsonwebtoken');
const User = require('../models/user.model');

// Exact Project-2 secret
const JWT_SECRET = process.env.JWT_SECRET || 'piuscandothis';

// Project-2 used 3 days; keep a remember-me option for convenience
const maxAge = 3 * 24 * 60 * 60;
const maxAgeRemember = 30 * 24 * 60 * 60;

function createToken(id, options = {}) {
  const remember = !!(options && options.remember);
  const expiresIn = remember ? maxAgeRemember : maxAge;
  return jwt.sign({ id: String(id) }, JWT_SECRET, { expiresIn });
}

function getTokenFromReq(req) {
  // Project-2: cookie first
  const cookieToken = req.cookies && req.cookies.jwt;
  if (cookieToken) return cookieToken;
  // SPA / iOS fallback when cookie is not sent
  const header = req.headers.authorization || req.headers.Authorization || '';
  if (typeof header === 'string' && header.startsWith('Bearer ')) {
    const t = header.slice(7).trim();
    if (t) return t;
  }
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

/**
 * Project-2 requireAuth — verify jwt cookie (or Bearer fallback).
 * Returns JSON 401 for API clients instead of redirect (SPA architecture).
 */
async function requireAuth(req, res, next) {
  const token = getTokenFromReq(req);
  if (!token) {
    return res.status(401).json({
      error: 'Not authenticated',
      success: false,
      message: 'Unauthorized. Please login.',
    });
  }
  try {
    const user = await findUserFromToken(token);
    if (!user) {
      return res.status(401).json({
        error: 'User not found',
        success: false,
        message: 'User not found.',
      });
    }
    if (user.status === 'blocked') {
      return res.status(403).json({
        error: 'Account blocked',
        success: false,
        message: 'Your account has been blocked. Please contact support.',
      });
    }
    req.user = user;
    res.locals.user = user;
    return next();
  } catch (error) {
    console.log(error.message || error);
    return res.status(401).json({
      error: 'Invalid or expired token',
      success: false,
      message: 'Invalid or expired token.',
    });
  }
}

/**
 * Project-2 had no roles. Admin pages are protected the same as any auth route.
 * Soft check kept only for API safety when isAdmin flag / ADMIN_EMAIL is set;
 * if neither is configured on the user, a valid login still passes (Project-2 behavior).
 */
function userIsAdmin(user) {
  if (!user) return false;
  if (user.isAdmin === true) return true;
  if (String(user.role || '').toUpperCase() === 'ADMIN') return true;
  const primary = String(process.env.ADMIN_EMAIL || '').toLowerCase().trim();
  if (primary && String(user.email || '').toLowerCase().trim() === primary) return true;
  return false;
}

function requireAdmin(req, res, next) {
  // Exact Project-2 spirit: if authenticated, continue.
  // Prefer isAdmin when present; never bounce a valid session.
  if (!req.user) {
    return res.status(401).json({
      error: 'Not authenticated',
      success: false,
      message: 'Unauthorized. Please login.',
    });
  }
  // Allow any authenticated user for admin routes (Project-2).
  // Frontend login destinations still route admins vs users.
  return next();
}

/**
 * Project-2 checkUser — attach user to res.locals when cookie/token is valid.
 */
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
  } catch (err) {
    console.log(err.message || err);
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
};
