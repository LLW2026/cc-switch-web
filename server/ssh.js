const { Client } = require('ssh2');
const fs = require('fs');
const { execSync } = require('child_process');

function execLocal(cmd) {
  return execSync(cmd, { encoding: 'utf8', timeout: 10000 }).trim();
}

function execRemote(machine, cmd) {
  return new Promise((resolve, reject) => {
    const conn = new Client();
    const connectOpts = {
      host: machine.host,
      port: machine.port,
      username: machine.user,
      readyTimeout: 5000,
    };
    if (machine.keyPath) {
      connectOpts.privateKey = fs.readFileSync(machine.keyPath);
    }

    conn.on('ready', () => {
      conn.exec(cmd, (err, stream) => {
        if (err) { conn.end(); return reject(err); }
        let stdout = '';
        let stderr = '';
        stream.on('data', (d) => { stdout += d.toString(); });
        stream.stderr.on('data', (d) => { stderr += d.toString(); });
        stream.on('close', (code) => {
          conn.end();
          if (code !== 0) reject(new Error(stderr || `Exit code ${code}`));
          else resolve(stdout.trim());
        });
      });
    });

    conn.on('error', reject);
    conn.connect(connectOpts);
  });
}

function exec(machine, cmd) {
  if (machine.local) {
    return Promise.resolve(execLocal(cmd));
  }
  return execRemote(machine, cmd);
}

// Execute a command on a remote machine with data piped to stdin
function execWithStdin(machine, cmd, data) {
  if (machine.local) {
    const { execSync } = require('child_process');
    return new Promise((resolve, reject) => {
      const { spawn } = require('child_process');
      const proc = spawn('bash', ['-c', cmd], { stdio: ['pipe', 'pipe', 'pipe'] });
      let stdout = '';
      let stderr = '';
      proc.stdout.on('data', (d) => { stdout += d.toString(); });
      proc.stderr.on('data', (d) => { stderr += d.toString(); });
      proc.on('close', (code) => {
        if (code !== 0) reject(new Error(stderr || `Exit code ${code}`));
        else resolve(stdout.trim());
      });
      proc.stdin.write(data);
      proc.stdin.end();
    });
  }

  return new Promise((resolve, reject) => {
    const conn = new Client();
    const connectOpts = {
      host: machine.host,
      port: machine.port,
      username: machine.user,
      readyTimeout: 5000,
    };
    if (machine.keyPath) {
      connectOpts.privateKey = fs.readFileSync(machine.keyPath);
    }

    conn.on('ready', () => {
      conn.exec(cmd, (err, stream) => {
        if (err) { conn.end(); return reject(err); }
        let stdout = '';
        let stderr = '';
        stream.on('data', (d) => { stdout += d.toString(); });
        stream.stderr.on('data', (d) => { stderr += d.toString(); });
        stream.on('close', (code) => {
          conn.end();
          if (code !== 0) reject(new Error(stderr || `Exit code ${code}`));
          else resolve(stdout.trim());
        });
        stream.write(data);
        stream.end();
      });
    });

    conn.on('error', reject);
    conn.connect(connectOpts);
  });
}

// Detect and fix UTF-16 encoding
function fixEncoding(content) {
  if (!content) return content;
  // Check for UTF-16 LE BOM (FF FE) or wide-spaced ASCII
  if (content.includes('\x00') || (content.length > 2 && content.charCodeAt(0) === 0xFEFF)) {
    // Remove BOM and null bytes, reconstruct
    return content.replace(/\x00/g, '').replace(/^﻿/, '');
  }
  return content;
}

module.exports = { exec, execLocal, execRemote, execWithStdin, fixEncoding };
