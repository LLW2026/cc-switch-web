const express = require('express');
const router = express.Router();
const { loadConfig } = require('../machines');
const { exec } = require('../ssh');

function getMachine(id) {
  return loadConfig().find((m) => m.id === id);
}

// POST /api/machines/:id/switch/:name — switch to a profile
router.post('/:id/switch/:name', async (req, res) => {
  const machine = getMachine(req.params.id);
  if (!machine) return res.status(404).json({ error: 'Machine not found' });

  const profileName = req.params.name;
  const dir = machine.claudeDir;
  const profileFile = `${dir}/settings.json.${profileName}`;
  const activeFile = `${dir}/settings.json`;

  try {
    // Verify profile exists
    await exec(machine, `test -f '${profileFile}'`);

    // Backup current settings.json with timestamp
    const ts = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19);
    await exec(machine, `cp '${activeFile}' '${activeFile}.bak.${ts}'`);

    // Copy profile to active
    await exec(machine, `cp '${profileFile}' '${activeFile}'`);

    res.json({ success: true, switchedTo: profileName, backup: `settings.json.bak.${ts}` });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// POST /api/machines/:id/sync — sync current active config to target machines
router.post('/:id/sync', async (req, res) => {
  const sourceMachine = getMachine(req.params.id);
  if (!sourceMachine) return res.status(404).json({ error: 'Source machine not found' });

  const { targets } = req.body; // array of machine ids
  if (!targets || !Array.isArray(targets) || targets.length === 0) {
    return res.status(400).json({ error: 'targets array required' });
  }

  try {
    // Read source active config
    const sourceConfig = await exec(sourceMachine, `cat '${sourceMachine.claudeDir}/settings.json'`);

    const results = [];
    for (const targetId of targets) {
      const targetMachine = getMachine(targetId);
      if (!targetMachine) {
        results.push({ id: targetId, success: false, error: 'Machine not found' });
        continue;
      }

      try {
        const dir = targetMachine.claudeDir;
        // Backup target
        const ts = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19);
        await exec(targetMachine, `cp '${dir}/settings.json' '${dir}/settings.json.bak.${ts}'`);

        // Write source config to target — use base64 to avoid escaping issues
        const b64 = Buffer.from(sourceConfig).toString('base64');
        await exec(targetMachine, `echo '${b64}' | base64 -d > '${dir}/settings.json'`);

        results.push({ id: targetId, success: true });
      } catch (err) {
        results.push({ id: targetId, success: false, error: err.message });
      }
    }

    res.json({ source: sourceMachine.id, results });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

module.exports = router;
