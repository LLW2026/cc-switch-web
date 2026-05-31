const express = require('express');
const router = express.Router();
const { loadConfig, addRemoteMachine, updateRemoteMachine, removeRemoteMachine } = require('../machines');
const { exec } = require('../ssh');
const { validateName } = require('../middleware');

// GET /api/machines — list all machines with connection status
router.get('/', async (req, res) => {
  const machines = loadConfig();
  const results = await Promise.all(machines.map(async (m) => {
    try {
      await exec(m, 'echo ok');
      return { id: m.id, name: m.name, host: m.host, port: m.port, user: m.user, authMethod: m.authMethod, keyPath: m.keyPath, local: !!m.local, online: true };
    } catch {
      return { id: m.id, name: m.name, host: m.host, port: m.port, user: m.user, authMethod: m.authMethod, keyPath: m.keyPath, local: !!m.local, online: false };
    }
  }));
  res.json(results);
});

// POST /api/machines — add a remote machine
router.post('/', async (req, res) => {
  const { host, name, port, user, authMethod, password, keyPath } = req.body;
  if (!host || typeof host !== 'string' || !host.trim()) {
    return res.status(400).json({ error: 'Host is required' });
  }

  const machine = addRemoteMachine({
    host: host.trim(),
    name: name || undefined,
    port: port || undefined,
    user: user || undefined,
    authMethod: authMethod || 'auto',
    password: password || undefined,
    keyPath: keyPath || undefined,
  });

  const { password: _, keyPath: __, keyContent: ___, ...safe } = machine;
  res.status(201).json(safe);
});

// GET /api/machines/:id/health — health check
router.get('/:id/health', validateName, async (req, res) => {
  const machines = loadConfig();
  const machine = machines.find((m) => m.id === req.params.id);
  if (!machine) {
    return res.status(404).json({ error: 'Machine not found' });
  }
  try {
    await exec(machine, 'echo ok');
    res.json({ online: true });
  } catch {
    res.json({ online: false });
  }
});

// PUT /api/machines/:id — update a remote machine
router.put('/:id', validateName, (req, res) => {
  if (req.params.id === 'local') {
    return res.status(400).json({ error: 'Cannot modify local machine' });
  }
  const machine = updateRemoteMachine(req.params.id, req.body);
  if (!machine) {
    return res.status(404).json({ error: 'Machine not found' });
  }
  const { password: _, keyPath: __, keyContent: ___, ...safe } = machine;
  res.json(safe);
});

// DELETE /api/machines/:id — remove a remote machine
router.delete('/:id', validateName, (req, res) => {
  if (req.params.id === 'local') {
    return res.status(400).json({ error: 'Cannot delete local machine' });
  }
  const removed = removeRemoteMachine(req.params.id);
  if (!removed) {
    return res.status(404).json({ error: 'Machine not found' });
  }
  res.json({ success: true });
});

module.exports = router;
