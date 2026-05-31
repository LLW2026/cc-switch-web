const express = require('express');
const router = express.Router();
const { loadConfig, addRemoteMachine, updateRemoteMachine, removeRemoteMachine } = require('../machines');
const { validateName } = require('../middleware');
const { exec } = require('../ssh');

// Detect remote machine OS via SSH
async function detectOS(machine) {
  if (machine.local) return 'linux';
  try {
    const result = await exec(machine, 'uname -s 2>/dev/null');
    if (result && result.trim() === 'Linux') return 'linux';
    return 'windows';
  } catch {
    return 'windows';
  }
}

// Machine list cache
let machineCache = null;
let machineCacheTime = 0;
const CACHE_TTL = 30000; // 30 seconds

function invalidateMachineCache() {
  machineCache = null;
  machineCacheTime = 0;
}

// Check all machines and update cache
async function refreshMachineStatus() {
  const machines = loadConfig();
  const results = await Promise.all(machines.map(async (m) => {
    try {
      await exec(m, 'echo ok');
      const machineOS = m.os || await detectOS(m);
      if (!m.os && !m.local && machineOS) {
        try { updateRemoteMachine(m.id, { os: machineOS }); } catch {}
      }
      return { id: m.id, name: m.name, host: m.host, port: m.port, user: m.user, authMethod: m.authMethod, keyPath: m.keyPath, local: !!m.local, online: true, os: machineOS };
    } catch {
      return { id: m.id, name: m.name, host: m.host, port: m.port, user: m.user, authMethod: m.authMethod, keyPath: m.keyPath, local: !!m.local, online: false, os: m.os || null };
    }
  }));
  machineCache = results;
  machineCacheTime = Date.now();
  return results;
}

// GET /api/machines — list all machines with connection status
router.get('/', async (req, res) => {
  const now = Date.now();
  const forceRefresh = req.query.refresh === 'true';

  // If cache is fresh and no forced refresh, return cached data
  if (machineCache && !forceRefresh && now - machineCacheTime < CACHE_TTL) {
    return res.json(machineCache);
  }

  // If cache exists, return it immediately and refresh in background
  if (machineCache && !forceRefresh) {
    res.json(machineCache);
    refreshMachineStatus().catch(() => {});
    return;
  }

  // No cache yet — wait for first fetch
  const results = await refreshMachineStatus();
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

  // Detect OS — reject Windows machines
  try {
    const os = await detectOS(machine);
    if (os === 'windows') {
      removeRemoteMachine(machine.id);
      return res.status(400).json({
        error: 'Windows 远程机器暂不支持',
        message: 'Only Linux remote machines are currently supported. Windows support is not yet available.',
      });
    }
    // Persist detected OS
    updateRemoteMachine(machine.id, { os });
  } catch {
    // SSH connection failed — keep the machine, user can retry health check later
  }

  invalidateMachineCache();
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
  invalidateMachineCache();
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
  invalidateMachineCache();
  res.json({ success: true });
});

module.exports = router;
