# CC-Switch Web

Web-based Claude Code configuration manager for multi-machine environments. Manage `~/.claude/settings.json` profiles, skills, agents, plugins, and rules across multiple Linux servers from a single web UI.

No desktop environment required — runs as a lightweight web service accessible from any browser.

---

Web 版 Claude Code 配置管理工具，用于多台 Linux 服务器的统一管理。支持管理 `~/.claude/settings.json` 配置方案、Skills、Agents、Plugins、Rules 等资源的查看、编辑、切换和跨机器同步。

无需桌面环境，以轻量 Web 服务运行，任意浏览器均可访问。

---

## Features / 功能

- **Dashboard / 仪表盘**: Monitor connection status of all machines / 实时显示各机器连接状态
- **Profile Management / 配置管理**: Create, edit, delete, switch `settings.json` profiles / 创建、编辑、删除、切换配置方案
- **Resource Sync / 资源同步**: Sync skills, agents, plugins, commands, rules across machines / 同步 Skills、Agents、Plugins、Commands、Rules
- **Cross-machine Sync / 跨机器同步**: Push configs to selected machines / 将配置推送到指定机器
- **Auto Backup / 自动备份**: Old configs backed up before edit/switch / 编辑和切换前自动备份旧配置

## Quick Start / 快速开始

### 1. Clone / 克隆

```bash
git clone https://github.com/your-username/cc-switch-web.git
cd cc-switch-web
```

### 2. Configure / 配置

```bash
cp config.example.json config.json
vim config.json
```

Edit `config.json` with your machines:

```json
{
  "port": 9100,
  "machines": [
    {
      "id": "local",
      "name": "Local Machine",
      "host": "localhost",
      "port": 22,
      "user": "your_username",
      "local": true
    },
    {
      "id": "server1",
      "name": "Production Server",
      "host": "192.168.1.100",
      "port": 22,
      "user": "deploy",
      "keyPath": "~/.ssh/id_ed25519"
    }
  ]
}
```

### 3. Install & Run / 安装并运行

```bash
chmod +x setup.sh
./setup.sh
npm start
```

Or manually:

```bash
npm install
cd client && npm install && npm run build && cd ..
npm start
```

Open `http://localhost:9100` in your browser.

## Configuration / 配置说明

| Field / 字段 | Description / 说明 |
|---|---|
| `port` | Web server port / Web 服务端口 |
| `machines[].id` | Unique machine identifier / 机器唯一标识 |
| `machines[].name` | Display name / 显示名称 |
| `machines[].host` | SSH host / SSH 地址 |
| `machines[].port` | SSH port / SSH 端口 |
| `machines[].user` | SSH username / SSH 用户名 |
| `machines[].local` | `true` for the machine running this service / 运行本服务的机器设为 true |
| `machines[].keyPath` | SSH private key path (supports `~`) / SSH 私钥路径 |
| `machines[].claudeDir` | Custom `~/.claude` path (optional) / 自定义配置目录 |

### SSH Key Setup / SSH 密钥配置

Remote machines must be accessible via SSH key (no password):

```bash
# Generate key if needed
ssh-keygen -t ed25519

# Copy to remote machines
ssh-copy-id -i ~/.ssh/id_ed25519.pub user@remote-host
```

## Project Structure / 项目结构

```
cc-switch-web/
├── config.example.json     # Example config / 示例配置
├── package.json
├── setup.sh                # One-click setup / 一键安装
├── server/
│   ├── index.js            # Express entry / 入口
│   ├── machines.js         # Config loader / 配置加载
│   ├── ssh.js              # SSH utilities / SSH 工具
│   └── routes/
│       ├── machines.js     # Machine list API
│       ├── profiles.js     # Profile CRUD API
│       ├── switch.js       # Switch & sync API
│       └── resources.js    # Resource sync API
└── client/
    ├── src/
    │   ├── App.vue
    │   ├── api.js
    │   └── components/
    │       ├── MachineCard.vue
    │       ├── EditProfileDialog.vue
    │       ├── CreateProfileDialog.vue
    │       ├── ResourceManager.vue
    │       └── SyncDialog.vue
    └── vite.config.js
```

## How It Works / 工作原理

- **Local machine**: Reads/writes files directly via `fs`
- **Remote machines**: Executes commands via SSH (`ssh2` library)
- **Profile detection**: Compares `env` block in `settings.json` with each `settings.json.*` file
- **Resource sync**: Uses `tar` + base64 encoding piped through SSH stdin

## License

MIT - [LICENSE](LICENSE)

## Author

**liuwu** - GitHub: [your-username](https://github.com/your-username)
