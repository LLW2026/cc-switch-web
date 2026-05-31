const express = require('express');
const cors = require('cors');
const path = require('path');
const fs = require('fs');
const { getConfig, cleanupTmpFiles } = require('./machines');
const { authMiddleware, requestLogger, printSecurityWarnings } = require('./middleware');

// Cleanup stale tmp files from previous runs
cleanupTmpFiles();

// Ensure data directory exists
const dataDir = path.join(__dirname, '..', 'data');
if (!fs.existsSync(dataDir)) {
  fs.mkdirSync(dataDir, { recursive: true });
}

const config = getConfig();
const app = express();
const PORT = config.port || 9100;

// CORS — restrict origin if configured
const allowedOrigin = process.env.CC_ORIGIN;
app.use(cors(allowedOrigin ? { origin: allowedOrigin } : undefined));

app.use(express.json({ limit: '10mb' }));
app.use(requestLogger);

// Serve static frontend build
app.use(express.static(path.join(__dirname, '../client/dist')));

// Health check (no auth required)
app.get('/api/health', (req, res) => {
  res.json({ status: 'ok', uptime: process.uptime(), version: require('../package.json').version });
});

// App config endpoint (no auth required)
app.get('/api/config', (req, res) => {
  res.json({
    docker: config.docker || false,
    version: require('../package.json').version,
  });
});

// Auth middleware for all other API routes
app.use('/api/machines', authMiddleware);

// API routes
app.use('/api/machines', require('./routes/machines'));
app.use('/api/machines', require('./routes/profiles'));
app.use('/api/machines', require('./routes/switch'));
app.use('/api/machines', require('./routes/resources'));

// 404 for unmatched API routes
app.use('/api', (req, res) => {
  res.status(404).json({ error: 'Not found' });
});

// SPA fallback
app.get('*', (req, res) => {
  res.sendFile(path.join(__dirname, '../client/dist/index.html'));
});

app.listen(PORT, '0.0.0.0', () => {
  console.log(`CC-Switch Web running at http://0.0.0.0:${PORT}`);
  console.log(`  Mode: ${config.docker ? 'Docker (remote only)' : 'Local-First'}`);
  console.log(`  Auth: ${process.env.CC_TOKEN ? 'Enabled (CC_TOKEN set)' : 'Disabled (no CC_TOKEN)'}`);
  printSecurityWarnings();
});
