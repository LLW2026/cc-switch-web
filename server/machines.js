const path = require('path');
const os = require('os');
const fs = require('fs');
const crypto = require('crypto');

const DATA_DIR = path.join(__dirname, '..', 'data');
const REMOTE_FILE = path.join(DATA_DIR, 'machines.json');
const CONFIG_FILE = path.join(__dirname, '..', 'config.json');

// --- Encryption helpers ---
const ALGO = 'aes-256-gcm';
const KEY_FILE = path.join(DATA_DIR, '.encryption-key');

function getEncryptionKey() {
  if (!fs.existsSync(KEY_FILE)) {
    const key = crypto.randomBytes(32);
    fs.writeFileSync(KEY_FILE, key, { mode: 0o600 });
  }
  return fs.readFileSync(KEY_FILE);
}

function encrypt(text) {
  if (!text) return text;
  const key = getEncryptionKey();
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv(ALGO, key, iv);
  let encrypted = cipher.update(text, 'utf8', 'hex');
  encrypted += cipher.final('hex');
  const tag = cipher.getAuthTag().toString('hex');
  return `enc:${iv.toString('hex')}:${tag}:${encrypted}`;
}

function decrypt(data) {
  if (!data || typeof data !== 'string' || !data.startsWith('enc:')) return data;
  try {
    const [, ivHex, tagHex, encrypted] = data.split(':');
    const key = getEncryptionKey();
    const decipher = crypto.createDecipheriv(ALGO, key, Buffer.from(ivHex, 'hex'));
    decipher.setAuthTag(Buffer.from(tagHex, 'hex'));
    let decrypted = decipher.update(encrypted, 'hex', 'utf8');
    decrypted += decipher.final('utf8');
    return decrypted;
  } catch (err) {
    console.warn('Decryption failed, returning raw data:', err.message);
    return data; // Return as-is if decryption fails
  }
}

// --- In-memory cache ---
let remoteCache = null;
let remoteCacheTime = 0;
const CACHE_TTL = 5000;

function isDocker() {
  return process.env.CC_DOCKER === 'true';
}

function detectLocalMachine() {
  const homeDir = os.homedir();
  return {
    id: 'local',
    name: os.hostname(),
    host: 'localhost',
    port: 22,
    user: os.userInfo().username,
    local: true,
    claudeDir: path.join(homeDir, '.claude'),
  };
}

function ensureDataDir() {
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }
}

// Clean up stale .tmp files on startup
function cleanupTmpFiles() {
  ensureDataDir();
  const tmpFile = REMOTE_FILE + '.tmp';
  if (fs.existsSync(tmpFile)) {
    try { fs.unlinkSync(tmpFile); } catch {}
  }
}

function loadRemoteMachines() {
  const now = Date.now();
  if (remoteCache && now - remoteCacheTime < CACHE_TTL) {
    return remoteCache;
  }

  if (!fs.existsSync(REMOTE_FILE)) {
    remoteCache = [];
    remoteCacheTime = now;
    return remoteCache;
  }

  try {
    const raw = fs.readFileSync(REMOTE_FILE, 'utf8');
    const machines = JSON.parse(raw);
    if (!Array.isArray(machines)) {
      remoteCache = [];
    } else {
      const homeDir = os.homedir();
      remoteCache = machines.map((m) => ({
        ...m,
        user: m.user || 'root',
        claudeDir: m.claudeDir || `/home/${m.user || 'root'}/.claude`,
        keyPath: m.keyPath ? m.keyPath.replace(/^~/, homeDir) : undefined,
        // Decrypt sensitive fields
        password: m.password ? decrypt(m.password) : undefined,
      }));
    }
  } catch (err) {
    console.warn('Failed to load machines.json:', err.message);
    remoteCache = [];
  }

  remoteCacheTime = now;
  return remoteCache;
}

function saveRemoteMachines(machines) {
  ensureDataDir();
  // Encrypt sensitive fields before saving
  const toSave = machines.map((m) => ({
    ...m,
    password: m.password ? encrypt(m.password) : undefined,
  }));
  const tmpFile = REMOTE_FILE + '.tmp';
  fs.writeFileSync(tmpFile, JSON.stringify(toSave, null, 2), { mode: 0o600 });
  fs.renameSync(tmpFile, REMOTE_FILE);
  remoteCache = null;
  remoteCacheTime = 0;
}

function loadConfig() {
  if (isDocker()) {
    return loadRemoteMachines().map((m) => ({ ...m, local: false }));
  }
  const local = detectLocalMachine();
  const remote = loadRemoteMachines().map((m) => ({ ...m, local: false }));
  return [local, ...remote];
}

function getConfig() {
  let port = 9100;
  if (fs.existsSync(CONFIG_FILE)) {
    try {
      const raw = fs.readFileSync(CONFIG_FILE, 'utf8');
      const config = JSON.parse(raw);
      if (config.port) port = config.port;
    } catch (err) {
      console.warn('Failed to read config.json:', err.message);
    }
  }
  if (process.env.PORT) {
    port = parseInt(process.env.PORT, 10) || port;
  }
  return { port, docker: isDocker() };
}

// Allowed fields for update
const ALLOWED_UPDATE_FIELDS = ['name', 'host', 'port', 'user', 'authMethod', 'password', 'keyPath', 'os'];

function addRemoteMachine(entry) {
  const machines = loadRemoteMachines();
  const id = crypto.randomUUID().slice(0, 8);
  const machine = {
    id,
    name: entry.name || entry.host,
    host: entry.host,
    port: entry.port || 22,
    user: entry.user || os.userInfo().username,
    authMethod: entry.authMethod || 'auto',
    ...(entry.password ? { password: entry.password } : {}),
    ...(entry.keyPath ? { keyPath: entry.keyPath } : {}),
    ...(entry.keyContent ? { keyContent: entry.keyContent } : {}),
  };
  machines.push(machine);
  saveRemoteMachines(machines);
  return machine;
}

function updateRemoteMachine(id, updates) {
  const machines = loadRemoteMachines();
  const idx = machines.findIndex((m) => m.id === id);
  if (idx === -1) return null;

  // Whitelist: only allow specific fields
  const safeUpdates = {};
  for (const key of ALLOWED_UPDATE_FIELDS) {
    if (key in updates) {
      safeUpdates[key] = updates[key];
    }
  }

  machines[idx] = { ...machines[idx], ...safeUpdates };
  saveRemoteMachines(machines);
  return machines[idx];
}

function removeRemoteMachine(id) {
  const machines = loadRemoteMachines();
  const idx = machines.findIndex((m) => m.id === id);
  if (idx === -1) return false;
  machines.splice(idx, 1);
  saveRemoteMachines(machines);
  return true;
}

function getMachine(id) {
  if (id === 'local') {
    if (isDocker()) return null;
    return detectLocalMachine();
  }
  const machines = loadRemoteMachines();
  const m = machines.find((m) => m.id === id);
  if (!m) return null;
  const homeDir = os.homedir();
  return {
    ...m,
    local: false,
    claudeDir: m.claudeDir || `/home/${m.user || 'root'}/.claude`,
    keyPath: m.keyPath ? m.keyPath.replace(/^~/, homeDir) : undefined,
  };
}

// Detect and cache OS for a remote machine (async).
// If machine.os is already set, returns immediately.
// Otherwise runs `uname -s` via SSH and persists the result.
async function ensureMachineOS(machine) {
  if (machine.os || machine.local) return machine;
  const { exec } = require('./ssh');
  try {
    const result = await exec(machine, 'uname -s 2>/dev/null');
    machine.os = (result && result.trim() === 'Linux') ? 'linux' : 'windows';
  } catch {
    machine.os = 'windows';
  }
  try { updateRemoteMachine(machine.id, { os: machine.os }); } catch {}
  return machine;
}

module.exports = {
  loadConfig,
  getConfig,
  addRemoteMachine,
  updateRemoteMachine,
  removeRemoteMachine,
  getMachine,
  ensureMachineOS,
  cleanupTmpFiles,
};
