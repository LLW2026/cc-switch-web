const fs = require('fs');
const path = require('path');

// --- Bearer Token Authentication ---
function authMiddleware(req, res, next) {
  const token = process.env.CC_TOKEN;
  if (!token) return next(); // No token configured = open access (dev mode)

  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    return res.status(401).json({ error: 'Unauthorized' });
  }
  if (authHeader.slice(7) !== token) {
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

module.exports = { authMiddleware, validateName, validateClaudeDir, requestLogger };
