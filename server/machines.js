const path = require('path');
const os = require('os');
const fs = require('fs');

const CONFIG_FILE = path.join(__dirname, '..', 'config.json');
const EXAMPLE_CONFIG = path.join(__dirname, '..', 'config.example.json');

function loadConfig() {
  // Auto-generate config.json from example if not exists
  if (!fs.existsSync(CONFIG_FILE)) {
    if (fs.existsSync(EXAMPLE_CONFIG)) {
      fs.copyFileSync(EXAMPLE_CONFIG, CONFIG_FILE);
      console.log('Created config.json from config.example.json — please edit it with your machines.');
    } else {
      // Generate minimal default config
      const defaultConfig = {
        port: 9100,
        machines: [
          {
            id: 'local',
            name: 'Local Machine',
            host: 'localhost',
            port: 22,
            user: os.userInfo().username,
            local: true,
          },
        ],
      };
      fs.writeFileSync(CONFIG_FILE, JSON.stringify(defaultConfig, null, 2));
      console.log('Created default config.json with local machine only.');
    }
  }

  const raw = fs.readFileSync(CONFIG_FILE, 'utf8');
  const config = JSON.parse(raw);

  // Enrich machine entries
  const homeDir = os.homedir();
  const claudeDir = path.join(homeDir, '.claude');

  return (config.machines || []).map((m) => ({
    ...m,
    // Auto-fill local machine info
    user: m.user || os.userInfo().username,
    claudeDir: m.claudeDir || (m.local ? claudeDir : `/home/${m.user || 'root'}/.claude`),
    keyPath: m.keyPath ? m.keyPath.replace(/^~/, homeDir) : undefined,
  }));
}

module.exports = { loadConfig, getConfig: () => JSON.parse(fs.readFileSync(CONFIG_FILE, 'utf8')) };
