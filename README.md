# CC-Switch Web

[中文文档](./README.zh-CN.md)

Web-based Claude Code configuration manager for multi-machine environments. Manage `~/.claude/settings.json` profiles, skills, agents, plugins, commands, and rules across multiple Linux servers from a single web UI — no desktop environment required.

## Features

- **Dashboard** — Real-time connection status of all machines
- **Profile Management** — Create, edit, delete, and switch `settings.json` profiles
- **Cross-machine Sync** — Push configs and resources to selected machines via SSH
- **Resource Sync** — Sync skills, agents, plugins, commands, and rules across machines
- **Auto Backup** — Old configs backed up automatically before edit/switch
- **Security** — SSH passwords encrypted at rest (AES-256-GCM), optional Bearer token auth

## Quick Start

### 1. Clone & Install

```bash
git clone https://github.com/LLW2026/cc-switch-web.git
cd cc-switch-web
chmod +x setup.sh
./setup.sh
```

Or manually:

```bash
npm install
cd client && npm install && npm run build && cd ..
```

### 2. Run

```bash
npm start
```

Open `http://localhost:9100` in your browser.

### 3. Add Machines

- The **local machine** is auto-detected and always available
- Click **"+ Add Remote"** in the web UI to add remote machines via SSH
- Remote machine configs are stored in `data/machines.json` (gitignored, auto-encrypted)

## Configuration

Edit `config.json` (optional, copy from `config.example.json`):

```json
{
  "port": 9100
}
```

| Field | Description | Default |
|---|---|---|
| `port` | Web server port | `9100` |

### Environment Variables

| Variable | Description | Default |
|---|---|---|
| `CC_TOKEN` | Bearer token for API authentication. If not set, API is **open** (dev mode) | — |
| `CC_ORIGIN` | Allowed CORS origin. If not set, **all origins** are allowed | — |
| `CC_DOCKER` | Set to `true` to run in Docker mode (remote only, no local machine) | `false` |
| `PORT` | Override port from environment (takes precedence over `config.json`) | — |

### SSH Authentication

Remote machines support three authentication methods:

| Method | Description |
|---|---|
| `auto` | Try SSH Agent → specified key → default keys (`~/.ssh/id_ed25519`, `id_rsa`, etc.) |
| `key` | Use a specific SSH private key file path |
| `password` | SSH password (encrypted at rest with AES-256-GCM) |

## Docker

```bash
docker compose up -d
```

The Docker Compose setup:
- Exposes port `9100`
- Mounts `./data` for persistent machine configs
- Mounts `~/.ssh` (read-only) for SSH key access
- Sets `CC_DOCKER=true` automatically (no local machine detection)

> **Security note:** Mounting `~/.ssh` gives the container access to your SSH keys. Ensure you trust the container environment.

## How It Works

- **Local machine**: Reads/writes files directly via `fs` module
- **Remote machines**: Executes commands via SSH using the [`ssh2`](https://github.com/mscdex/ssh2) library
- **Profile detection**: Compares `env` block in `settings.json` with each `settings.json.*` file to determine the active profile
- **Resource sync**: Uses `tar` + base64 encoding piped through SSH stdin for efficient transfer

## Project Structure

```
cc-switch-web/
├── config.example.json          # Example config
├── package.json                 # Server dependencies
├── setup.sh                     # One-click setup script
├── start.sh                     # Start script
├── Dockerfile                   # Multi-stage Docker build
├── docker-compose.yml           # Docker Compose config
├── server/
│   ├── index.js                 # Express entry point
│   ├── machines.js              # Machine config management + encryption
│   ├── ssh.js                   # SSH connection utilities
│   ├── middleware.js            # Auth, validation, logging
│   └── routes/
│       ├── machines.js          # Machine CRUD API
│       ├── profiles.js          # Profile CRUD + sync API
│       ├── switch.js            # Profile switch + config sync API
│       └── resources.js         # Resource listing + sync API
├── client/
│   ├── index.html               # SPA entry
│   ├── vite.config.js           # Vite build config
│   ├── src/
│   │   ├── App.vue              # Main app component
│   │   ├── api.js               # API client (axios)
│   │   ├── main.js              # Vue entry
│   │   └── components/
│   │       ├── MachineCard.vue          # Machine card with profiles
│   │       ├── AddMachineDialog.vue     # Add remote machine dialog
│   │       ├── EditMachineDialog.vue    # Edit machine dialog
│   │       ├── CreateProfileDialog.vue  # Create profile dialog
│   │       ├── EditProfileDialog.vue    # Edit profile dialog
│   │       ├── ProfileSyncDialog.vue    # Profile sync target selector
│   │       ├── SyncDialog.vue           # Config sync target selector
│   │       ├── ResourceManager.vue      # Resource browser + sync
│   │       ├── ConfirmDialog.vue        # Confirmation dialog
│   │       └── Toast.vue                # Toast notifications
│   └── tailwind.config.js
└── data/                        # Runtime data (gitignored)
    ├── machines.json            # Remote machine configs (auto-encrypted)
    └── .encryption-key          # AES-256-GCM encryption key (auto-generated)
```

## Security

- SSH passwords are encrypted at rest using **AES-256-GCM**
- Encryption key is auto-generated on first run (`data/.encryption-key`, mode `0600`)
- `data/` directory is gitignored — no secrets are committed
- Optional Bearer token authentication via `CC_TOKEN` environment variable
- Route parameters validated with regex to prevent command injection
- `claudeDir` paths validated for path traversal

For reporting security vulnerabilities, see [SECURITY.md](SECURITY.md).

## Development

```bash
# Terminal 1: Start server
npm run dev

# Terminal 2: Start Vite dev server (with HMR + API proxy)
cd client && npm run dev
```

The Vite dev server proxies `/api` requests to `http://localhost:9100`.

> **Tip:** For auto-reload during development, install [nodemon](https://nodemon.io/): `npx nodemon server/index.js`

## License

[MIT](LICENSE) — Copyright (c) 2026 liuwu
