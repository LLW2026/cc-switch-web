const express = require('express');
const router = express.Router();
const { loadConfig } = require('../machines');
const { exec, execWithStdin } = require('../ssh');

function getMachine(id) {
  return loadConfig().find((m) => m.id === id);
}

// Resource type definitions
const RESOURCE_TYPES = [
  { type: 'skills', dir: 'skills', label: '技能 (Skills)' },
  { type: 'agents', dir: 'agents', label: 'Agents' },
  { type: 'commands', dir: 'commands', label: '命令 (Commands)' },
  { type: 'rules', dir: 'rules', label: '规则 (Rules)' },
];

// GET /api/machines/:id/resources — list all resource types and their items
router.get('/:id/resources', async (req, res) => {
  const machine = getMachine(req.params.id);
  if (!machine) return res.status(404).json({ error: 'Machine not found' });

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

  // Plugins: list installed plugin names from installed_plugins.json
  try {
    const raw = await exec(machine, `cat '${dir}/plugins/installed_plugins.json' 2>/dev/null || echo '{}'`);
    const parsed = JSON.parse(raw);
    const plugins = Object.keys(parsed.plugins || {}).map((key) => ({
      name: key,
      type: 'plugin',
    }));
    result.plugins = { label: '插件 (Plugins)', items: plugins };
  } catch {
    result.plugins = { label: '插件 (Plugins)', items: [] };
  }

  res.json(result);
});

async function listResourceItems(machine, claudeDir, rt) {
  if (rt.type === 'rules') {
    // Rules are files, not directories
    const raw = await exec(machine, `ls -1 '${claudeDir}/${rt.dir}/' 2>/dev/null || true`);
    return raw ? raw.split('\n').filter(Boolean).map((f) => ({ name: f, type: 'file' })) : [];
  }

  // Skills, agents, commands are directories
  const raw = await exec(machine, `ls -1d '${claudeDir}/${rt.dir}'/*/ 2>/dev/null | xargs -I{} basename {} || true`);
  return raw ? raw.split('\n').filter(Boolean).map((d) => ({ name: d.replace(/\/$/, ''), type: 'directory' })) : [];
}

// POST /api/machines/:id/resources/:type/:name/sync — sync one resource to targets
router.post('/:id/resources/:type/:name/sync', async (req, res) => {
  const sourceMachine = getMachine(req.params.id);
  if (!sourceMachine) return res.status(404).json({ error: 'Machine not found' });

  const { type, name } = req.params;
  const { targets } = req.body; // array of machine ids
  if (!targets || !Array.isArray(targets) || targets.length === 0) {
    return res.status(400).json({ error: 'targets array required' });
  }

  const rt = RESOURCE_TYPES.find((r) => r.type === type);
  if (!rt && type !== 'plugins') return res.status(400).json({ error: `Unknown resource type: ${type}` });

  try {
    const results = [];
    if (type === 'plugins') {
      // Sync installed_plugins.json entry — not the whole cache
      results.push(...await syncPluginsEntry(sourceMachine, name, targets));
    } else if (rt) {
      const srcDir = `${sourceMachine.claudeDir}/${rt.dir}/${name}`;
      // Pack source as tar, send to each target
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

  const { targets } = req.body;
  if (!targets || !Array.isArray(targets) || targets.length === 0) {
    return res.status(400).json({ error: 'targets array required' });
  }

  const results = [];

  for (const rt of RESOURCE_TYPES) {
    try {
      const raw = await exec(sourceMachine, rt.type === 'rules'
        ? `ls -1 '${sourceMachine.claudeDir}/${rt.dir}/' 2>/dev/null || true`
        : `ls -1d '${sourceMachine.claudeDir}/${rt.dir}'/*/ 2>/dev/null | xargs -I{} basename {} || true`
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
    } catch {}
  }

  // Sync plugins installed_plugins.json
  try {
    const pluginResults = await syncPluginsConfig(sourceMachine, targets);
    results.push({ type: 'plugins', name: 'installed_plugins.json', results: pluginResults });
  } catch {}

  res.json({ source: sourceMachine.id, results });
});

// Sync a directory or file using tar piped via stdin
async function syncResource(sourceMachine, srcPath, relPath, targetIds, isDir) {
  // Read source as raw tar data
  const tarFlag = isDir ? 'czf -' : 'cf -';
  const srcArg = isDir ? `-C '${srcPath.replace(/\/[^/]+$/, '')}' '${srcPath.split('/').pop()}'` : `'${srcPath}'`;
  const tarCmd = `tar ${tarFlag} ${srcArg} 2>/dev/null`;

  let tarData;
  try {
    if (sourceMachine.local) {
      // Local: get raw binary buffer
      const { execSync: execSyncCb } = require('child_process');
      tarData = execSyncCb(tarCmd, { maxBuffer: 50 * 1024 * 1024 });
    } else {
      // Remote: get base64 and decode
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

      // Ensure parent dir exists, then extract tar from stdin
      const extractCmd = isDir
        ? `mkdir -p '${parentDir}' && tar xzf - -C '${parentDir}'`
        : `mkdir -p '${parentDir}' && cat > '${targetMachine.claudeDir}/${relPath}'`;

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
  const raw = await exec(sourceMachine, `cat '${sourceMachine.claudeDir}/plugins/installed_plugins.json'`);
  const sourceConfig = JSON.parse(raw);

  // Find the plugin entry
  const pluginEntry = sourceConfig.plugins?.[pluginName];
  if (!pluginEntry) return targetIds.map((id) => ({ id, success: false, error: `Plugin '${pluginName}' not found` }));

  const results = [];
  for (const targetId of targetIds) {
    const targetMachine = getMachine(targetId);
    if (!targetMachine) { results.push({ id: targetId, success: false, error: 'Machine not found' }); continue; }

    try {
      // Read target installed_plugins.json
      let targetConfig = { version: 2, plugins: {} };
      try {
        const targetRaw = await exec(targetMachine, `cat '${targetMachine.claudeDir}/plugins/installed_plugins.json'`);
        targetConfig = JSON.parse(targetRaw);
      } catch {}

      // Merge plugin entry
      if (!targetConfig.plugins) targetConfig.plugins = {};
      targetConfig.plugins[pluginName] = pluginEntry;

      // Write back
      const b64 = Buffer.from(JSON.stringify(targetConfig, null, 2)).toString('base64');
      await exec(targetMachine, `mkdir -p '${targetMachine.claudeDir}/plugins' && echo '${b64}' | base64 -d > '${targetMachine.claudeDir}/plugins/installed_plugins.json'`);

      results.push({ id: targetId, success: true });
    } catch (err) {
      results.push({ id: targetId, success: false, error: err.message });
    }
  }
  return results;
}

// Sync entire installed_plugins.json
async function syncPluginsConfig(sourceMachine, targetIds) {
  const raw = await exec(sourceMachine, `cat '${sourceMachine.claudeDir}/plugins/installed_plugins.json' 2>/dev/null || echo '{}'`);
  const b64 = Buffer.from(raw).toString('base64');

  const results = [];
  for (const targetId of targetIds) {
    const targetMachine = getMachine(targetId);
    if (!targetMachine) { results.push({ id: targetId, success: false, error: 'Machine not found' }); continue; }

    try {
      await exec(targetMachine, `mkdir -p '${targetMachine.claudeDir}/plugins' && echo '${b64}' | base64 -d > '${targetMachine.claudeDir}/plugins/installed_plugins.json'`);
      results.push({ id: targetId, success: true });
    } catch (err) {
      results.push({ id: targetId, success: false, error: err.message });
    }
  }
  return results;
}

module.exports = router;
