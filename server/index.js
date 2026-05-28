const express = require('express');
const cors = require('cors');
const path = require('path');
const { getConfig } = require('./machines');

const config = getConfig();
const app = express();
const PORT = config.port || 9100;

app.use(cors());
app.use(express.json({ limit: '10mb' }));

// Serve static frontend build
app.use(express.static(path.join(__dirname, '../client/dist')));

// API routes
app.use('/api/machines', require('./routes/machines'));
app.use('/api/machines', require('./routes/profiles'));
app.use('/api/machines', require('./routes/switch'));
app.use('/api/machines', require('./routes/resources'));

// SPA fallback
app.get('*', (req, res) => {
  if (!req.path.startsWith('/api')) {
    res.sendFile(path.join(__dirname, '../client/dist/index.html'));
  }
});

app.listen(PORT, '0.0.0.0', () => {
  console.log(`CC-Switch Web running at http://0.0.0.0:${PORT}`);
});
