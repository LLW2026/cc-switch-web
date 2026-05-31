const { Client } = require('ssh2');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawn } = require('child_process');

const DEFAULT_KEY_PATHS = [
  path.join(os.homedir(), '.ssh', 'id_ed25519'),
  path.join(os.homedir(), '.ssh', 'id_rsa'),
  path.join(os.homedir(), '.ssh', 'id_ecdsa'),
  path.join(os.homedir(), '.ssh', 'id_dsa'),
];

function buildConnectOpts(machine) {
  const opts = {
    host: machine.host,
    port: machine.port || 22,
    username: machine.user,
    readyTimeout: 5000,
  };

  const method = machine.authMethod || 'auto';

  if (method === 'password' && machine.password) {
    opts.password = machine.password;
  } else if (method === 'key') {
    if (machine.keyPath) {
      try {
        opts.privateKey = fs.readFileSync(machine.keyPath);
      } catch {
        // Key file not found
      }
    } else if (machine.keyContent) {
      opts.privateKey = machine.keyContent;
    }
  } else {
    // auto: try SSH agent first
    if (process.platform === 'win32') {
      opts.agent = 'pageant';
    } else if (process.env.SSH_AUTH_SOCK) {
      opts.agent = process.env.SSH_AUTH_SOCK;
    }
    // Try specified keyPath
    if (machine.keyPath) {
      try {
        opts.privateKey = fs.readFileSync(machine.keyPath);
      } catch {
        console.debug(`SSH key not found at specified path: ${machine.keyPath}`);
      }
    }
    // Try default key paths if no key loaded yet
    if (!opts.privateKey) {
      for (const keyPath of DEFAULT_KEY_PATHS) {
        try {
          if (fs.existsSync(keyPath)) {
            opts.privateKey = fs.readFileSync(keyPath);
            break;
          }
        } catch {
          console.debug(`SSH key not readable: ${keyPath}`);
        }
      }
    }
  }

  return opts;
}

function execLocal(cmd) {
  return new Promise((resolve, reject) => {
    const proc = spawn('bash', ['-c', cmd], { stdio: ['pipe', 'pipe', 'pipe'] });
    let stdout = '';
    let stderr = '';
    let settled = false;

    proc.stdout.on('data', (d) => { stdout += d.toString(); });
    proc.stderr.on('data', (d) => { stderr += d.toString(); });
    proc.on('close', (code) => {
      if (settled) return;
      settled = true;
      if (code !== 0) reject(new Error(stderr || `Exit code ${code}`));
      else resolve(stdout.trim());
    });
    proc.on('error', (err) => {
      if (!settled) { settled = true; reject(err); }
    });
    // Timeout after 10s
    setTimeout(() => {
      if (!settled) {
        settled = true;
        proc.kill();
        reject(new Error('Local command timed out'));
      }
    }, 10000);
  });
}

function execRemote(machine, cmd) {
  return new Promise((resolve, reject) => {
    const conn = new Client();
    const connectOpts = buildConnectOpts(machine);
    let settled = false;

    const timer = setTimeout(() => {
      if (!settled) {
        settled = true;
        conn.end();
        reject(new Error('Remote command timed out'));
      }
    }, 30000);

    conn.on('ready', () => {
      conn.exec(cmd, (err, stream) => {
        if (err) { clearTimeout(timer); settled = true; conn.end(); return reject(err); }
        let stdout = '';
        let stderr = '';
        stream.on('data', (d) => { stdout += d.toString(); });
        stream.stderr.on('data', (d) => { stderr += d.toString(); });
        stream.on('close', (code) => {
          clearTimeout(timer);
          if (settled) return;
          settled = true;
          conn.end();
          if (code !== 0) reject(new Error(stderr || `Exit code ${code}`));
          else resolve(stdout.trim());
        });
      });
    });

    conn.on('error', (err) => {
      clearTimeout(timer);
      if (!settled) { settled = true; reject(err); }
    });
    conn.connect(connectOpts);
  });
}

function exec(machine, cmd) {
  if (machine.local) {
    return execLocal(cmd);
  }
  return execRemote(machine, cmd);
}

function execWithStdin(machine, cmd, data) {
  if (machine.local) {
    return new Promise((resolve, reject) => {
      const proc = spawn('bash', ['-c', cmd], { stdio: ['pipe', 'pipe', 'pipe'] });
      let stdout = '';
      let stderr = '';
      proc.stdout.on('data', (d) => { stdout += d.toString(); });
      proc.stderr.on('data', (d) => { stderr += d.toString(); });
      proc.on('close', (code) => {
        if (code !== 0) reject(new Error(stderr || `Exit code ${code}`));
        else resolve(stdout.trim());
      });
      proc.on('error', reject);
      proc.stdin.write(data);
      proc.stdin.end();
      setTimeout(() => { proc.kill(); reject(new Error('Local stdin command timed out')); }, 30000);
    });
  }

  return new Promise((resolve, reject) => {
    const conn = new Client();
    const connectOpts = buildConnectOpts(machine);
    let settled = false;

    const timer = setTimeout(() => {
      if (!settled) { settled = true; conn.end(); reject(new Error('Remote stdin command timed out')); }
    }, 30000);

    conn.on('ready', () => {
      conn.exec(cmd, (err, stream) => {
        if (err) { clearTimeout(timer); settled = true; conn.end(); return reject(err); }
        let stdout = '';
        let stderr = '';
        stream.on('data', (d) => { stdout += d.toString(); });
        stream.stderr.on('data', (d) => { stderr += d.toString(); });
        stream.on('close', (code) => {
          clearTimeout(timer);
          if (settled) return;
          settled = true;
          conn.end();
          if (code !== 0) reject(new Error(stderr || `Exit code ${code}`));
          else resolve(stdout.trim());
        });
        stream.write(data);
        stream.end();
      });
    });

    conn.on('error', (err) => {
      clearTimeout(timer);
      if (!settled) { settled = true; reject(err); }
    });
    conn.connect(connectOpts);
  });
}

function fixEncoding(content) {
  if (!content) return content;
  // UTF-16 LE BOM (FF FE)
  if (content.length > 1 && content.charCodeAt(0) === 0xFFFE) {
    return content.replace(/\x00/g, '').slice(1);
  }
  // UTF-16 BE BOM (FE FF) or UTF-8 BOM (U+FEFF)
  if (content.charCodeAt(0) === 0xFEFF) {
    return content.replace(/\x00/g, '').slice(1);
  }
  // Contains null bytes (likely raw UTF-16 without BOM)
  if (content.includes('\x00')) {
    return content.replace(/\x00/g, '');
  }
  return content;
}

module.exports = { exec, execLocal, execRemote, execWithStdin, fixEncoding };
