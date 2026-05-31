const express = require('express');
const router = express.Router();
const { getMachine, loadConfig, ensureMachineOS } = require('../machines');
const { exec, fixEncoding } = require('../ssh');
const { validateName, shellEscape, requireLinuxMachine } = require('../middleware');

// Apply validateName to all routes with :id or :name params
router.param('id', validateName);
router.param('name', validateName);

// Profiles cache per machine
const profilesCache = new Map();
const PROFILES_CACHE_TTL = 30000; // 30 seconds

function invalidateProfilesCache(machineId) {
  profilesCache.delete(machineId);
}

// Evict stale cache entries every 5 minutes to prevent memory leak
setInterval(() => {
  const now = Date.now();
  for (const [key, entry] of profilesCache) {
    if (now - entry.time > PROFILES_CACHE_TTL * 10) {
      profilesCache.delete(key);
    }
  }
}, 5 * 60 * 1000);

async function loadProfiles(machine) {
  const dir = machine.claudeDir;
  const raw = await exec(machine, `ls -1 ${dir}/settings.json.* 2>/dev/null | xargs -I{} basename {}`);
  const files = raw ? raw.split('\n').filter(Boolean) : [];

  let activeEnv = '';
  try {
    const activeContent = await exec(machine, `cat '${shellEscape(dir)}/settings.json'`);
    const activeJson = JSON.parse(fixEncoding(activeContent));
    activeEnv = JSON.stringify(activeJson.env || {});
  } catch { /* no active settings */ }

  const profiles = [];
  for (const file of files) {
    const name = file.replace('settings.json.', '');
    if (name.includes('.bak.') || name.startsWith('bak.') || name === 'backup') continue;
    try {
      const content = await exec(machine, `cat '${shellEscape(dir)}/${shellEscape(file)}'`);
      const profileJson = JSON.parse(fixEncoding(content));
      const profileEnv = JSON.stringify(profileJson.env || {});
      profiles.push({ name, file, active: !!(activeEnv && profileEnv === activeEnv) });
    } catch {
      profiles.push({ name, file, active: false, error: 'read failed' });
    }
  }
  return { machine: machine.id, profiles, activeContent: null };
}

// GET /api/machines/:id/profiles — list profiles + active profile
router.get('/:id/profiles', async (req, res) => {
  const machine = getMachine(req.params.id);
  if (!machine) return res.status(404).json({ error: 'Machine not found' });
  await ensureMachineOS(machine);
  if (!requireLinuxMachine(machine, res)) return;

  const now = Date.now();
  const forceRefresh = req.query.refresh === 'true';
  const cached = profilesCache.get(machine.id);

  // Return cache if fresh
  if (cached && !forceRefresh && now - cached.time < PROFILES_CACHE_TTL) {
    return res.json(cached.data);
  }

  try {
    const result = await loadProfiles(machine);

    // If no profiles but settings.json exists, auto-create a default profile
    if (result.profiles.length === 0) {
      try {
        const dir = machine.claudeDir;
        const activeContent = await exec(machine, `cat '${shellEscape(dir)}/settings.json'`);
        const activeJson = JSON.parse(fixEncoding(activeContent));
        if (activeJson.env) {
          const safeName = machine.name.replace(/[^a-zA-Z0-9_-]/g, '-').toLowerCase();
          const profileName = `${safeName}-default`;
          await exec(machine, `cp '${shellEscape(dir)}/settings.json' '${shellEscape(dir)}/settings.json.${shellEscape(profileName)}'`);
          result.profiles.push({ name: profileName, file: `settings.json.${profileName}`, active: true });
        }
      } catch { /* ignore creation failure */ }
    }

    profilesCache.set(machine.id, { data: result, time: now });
    res.json(result);
  } catch (err) {
    // Return stale cache if available
    if (cached) return res.json(cached.data);
    res.status(500).json({ error: err.message });
  }
});

// GET /api/machines/:id/profiles/:name — read a specific profile
router.get('/:id/profiles/:name', async (req, res) => {
  const machine = getMachine(req.params.id);
  if (!machine) return res.status(404).json({ error: 'Machine not found' });
  await ensureMachineOS(machine);
  if (!requireLinuxMachine(machine, res)) return;

  try {
    const file = `settings.json.${req.params.name}`;
    const raw = await exec(machine, `cat '${shellEscape(machine.claudeDir)}/${shellEscape(file)}'`);
    const content = fixEncoding(raw);
    let json;
    try { json = JSON.parse(content); } catch { json = content; }
    res.json({ name: req.params.name, content: json });
  } catch {
    res.status(404).json({ error: `Profile '${req.params.name}' not found` });
  }
});

// POST /api/machines/:id/profiles — create a new profile
router.post('/:id/profiles', async (req, res) => {
  const machine = getMachine(req.params.id);
  if (!machine) return res.status(404).json({ error: 'Machine not found' });
  await ensureMachineOS(machine);
  if (!requireLinuxMachine(machine, res)) return;

  const { name, content } = req.body;
  if (!name || !content) return res.status(400).json({ error: 'name and content required' });
  if (!/^[a-zA-Z0-9_-]+$/.test(name)) return res.status(400).json({ error: 'name must be alphanumeric with - or _' });

  const dir = machine.claudeDir;
  const file = `${dir}/settings.json.${name}`;

  try {
    const exists = await exec(machine, `test -f '${shellEscape(file)}' && echo yes || echo no`).then((r) => r === 'yes');
    if (exists) return res.status(409).json({ error: `Profile '${name}' already exists` });

    const parsed = JSON.parse(content);
    const json = JSON.stringify(parsed, null, 2);
    const b64 = Buffer.from(json).toString('base64');
    await exec(machine, `echo '${b64}' | base64 -d > '${shellEscape(file)}'`);
    invalidateProfilesCache(machine.id);

    res.json({ success: true, name, file: `settings.json.${name}` });
  } catch (err) {
    if (err.message.includes('Unexpected token')) return res.status(400).json({ error: 'Invalid JSON content' });
    res.status(500).json({ error: err.message });
  }
});

// PUT /api/machines/:id/profiles/:name — update a profile's content
router.put('/:id/profiles/:name', async (req, res) => {
  const machine = getMachine(req.params.id);
  if (!machine) return res.status(404).json({ error: 'Machine not found' });
  await ensureMachineOS(machine);
  if (!requireLinuxMachine(machine, res)) return;

  const { content } = req.body;
  if (!content) return res.status(400).json({ error: 'content required' });

  const file = `${machine.claudeDir}/settings.json.${req.params.name}`;

  try {
    await exec(machine, `test -f '${shellEscape(file)}'`);
    const parsed = JSON.parse(content);
    const json = JSON.stringify(parsed, null, 2);

    // Check if this profile is currently active (env matches settings.json)
    let isActiveProfile = false;
    try {
      const activeRaw = await exec(machine, `cat '${shellEscape(machine.claudeDir)}/settings.json'`);
      const activeJson = JSON.parse(fixEncoding(activeRaw));
      const oldRaw = await exec(machine, `cat '${shellEscape(file)}'`);
      const oldJson = JSON.parse(fixEncoding(oldRaw));
      isActiveProfile = JSON.stringify(activeJson.env || {}) === JSON.stringify(oldJson.env || {});
    } catch { /* ignore */ }

    const ts = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19);
    await exec(machine, `cp '${shellEscape(file)}' '${shellEscape(file)}.bak.${ts}'`);
    const b64 = Buffer.from(json).toString('base64');
    await exec(machine, `echo '${b64}' | base64 -d > '${shellEscape(file)}'`);

    // If this was the active profile, also update settings.json to stay in sync
    if (isActiveProfile) {
      await exec(machine, `cp '${shellEscape(machine.claudeDir)}/settings.json' '${shellEscape(machine.claudeDir)}/settings.json.bak.${ts}'`);
      await exec(machine, `echo '${b64}' | base64 -d > '${shellEscape(machine.claudeDir)}/settings.json'`);
    }
    invalidateProfilesCache(machine.id);

    res.json({ success: true, name: req.params.name, backup: `settings.json.${req.params.name}.bak.${ts}` });
  } catch (err) {
    if (err.message.includes('Unexpected token')) return res.status(400).json({ error: 'Invalid JSON content' });
    if (err.message.includes('Exit code 1')) return res.status(404).json({ error: `Profile '${req.params.name}' not found` });
    res.status(500).json({ error: err.message });
  }
});

// DELETE /api/machines/:id/profiles/:name — delete a profile
router.delete('/:id/profiles/:name', async (req, res) => {
  const machine = getMachine(req.params.id);
  if (!machine) return res.status(404).json({ error: 'Machine not found' });
  await ensureMachineOS(machine);
  if (!requireLinuxMachine(machine, res)) return;

  const file = `${machine.claudeDir}/settings.json.${req.params.name}`;

  try {
    await exec(machine, `test -f '${shellEscape(file)}'`);
    await exec(machine, `rm '${shellEscape(file)}'`);
    invalidateProfilesCache(machine.id);
    res.json({ success: true, name: req.params.name });
  } catch (err) {
    if (err.message.includes('Exit code 1')) return res.status(404).json({ error: `Profile '${req.params.name}' not found` });
    res.status(500).json({ error: err.message });
  }
});

// POST /api/machines/:id/profiles/:name/sync — sync a profile to selected machines
router.post('/:id/profiles/:name/sync', async (req, res) => {
  const sourceMachine = getMachine(req.params.id);
  if (!sourceMachine) return res.status(404).json({ error: 'Machine not found' });
  await ensureMachineOS(sourceMachine);
  if (!requireLinuxMachine(sourceMachine, res)) return;

  const { targets } = req.body;
  if (!targets || !Array.isArray(targets) || targets.length === 0) {
    return res.status(400).json({ error: 'targets array required' });
  }

  const profileName = req.params.name;
  const file = `settings.json.${profileName}`;

  try {
    const content = await exec(sourceMachine, `cat '${shellEscape(sourceMachine.claudeDir)}/${shellEscape(file)}'`);
    const b64 = Buffer.from(content).toString('base64');

    const results = [];
    for (const targetId of targets) {
      const target = getMachine(targetId);
      if (!target) { results.push({ id: targetId, success: false, error: 'Machine not found' }); continue; }
      try {
        // Check if this profile is active on target before overwriting
        let isActiveOnTarget = false;
        try {
          const targetActiveRaw = await exec(target, `cat '${shellEscape(target.claudeDir)}/settings.json'`);
          const targetActiveJson = JSON.parse(fixEncoding(targetActiveRaw));
          const targetOldRaw = await exec(target, `cat '${shellEscape(target.claudeDir)}/${shellEscape(file)}'`);
          const targetOldJson = JSON.parse(fixEncoding(targetOldRaw));
          isActiveOnTarget = JSON.stringify(targetActiveJson.env || {}) === JSON.stringify(targetOldJson.env || {});
        } catch { /* profile doesn't exist on target yet, not active */ }

        await exec(target, `echo '${b64}' | base64 -d > '${shellEscape(target.claudeDir)}/${shellEscape(file)}'`);

        // If this was the active profile on target, also update target's settings.json
        if (isActiveOnTarget) {
          try {
            await exec(target, `echo '${b64}' | base64 -d > '${shellEscape(target.claudeDir)}/settings.json'`);
          } catch { /* non-critical */ }
        }

        invalidateProfilesCache(targetId);
        results.push({ id: targetId, success: true });
      } catch (err) {
        results.push({ id: targetId, success: false, error: err.message });
      }
    }

    res.json({ profile: profileName, results });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// POST /api/machines/:id/profiles/:name/sync-all — sync a profile to all machines (excluding source)
router.post('/:id/profiles/:name/sync-all', async (req, res) => {
  const sourceMachine = getMachine(req.params.id);
  if (!sourceMachine) return res.status(404).json({ error: 'Machine not found' });
  await ensureMachineOS(sourceMachine);
  if (!requireLinuxMachine(sourceMachine, res)) return;

  const profileName = req.params.name;
  const file = `settings.json.${profileName}`;

  try {
    const content = await exec(sourceMachine, `cat '${shellEscape(sourceMachine.claudeDir)}/${shellEscape(file)}'`);
    const b64 = Buffer.from(content).toString('base64');

    const allMachines = loadConfig().filter((m) => m.id !== sourceMachine.id);
    const results = [];
    for (const target of allMachines) {
      try {
        // Check if this profile is active on target before overwriting
        let isActiveOnTarget = false;
        try {
          const targetActiveRaw = await exec(target, `cat '${shellEscape(target.claudeDir)}/settings.json'`);
          const targetActiveJson = JSON.parse(fixEncoding(targetActiveRaw));
          const targetOldRaw = await exec(target, `cat '${shellEscape(target.claudeDir)}/${shellEscape(file)}'`);
          const targetOldJson = JSON.parse(fixEncoding(targetOldRaw));
          isActiveOnTarget = JSON.stringify(targetActiveJson.env || {}) === JSON.stringify(targetOldJson.env || {});
        } catch { /* profile doesn't exist on target yet, not active */ }

        await exec(target, `echo '${b64}' | base64 -d > '${shellEscape(target.claudeDir)}/${shellEscape(file)}'`);

        // If this was the active profile on target, also update target's settings.json
        if (isActiveOnTarget) {
          try {
            await exec(target, `echo '${b64}' | base64 -d > '${shellEscape(target.claudeDir)}/settings.json'`);
          } catch { /* non-critical */ }
        }

        invalidateProfilesCache(target.id);
        results.push({ id: target.id, success: true });
      } catch (err) {
        results.push({ id: target.id, success: false, error: err.message });
      }
    }

    res.json({ profile: profileName, results });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// GET /api/machines/:id/active — read current active settings.json
router.get('/:id/active', async (req, res) => {
  const machine = getMachine(req.params.id);
  if (!machine) return res.status(404).json({ error: 'Machine not found' });
  await ensureMachineOS(machine);
  if (!requireLinuxMachine(machine, res)) return;

  try {
    const raw = await exec(machine, `cat '${shellEscape(machine.claudeDir)}/settings.json'`);
    const content = fixEncoding(raw);
    let json;
    try { json = JSON.parse(content); } catch { json = content; }
    res.json({ content: json });
  } catch {
    res.status(404).json({ error: 'No active settings.json' });
  }
});

// PUT /api/machines/:id/active — update settings.json directly
router.put('/:id/active', async (req, res) => {
  const machine = getMachine(req.params.id);
  if (!machine) return res.status(404).json({ error: 'Machine not found' });
  await ensureMachineOS(machine);
  if (!requireLinuxMachine(machine, res)) return;

  const { content } = req.body;
  if (!content) return res.status(400).json({ error: 'content required' });

  try {
    const parsed = JSON.parse(content);
    const json = JSON.stringify(parsed, null, 2);
    const b64 = Buffer.from(json).toString('base64');
    const dir = machine.claudeDir;
    const file = `${dir}/settings.json`;

    // Backup current settings.json
    const ts = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19);
    try {
      await exec(machine, `cp '${shellEscape(file)}' '${shellEscape(file)}.bak.${ts}'`);
    } catch { /* no existing file to backup */ }

    await exec(machine, `echo '${b64}' | base64 -d > '${shellEscape(file)}'`);
    invalidateProfilesCache(machine.id);
    res.json({ success: true, backup: `settings.json.bak.${ts}` });
  } catch (err) {
    if (err.message.includes('Unexpected token')) return res.status(400).json({ error: 'Invalid JSON content' });
    res.status(500).json({ error: err.message });
  }
});

// POST /api/machines/:id/active/sync — sync active settings.json to target machines
router.post('/:id/active/sync', async (req, res) => {
  const sourceMachine = getMachine(req.params.id);
  if (!sourceMachine) return res.status(404).json({ error: 'Machine not found' });
  await ensureMachineOS(sourceMachine);
  if (!requireLinuxMachine(sourceMachine, res)) return;

  const { targets } = req.body;
  if (!targets || !Array.isArray(targets) || targets.length === 0) {
    return res.status(400).json({ error: 'targets array required' });
  }

  try {
    const content = await exec(sourceMachine, `cat '${shellEscape(sourceMachine.claudeDir)}/settings.json'`);
    const b64 = Buffer.from(content).toString('base64');

    const results = [];
    for (const targetId of targets) {
      const target = getMachine(targetId);
      if (!target) { results.push({ id: targetId, success: false, error: 'Machine not found' }); continue; }
      try {
        await exec(target, `echo '${b64}' | base64 -d > '${shellEscape(target.claudeDir)}/settings.json'`);
        invalidateProfilesCache(targetId);
        results.push({ id: targetId, success: true });
      } catch (err) {
        results.push({ id: targetId, success: false, error: err.message });
      }
    }

    res.json({ results });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

module.exports = router;
module.exports.invalidateProfilesCache = invalidateProfilesCache;
