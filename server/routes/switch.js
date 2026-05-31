const express = require('express');
const router = express.Router();
const { getMachine, ensureMachineOS } = require('../machines');
const { exec } = require('../ssh');
const { validateName, shellEscape, requireLinuxMachine } = require('../middleware');
const { invalidateProfilesCache } = require('./profiles');

router.param('id', validateName);
router.param('name', validateName);

// POST /api/machines/:id/switch/:name — switch to a profile
router.post('/:id/switch/:name', async (req, res) => {
  const machine = getMachine(req.params.id);
  if (!machine) return res.status(404).json({ error: 'Machine not found' });
  await ensureMachineOS(machine);
  if (!requireLinuxMachine(machine, res)) return;

  const profileName = req.params.name;
  const dir = machine.claudeDir;
  const profileFile = `${dir}/settings.json.${profileName}`;
  const activeFile = `${dir}/settings.json`;

  try {
    await exec(machine, `test -f '${shellEscape(profileFile)}'`);
    const ts = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19);
    await exec(machine, `cp '${shellEscape(activeFile)}' '${shellEscape(activeFile)}.bak.${ts}'`);
    await exec(machine, `cp '${shellEscape(profileFile)}' '${shellEscape(activeFile)}'`);
    invalidateProfilesCache(machine.id);
    res.json({ success: true, switchedTo: profileName, backup: `settings.json.bak.${ts}` });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// POST /api/machines/:id/sync — sync current active config to target machines
router.post('/:id/sync', async (req, res) => {
  const sourceMachine = getMachine(req.params.id);
  if (!sourceMachine) return res.status(404).json({ error: 'Source machine not found' });
  await ensureMachineOS(sourceMachine);
  if (!requireLinuxMachine(sourceMachine, res)) return;

  const { targets } = req.body;
  if (!targets || !Array.isArray(targets) || targets.length === 0) {
    return res.status(400).json({ error: 'targets array required' });
  }

  try {
    const sourceConfig = await exec(sourceMachine, `cat '${shellEscape(sourceMachine.claudeDir)}/settings.json'`);
    const b64 = Buffer.from(sourceConfig).toString('base64');

    const results = [];
    for (const targetId of targets) {
      const targetMachine = getMachine(targetId);
      if (!targetMachine) {
        results.push({ id: targetId, success: false, error: 'Machine not found' });
        continue;
      }
      try {
        const dir = targetMachine.claudeDir;
        const ts = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19);
        await exec(targetMachine, `cp '${shellEscape(dir)}/settings.json' '${shellEscape(dir)}/settings.json.bak.${ts}'`);
        await exec(targetMachine, `echo '${b64}' | base64 -d > '${shellEscape(dir)}/settings.json'`);
        invalidateProfilesCache(targetId);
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
