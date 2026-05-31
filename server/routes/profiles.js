const express = require('express');
const router = express.Router();
const { getMachine, loadConfig } = require('../machines');
const { exec, fixEncoding } = require('../ssh');
const { validateName } = require('../middleware');

// Apply validateName to all routes with :id or :name params
router.param('id', validateName);
router.param('name', validateName);

// Helper: escape a string for safe use in single-quoted shell argument
function shellEscape(s) {
  return s.replace(/'/g, "'\\''");
}

// GET /api/machines/:id/profiles — list profiles + active profile
router.get('/:id/profiles', async (req, res) => {
  const machine = getMachine(req.params.id);
  if (!machine) return res.status(404).json({ error: 'Machine not found' });

  try {
    const dir = machine.claudeDir;
    const raw = await exec(machine, `ls -1 ${dir}/settings.json.* 2>/dev/null | xargs -I{} basename {}`);
    const files = raw ? raw.split('\n').filter(Boolean) : [];

    // Read active settings.json
    let activeEnv = '';
    try {
      const activeContent = await exec(machine, `cat '${shellEscape(dir)}/settings.json'`);
      const activeJson = JSON.parse(fixEncoding(activeContent));
      activeEnv = JSON.stringify(activeJson.env || {});
    } catch { /* no active settings */ }

    // Read all profile contents in one pass, cache for env comparison
    const profileContents = {};
    const profiles = [];
    for (const file of files) {
      const name = file.replace('settings.json.', '');
      if (name.includes('.bak.') || name.startsWith('bak.') || name === 'backup') continue;

      try {
        const content = await exec(machine, `cat '${shellEscape(dir)}/${shellEscape(file)}'`);
        profileContents[name] = content;
        const profileJson = JSON.parse(fixEncoding(content));
        const profileEnv = JSON.stringify(profileJson.env || {});
        profiles.push({ name, file, active: !!(activeEnv && profileEnv === activeEnv) });
      } catch {
        profiles.push({ name, file, active: false, error: 'read failed' });
      }
    }

    res.json({ machine: machine.id, profiles, activeContent: null });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// GET /api/machines/:id/profiles/:name — read a specific profile
router.get('/:id/profiles/:name', async (req, res) => {
  const machine = getMachine(req.params.id);
  if (!machine) return res.status(404).json({ error: 'Machine not found' });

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

  const { content } = req.body;
  if (!content) return res.status(400).json({ error: 'content required' });

  const file = `${machine.claudeDir}/settings.json.${req.params.name}`;

  try {
    await exec(machine, `test -f '${shellEscape(file)}'`);
    const parsed = JSON.parse(content);
    const json = JSON.stringify(parsed, null, 2);

    const ts = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19);
    await exec(machine, `cp '${shellEscape(file)}' '${shellEscape(file)}.bak.${ts}'`);
    const b64 = Buffer.from(json).toString('base64');
    await exec(machine, `echo '${b64}' | base64 -d > '${shellEscape(file)}'`);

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

  const file = `${machine.claudeDir}/settings.json.${req.params.name}`;

  try {
    await exec(machine, `test -f '${shellEscape(file)}'`);
    await exec(machine, `rm '${shellEscape(file)}'`);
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
        await exec(target, `echo '${b64}' | base64 -d > '${shellEscape(target.claudeDir)}/${shellEscape(file)}'`);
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

  const profileName = req.params.name;
  const file = `settings.json.${profileName}`;

  try {
    const content = await exec(sourceMachine, `cat '${shellEscape(sourceMachine.claudeDir)}/${shellEscape(file)}'`);
    const b64 = Buffer.from(content).toString('base64');

    const allMachines = loadConfig().filter((m) => m.id !== sourceMachine.id);
    const results = [];
    for (const target of allMachines) {
      try {
        await exec(target, `echo '${b64}' | base64 -d > '${shellEscape(target.claudeDir)}/${shellEscape(file)}'`);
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

module.exports = router;
