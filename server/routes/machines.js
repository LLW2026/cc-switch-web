const express = require('express');
const router = express.Router();
const { loadConfig } = require('../machines');
const { exec } = require('../ssh');

// GET /api/machines — list all machines with connection status
router.get('/', async (req, res) => {
  const machines = loadConfig();
  const results = await Promise.all(machines.map(async (m) => {
    try {
      await exec(m, 'echo ok');
      return { id: m.id, name: m.name, host: m.host, online: true };
    } catch {
      return { id: m.id, name: m.name, host: m.host, online: false };
    }
  }));
  res.json(results);
});

module.exports = router;
