const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

// --- Bearer Token Authentication ---
function authMiddleware(req, res, next) {
  const token = process.env.CC_TOKEN;
  if (!token) return next(); // No token configured = open access (dev mode)

  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    return res.status(401).json({ error: 'Unauthorized' });
  }

  // Hash both values to normalize length before constant-time comparison.
  // This avoids both the timingSafeEqual length-throw and the length side-channel.
  const providedHash = crypto.createHash('sha256').update(authHeader.slice(7)).digest();
  const expectedHash = crypto.createHash('sha256').update(token).digest();
  if (!crypto.timingSafeEqual(providedHash, expectedHash)) {
    return res.status(401).json({ error: 'Unauthorized' });
  }
  next();
}

// --- Parameter validation (anti command injection) ---
// Works as both route middleware and router.param callback
function validateName(req, res, next) {
  // When used with router.param, check the specific param
  // When used as route middleware, check all relevant params
  const params = req.params;
  for (const key of Object.keys(params)) {
    const val = params[key];
    if (val && !/^[a-zA-Z0-9_.-]+$/.test(val)) {
      return res.status(400).json({ error: `Invalid parameter: ${key}` });
    }
  }
  next();
}

// --- Path traversal check for claudeDir ---
function validateClaudeDir(dir) {
  if (!dir || typeof dir !== 'string') return false;
  // Must be an absolute path, no .. segments
  if (!path.isAbsolute(dir)) return false;
  if (dir.includes('..')) return false;
  return true;
}

// --- Shell argument escaping ---
// Escapes a string for safe use inside single-quoted shell arguments.
// Example: "it's" -> "'it'\''s'"
function shellEscape(s) {
  if (typeof s !== 'string') return '';
  return s.replace(/'/g, "'\\''");
}

// --- Request logging ---
function requestLogger(req, res, next) {
  const start = Date.now();
  const { method, url } = req;
  res.on('finish', () => {
    const duration = Date.now() - start;
    const status = res.statusCode;
    const logLine = `${new Date().toISOString()} ${method} ${url} ${status} ${duration}ms`;
    // Log non-GET or error responses
    if (method !== 'GET' || status >= 400) {
      console.log(logLine);
    }
  });
  next();
}

// --- Startup security warnings ---
function printSecurityWarnings() {
  if (!process.env.CC_TOKEN) {
    console.warn('');
    console.warn('  ⚠️  WARNING: CC_TOKEN is not set. API authentication is DISABLED.');
    console.warn('     Set CC_TOKEN environment variable to enable Bearer token auth.');
    console.warn('');
  }
  if (!process.env.CC_ORIGIN) {
    console.warn('  ⚠️  WARNING: CC_ORIGIN is not set. CORS allows ALL origins.');
    console.warn('     Set CC_ORIGIN to restrict allowed origins.');
    console.warn('');
  }
}

module.exports = { authMiddleware, validateName, validateClaudeDir, shellEscape, requestLogger, printSecurityWarnings };
