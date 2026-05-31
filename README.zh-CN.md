# CC-Switch Web

[English](./README.md)

Web 版 Claude Code 配置管理工具，用于多台 Linux 服务器的统一管理。支持管理 `~/.claude/settings.json` 配置方案、Skills、Agents、Plugins、Commands、Rules 等资源的查看、编辑、切换和跨机器同步。

无需桌面环境，以轻量 Web 服务运行，任意浏览器均可访问。

## 功能

- **仪表盘** — 实时显示各机器连接状态
- **配置管理** — 创建、编辑、删除、切换 `settings.json` 配置方案
- **跨机器同步** — 通过 SSH 将配置推送到指定机器
- **资源同步** — 跨机器同步 Skills、Agents、Plugins、Commands、Rules
- **自动备份** — 编辑和切换前自动备份旧配置
- **安全** — SSH 密码加密存储（AES-256-GCM），可选 Bearer Token 认证

## 快速开始

### 1. 克隆并安装

```bash
git clone https://github.com/LLW2026/cc-switch-web.git
cd cc-switch-web
chmod +x setup.sh
./setup.sh
```

或手动安装：

```bash
npm install
cd client && npm install && npm run build && cd ..
```

### 2. 启动

```bash
npm start
```

在浏览器中打开 `http://localhost:9100`。

### 3. 添加机器

- **本机**自动检测，始终可用
- 点击 Web 界面中的 **"+ 添加远程"** 通过 SSH 添加远程机器
- 远程机器配置存储在 `data/machines.json`（已 gitignore，自动加密）

## 配置

编辑 `config.json`（可选，从 `config.example.json` 复制）：

```json
{
  "port": 9100
}
```

| 字段 | 说明 | 默认值 |
|---|---|---|
| `port` | Web 服务端口 | `9100` |

### 环境变量

| 变量 | 说明 | 默认值 |
|---|---|---|
| `CC_TOKEN` | API 认证的 Bearer Token。未设置时 API **完全开放**（开发模式） | — |
| `CC_ORIGIN` | 允许的 CORS 来源。未设置时允许**所有来源** | — |
| `CC_DOCKER` | 设为 `true` 以 Docker 模式运行（仅远程机器，无本机检测） | `false` |
| `PORT` | 通过环境变量覆盖端口（优先于 `config.json`） | — |

### SSH 认证

远程机器支持三种认证方式：

| 方式 | 说明 |
|---|---|
| `auto` | 自动检测：SSH Agent → 指定密钥 → 默认密钥（`~/.ssh/id_ed25519`、`id_rsa` 等） |
| `key` | 使用指定的 SSH 私钥文件路径 |
| `password` | SSH 密码（使用 AES-256-GCM 加密存储） |

## Docker

```bash
docker compose up -d
```

Docker Compose 配置：
- 暴露端口 `9100`
- 挂载 `./data` 用于持久化机器配置
- 挂载 `~/.ssh`（只读）用于 SSH 密钥访问
- 自动设置 `CC_DOCKER=true`（不检测本机）

> **安全提示：** 挂载 `~/.ssh` 会给予容器访问宿主机 SSH 密钥的权限，请确保信任容器环境。

## 工作原理

- **本机**：通过 `fs` 模块直接读写文件
- **远程机器**：通过 [`ssh2`](https://github.com/mscdex/ssh2) 库执行 SSH 命令
- **配置检测**：比较 `settings.json` 和各 `settings.json.*` 文件的 `env` 块来判断活跃配置
- **资源同步**：使用 `tar` + base64 编码通过 SSH stdin 传输，高效可靠

## 项目结构

```
cc-switch-web/
├── config.example.json          # 示例配置
├── package.json                 # 服务端依赖
├── setup.sh                     # 一键安装脚本
├── start.sh                     # 启动脚本
├── Dockerfile                   # 多阶段 Docker 构建
├── docker-compose.yml           # Docker Compose 配置
├── server/
│   ├── index.js                 # Express 入口
│   ├── machines.js              # 机器配置管理 + 加密
│   ├── ssh.js                   # SSH 连接工具
│   ├── middleware.js            # 认证、参数校验、日志
│   └── routes/
│       ├── machines.js          # 机器 CRUD API
│       ├── profiles.js          # 配置方案 CRUD + 同步 API
│       ├── switch.js            # 配置切换 + 配置同步 API
│       └── resources.js         # 资源列表 + 同步 API
├── client/
│   ├── index.html               # SPA 入口
│   ├── vite.config.js           # Vite 构建配置
│   ├── src/
│   │   ├── App.vue              # 主应用组件
│   │   ├── api.js               # API 客户端（axios）
│   │   ├── main.js              # Vue 入口
│   │   └── components/
│   │       ├── MachineCard.vue          # 机器卡片（含配置列表）
│   │       ├── AddMachineDialog.vue     # 添加远程机器对话框
│   │       ├── EditMachineDialog.vue    # 编辑机器对话框
│   │       ├── CreateProfileDialog.vue  # 创建配置方案对话框
│   │       ├── EditProfileDialog.vue    # 编辑配置方案对话框
│   │       ├── ProfileSyncDialog.vue    # 配置同步目标选择
│   │       ├── SyncDialog.vue           # 配置同步目标选择
│   │       ├── ResourceManager.vue      # 资源浏览 + 同步
│   │       ├── ConfirmDialog.vue        # 确认对话框
│   │       └── Toast.vue                # 消息提示
│   └── tailwind.config.js
└── data/                        # 运行时数据（已 gitignore）
    ├── machines.json            # 远程机器配置（自动加密）
    └── .encryption-key          # AES-256-GCM 加密密钥（自动生成）
```

## 安全

- SSH 密码使用 **AES-256-GCM** 加密存储
- 加密密钥首次运行时自动生成（`data/.encryption-key`，权限 `0600`）
- `data/` 目录已 gitignore — 不会提交任何密钥
- 可选 Bearer Token 认证（通过 `CC_TOKEN` 环境变量）
- 路由参数使用正则校验，防止命令注入
- `claudeDir` 路径校验防止目录遍历

安全漏洞报告请参阅 [SECURITY.md](SECURITY.md)。

## 开发

```bash
# 终端 1：启动服务端
npm run dev

# 终端 2：启动 Vite 开发服务器（HMR + API 代理）
cd client && npm run dev
```

Vite 开发服务器会将 `/api` 请求代理到 `http://localhost:9100`。

> **提示：** 开发时如需自动重载，可安装 [nodemon](https://nodemon.io/)：`npx nodemon server/index.js`

## 许可证

[MIT](LICENSE) — Copyright (c) 2026 liuwu
