const express = require('express');
const router = express.Router();
const { getMachine, ensureMachineOS } = require('../machines');
const { exec, execWithStdin } = require('../ssh');
const { validateName, shellEscape, requireLinuxMachine } = require('../middleware');

router.param('id', validateName);
router.param('name', validateName);
router.param('type', validateName);

// Resource type definitions
const RESOURCE_TYPES = [
  { type: 'skills', dir: 'skills', label: 'Skills' },
  { type: 'agents', dir: 'agents', label: 'Agents' },
  { type: 'commands', dir: 'commands', label: 'Commands' },
  { type: 'rules', dir: 'rules', label: 'Rules' },
];

// GET /api/machines/:id/resources — list all resource types and their items
router.get('/:id/resources', async (req, res) => {
  const machine = getMachine(req.params.id);
  if (!machine) return res.status(404).json({ error: 'Machine not found' });
  await ensureMachineOS(machine);
  if (!requireLinuxMachine(machine, res)) return;

  const dir = machine.claudeDir;
  const result = {};

  for (const rt of RESOURCE_TYPES) {
    try {
      const items = await listResourceItems(machine, dir, rt);
      result[rt.type] = { label: rt.label, items };
    } catch {
      result[rt.type] = { label: rt.label, items: [] };
    }
  }

  try {
    const raw = await exec(machine, `cat '${shellEscape(dir)}/plugins/installed_plugins.json' 2>/dev/null || echo '{}'`);
    const parsed = JSON.parse(raw);
    const plugins = Object.keys(parsed.plugins || {}).map((key) => ({ name: key, type: 'plugin' }));
    result.plugins = { label: 'Plugins', items: plugins };
  } catch {
    result.plugins = { label: 'Plugins', items: [] };
  }

  res.json(result);
});

async function listResourceItems(machine, claudeDir, rt) {
  if (rt.type === 'rules') {
    const raw = await exec(machine, `ls -1 '${shellEscape(claudeDir)}/${shellEscape(rt.dir)}/' 2>/dev/null || true`);
    return raw ? raw.split('\n').filter(Boolean).map((f) => ({ name: f, type: 'file' })) : [];
  }
  const raw = await exec(machine, `ls -1d '${shellEscape(claudeDir)}/${shellEscape(rt.dir)}'/*/ 2>/dev/null | xargs -I{} basename {} || true`);
  return raw ? raw.split('\n').filter(Boolean).map((d) => ({ name: d.replace(/\/$/, ''), type: 'directory' })) : [];
}

// POST /api/machines/:id/resources/:type/:name/sync — sync one resource to targets
router.post('/:id/resources/:type/:name/sync', async (req, res) => {
  const sourceMachine = getMachine(req.params.id);
  if (!sourceMachine) return res.status(404).json({ error: 'Machine not found' });
  await ensureMachineOS(sourceMachine);
  if (!requireLinuxMachine(sourceMachine, res)) return;

  const { type, name } = req.params;
  const { targets } = req.body;
  if (!targets || !Array.isArray(targets) || targets.length === 0) {
    return res.status(400).json({ error: 'targets array required' });
  }

  const rt = RESOURCE_TYPES.find((r) => r.type === type);
  if (!rt && type !== 'plugins') return res.status(400).json({ error: `Unknown resource type: ${type}` });

  try {
    const results = [];
    if (type === 'plugins') {
      results.push(...await syncPluginsEntry(sourceMachine, name, targets));
    } else if (rt) {
      const srcDir = `${sourceMachine.claudeDir}/${rt.dir}/${name}`;
      const isDir = type !== 'rules';
      results.push(...await syncResource(sourceMachine, srcDir, `${rt.dir}/${name}`, targets, isDir));
    }
    res.json({ type, name, results });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// POST /api/machines/:id/resources/sync-all — sync ALL resources to targets
router.post('/:id/resources/sync-all', async (req, res) => {
  const sourceMachine = getMachine(req.params.id);
  if (!sourceMachine) return res.status(404).json({ error: 'Machine not found' });
  await ensureMachineOS(sourceMachine);
  if (!requireLinuxMachine(sourceMachine, res)) return;

  const { targets } = req.body;
  if (!targets || !Array.isArray(targets) || targets.length === 0) {
    return res.status(400).json({ error: 'targets array required' });
  }

  const results = [];

  for (const rt of RESOURCE_TYPES) {
    try {
      const raw = await exec(sourceMachine, rt.type === 'rules'
        ? `ls -1 '${shellEscape(sourceMachine.claudeDir)}/${shellEscape(rt.dir)}/' 2>/dev/null || true`
        : `ls -1d '${shellEscape(sourceMachine.claudeDir)}/${shellEscape(rt.dir)}'/*/ 2>/dev/null | xargs -I{} basename {} || true`
      );
      const items = raw ? raw.split('\n').filter(Boolean) : [];
      const isDir = rt.type !== 'rules';

      for (const item of items) {
        const cleanName = item.replace(/\/$/, '');
        const srcPath = `${sourceMachine.claudeDir}/${rt.dir}/${cleanName}`;
        try {
          const syncResults = await syncResource(sourceMachine, srcPath, `${rt.dir}/${cleanName}`, targets, isDir);
          results.push({ type: rt.type, name: cleanName, results: syncResults });
        } catch (err) {
          results.push({ type: rt.type, name: cleanName, results: [{ error: err.message }] });
        }
      }
    } catch (err) {
      console.warn(`Failed to list ${rt.type} resources:`, err.message);
    }
  }

  try {
    const pluginResults = await syncPluginsConfig(sourceMachine, targets);
    results.push({ type: 'plugins', name: 'installed_plugins.json', results: pluginResults });
  } catch (err) {
    console.warn('Failed to sync plugins config:', err.message);
  }

  res.json({ source: sourceMachine.id, results });
});

// Sync a directory or file using tar piped via stdin
async function syncResource(sourceMachine, srcPath, relPath, targetIds, isDir) {
  const tarFlag = isDir ? 'czf -' : 'cf -';
  const srcBase = srcPath.split('/').pop();
  const srcParent = srcPath.replace(/\/[^/]+$/, '');
  const srcArg = isDir ? `-C '${shellEscape(srcParent)}' '${shellEscape(srcBase)}'` : `'${shellEscape(srcPath)}'`;
  const tarCmd = `tar ${tarFlag} ${srcArg} 2>/dev/null`;

  let tarData;
  try {
    if (sourceMachine.local) {
      const { exec: execCb } = require('child_process');
      tarData = await new Promise((resolve, reject) => {
        execCb(tarCmd, { maxBuffer: 50 * 1024 * 1024 }, (err, stdout) => {
          if (err) reject(err);
          else resolve(stdout);
        });
      });
    } else {
      const b64 = await exec(sourceMachine, `${tarCmd} | base64 -w0`);
      if (!b64 || b64.length < 10) {
        return targetIds.map((id) => ({ id, success: false, error: 'Source not found or empty' }));
      }
      tarData = Buffer.from(b64, 'base64');
    }
  } catch (err) {
    return targetIds.map((id) => ({ id, success: false, error: `Source read failed: ${err.message}` }));
  }

  if (!tarData || tarData.length < 10) {
    return targetIds.map((id) => ({ id, success: false, error: 'Source not found or empty' }));
  }

  const results = [];
  for (const targetId of targetIds) {
    const targetMachine = getMachine(targetId);
    if (!targetMachine) { results.push({ id: targetId, success: false, error: 'Machine not found' }); continue; }

    try {
      const parentDir = `${targetMachine.claudeDir}/${relPath.split('/').slice(0, -1).join('/')}`;
      const extractCmd = isDir
        ? `mkdir -p '${shellEscape(parentDir)}' && tar xzf - -C '${shellEscape(parentDir)}'`
        : `mkdir -p '${shellEscape(parentDir)}' && cat > '${shellEscape(targetMachine.claudeDir)}/${shellEscape(relPath)}'`;
      await execWithStdin(targetMachine, extractCmd, tarData);
      results.push({ id: targetId, success: true });
    } catch (err) {
      results.push({ id: targetId, success: false, error: err.message });
    }
  }
  return results;
}

// Sync a plugin entry from installed_plugins.json
async function syncPluginsEntry(sourceMachine, pluginName, targetIds) {
  const raw = await exec(sourceMachine, `cat '${shellEscape(sourceMachine.claudeDir)}/plugins/installed_plugins.json'`);
  const sourceConfig = JSON.parse(raw);
  const pluginEntry = sourceConfig.plugins?.[pluginName];
  if (!pluginEntry) return targetIds.map((id) => ({ id, success: false, error: `Plugin '${pluginName}' not found` }));

  const results = [];
  for (const targetId of targetIds) {
    const targetMachine = getMachine(targetId);
    if (!targetMachine) { results.push({ id: targetId, success: false, error: 'Machine not found' }); continue; }

    try {
      let targetConfig = { version: 2, plugins: {} };
      try {
        const targetRaw = await exec(targetMachine, `cat '${shellEscape(targetMachine.claudeDir)}/plugins/installed_plugins.json'`);
        targetConfig = JSON.parse(targetRaw);
      } catch {
        // Target has no plugins config yet — will create fresh
      }

      if (!targetConfig.plugins) targetConfig.plugins = {};
      targetConfig.plugins[pluginName] = pluginEntry;

      const b64 = Buffer.from(JSON.stringify(targetConfig, null, 2)).toString('base64');
      await exec(targetMachine, `mkdir -p '${shellEscape(targetMachine.claudeDir)}/plugins' && echo '${b64}' | base64 -d > '${shellEscape(targetMachine.claudeDir)}/plugins/installed_plugins.json'`);
      results.push({ id: targetId, success: true });
    } catch (err) {
      results.push({ id: targetId, success: false, error: err.message });
    }
  }
  return results;
}

// Sync entire installed_plugins.json
async function syncPluginsConfig(sourceMachine, targetIds) {
  const raw = await exec(sourceMachine, `cat '${shellEscape(sourceMachine.claudeDir)}/plugins/installed_plugins.json' 2>/dev/null || echo '{}'`);
  const b64 = Buffer.from(raw).toString('base64');

  const results = [];
  for (const targetId of targetIds) {
    const targetMachine = getMachine(targetId);
    if (!targetMachine) { results.push({ id: targetId, success: false, error: 'Machine not found' }); continue; }

    try {
      await exec(targetMachine, `mkdir -p '${shellEscape(targetMachine.claudeDir)}/plugins' && echo '${b64}' | base64 -d > '${shellEscape(targetMachine.claudeDir)}/plugins/installed_plugins.json'`);
      results.push({ id: targetId, success: true });
    } catch (err) {
      results.push({ id: targetId, success: false, error: err.message });
    }
  }
  return results;
}

module.exports = router;
