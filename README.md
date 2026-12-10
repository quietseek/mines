<h1 align="center">扫雷联机 · Mines</h1>

<p align="center"><b>多人实时合作扫雷应用</b><br>基于 Go + Wails3 + React + TypeScript，桌面端内置本地服，移动端直连 PWA，服务端单二进制 Docker 部署</p>

<div align="center">
  <a href="https://github.com/quietseek/mines/actions/workflows/build.yml"><img alt="Desktop Build" src="https://github.com/quietseek/mines/actions/workflows/build.yml/badge.svg"></a>
  <a href="https://github.com/quietseek/mines/actions/workflows/docker.yml"><img alt="Docker Image" src="https://github.com/quietseek/mines/actions/workflows/docker.yml/badge.svg"></a>
  <a href="https://github.com/quietseek/mines/releases"><img alt="Release" src="https://img.shields.io/github/v/release/quietseek/mines"></a>
  <a href="LICENSE"><img alt="License: MIT" src="https://img.shields.io/badge/license-MIT-blue"></a>
  <img alt="Go Version" src="https://img.shields.io/github/go-mod/go-version/quietseek/mines">
  <img alt="Platforms" src="https://img.shields.io/badge/platform-macOS%20%7C%20Windows%20%7C%20Linux%20%7C%20Docker-lightgrey">
</div>

---

## 功能概览

### 实时协作与棋盘
- 最多 **8 人共享同一张棋盘**，服务端统一判定，未结束前绝不下发隐藏格地雷与数字。
- **首击安全**（首次点击格及相邻 8 格必无雷），支持空白自动展开与数字格双击 / 中键快速展开。
- **实时在线房间列表**：大厅直接查看当前活跃房间、房主与人数，一键加入；支持房间邀请链接自动入房。
- **内置 Web Audio 合成音效**与 **WebRTC 房间语音**（按需加入、说话脉冲指示、静音、队友音量与 coturn 中继凭据）。
- **多维度排行榜**：按综合与四个难度分别统计胜局、胜率、累计挖格与最快合作通关用时。

### 桌面端与移动端
- **桌面端一体化**：Wails3 无边框原生客户端（右侧红绿灯窗口控制、深/浅双主题），**内置本地联机服务端**，开箱即玩；一键开启「局域网共享」即可让同 Wi-Fi 下的手机浏览器直接连入联机，也可随时切换连接任意远端 Docker 服务器。
- **移动端 PWA**：服务端直接托管响应式前端，支持添加到手机主屏幕、**长按插旗（带触觉反馈）**、双指捏合缩放与大棋盘流畅滑动。

### 账号与后台管理
- **邀请制注册**：每位用户拥有独立 12 位邀请码；管理员固定为 `admin`，可在 `/admin` 管理账号、关闭房间、发布公告、切换维护模式并查看操作审计记录。
- **平滑迁移兼容**：纯 Go SQLite（`modernc.org/sqlite`，零 CGO），完整兼容旧版 Node.js 版本的表结构与 `scrypt` 密码哈希，保留原有数据卷即可无缝升级。

---

## 难度与操作

| 难度 | 尺寸 | 地雷数 | 安全格数 |
| --- | --- | --- | --- |
| 轻松 | 9 × 9 | 10 | 71 |
| 经典 | 12 × 12 | 26 | 118 |
| 挑战 | 16 × 16 | 50 | 206 |
| 地狱 | 30 × 16 | 99 | 381 |

| 平台 | 挖开 | 标旗 / 取消 | 快速展开 | 缩放 / 平移 |
| --- | --- | --- | --- | --- |
| 桌面端 | 左键 / `Enter` / `Space` | 右键 / `F` | 双击数字 / 中键 / `X` | 滚轮缩放、左键按住拖动 |
| 移动端 | 挖开模式点击 | 标旗模式点击 / **长按棋格** | 点击已翻开数字格 | 双指捏合缩放、单指滑动 |

---

## 桌面端安装

从 [Releases](https://github.com/quietseek/mines/releases) 下载对应平台的安装包：

| 系统 | 安装包 | 运行环境 |
| --- | --- | --- |
| macOS（Apple Silicon / Intel 通用） | `Mines-<版本>-mac-universal.dmg` | macOS 12+ |
| Windows | `Mines-<版本>-win-x64-setup.exe` / `portable.exe` | Windows 10/11（WebView2 运行时） |
| Linux | `Mines-<版本>-linux-amd64.deb` | GTK 4 + WebKitGTK 6.0（Ubuntu 24.04+ / Debian 13+） |

> [!NOTE]
> 当前安装包未经代码签名：
> - **macOS**：首次打开如提示「无法验证开发者」或「已损坏」，请在终端执行 `xattr -cr /Applications/mines.app` 后重试。
> - **Windows**：如弹出 SmartScreen 提示，点击「更多信息 → 仍要运行」。

---

## Docker 服务端部署

推荐使用 GitHub Container Registry 自动构建的多架构镜像（支持 `linux/amd64` 与 `linux/arm64`）：

```text
ghcr.io/quietseek/mines:latest
```

### 方式一：一条命令部署（`docker run`）

将 `你的管理员密码` 替换为 8–128 位自定义密码后直接运行：

```bash
docker run -d \
  --name minesweeper \
  --restart unless-stopped \
  -p 3000:3000 \
  -e ADMIN_PASSWORD="你的管理员密码" \
  -v mines-data:/app/data \
  ghcr.io/quietseek/mines:latest
```

### 方式二：Docker Compose 部署（推荐）

无需克隆仓库，直接新建 `compose.yaml`：

```yaml
services:
  minesweeper:
    image: ghcr.io/quietseek/mines:latest
    container_name: minesweeper
    restart: unless-stopped
    init: true
    ports:
      - "3000:3000"
    environment:
      ADMIN_PASSWORD: "你的管理员密码" # 首次启动必填（8-128位）
      COOKIE_SECURE: "false"          # HTTPS 反代部署时改为 true
      PUBLIC_ORIGIN: ""               # 例如 https://mines.example.com
      VOICE_STUN_URLS: "stun:stun.cloudflare.com:3478"
    volumes:
      - mines-data:/app/data
    mem_limit: 256m
    cpus: 1
    security_opt:
      - no-new-privileges:true

volumes:
  mines-data:
```

然后拉取并启动：

```bash
docker compose pull && docker compose up -d
```

如使用本仓库自带的 [compose.yaml](compose.yaml)，先执行 `cp .env.example .env` 填写 `ADMIN_PASSWORD` 后运行上述命令即可。

启动后访问：
- 网页 / 移动端入口：`http://localhost:3000`
- 管理后台：`http://localhost:3000/admin`（账号 `admin`，初始密码为配置的 `ADMIN_PASSWORD`）

> [!IMPORTANT]
> - `ADMIN_PASSWORD` 仅在首次初始化 `admin` 账号时生效，后续重启不会覆盖数据库中的密码；修改密码请在管理后台操作。
> - SQLite 数据持久化在命名卷 `mines-data`（`/app/data/game.sqlite`），更新镜像或重建容器不会丢失数据。
> - 浏览器 WebRTC 语音需要 **HTTPS**（本机 `localhost` 除外）；跨公网 NAT 建议额外配置 `coturn` 中继。

### 环境变量

| 变量 | 默认值 | 说明 |
| --- | --- | --- |
| `MINES_IMAGE` | `ghcr.io/quietseek/mines:latest` | 容器镜像地址 |
| `PORT` | `3000` | 宿主机映射端口（容器内固定监听 `3000`） |
| `ADMIN_PASSWORD` | *首次必填* | 初始化 `admin` 管理员密码（8–128 位） |
| `COOKIE_SECURE` | `false` | HTTPS 反向代理部署时设为 `true` |
| `PUBLIC_ORIGIN` | 空 | 规范外部来源，例如 `https://mines.example.com`（不带末尾斜杠） |
| `CORS_ORIGINS` | 空 | 额外允许的跨域来源（逗号分隔）；Wails3 桌面端默认已放行 |
| `VOICE_STUN_URLS` | `stun:stun.cloudflare.com:3478` | STUN 服务列表（逗号分隔），纯局域网可留空 |
| `VOICE_TURN_URLS` | 空 | 可选外部 `coturn` 地址列表 |
| `VOICE_TURN_SECRET` | 空 | 与 `coturn` 一致的共享密钥（至少 16 位） |
| `VOICE_RELAY_ONLY` | `false` | 为 `true` 时强制仅走 TURN 中继 |

如需从源码自行构建容器镜像：

```bash
docker build -t mines:local .
```

---

## 本地开发与构建

环境要求：**Go 1.26+**、**Node.js 22+**、**Wails CLI v3.0.0**。

```bash
# 1. 启动桌面端热重载开发模式
wails3 dev

# 2. 构建生产版桌面端（输出至 bin/）
wails3 build

# 3. 打包当前平台安装程序（Windows NSIS / macOS / Linux）
wails3 package

# 4. 仅运行无头 Go 服务端（本地调试 Web / 移动端）
cd frontend && npm ci && npm run build && cd ..
go run ./cmd/server

# 5. 运行服务端全量竞态测试
go test -v -race ./internal/server/...
```

如需在桌面端编译期预设默认远端服务器地址：

```bash
VITE_DEFAULT_SERVER_URL=https://mines.example.com wails3 build
```

---

## CI/CD 工作流

| 工作流 | 触发条件 | 产物 |
| --- | --- | --- |
| [.github/workflows/docker.yml](.github/workflows/docker.yml) | 推送 `main` / `v*` 标签 / 手动触发 | `ghcr.io/quietseek/mines`（`linux/amd64`, `linux/arm64`） |
| [.github/workflows/build.yml](.github/workflows/build.yml) | PR 与 `main` 检查；`v*` 标签 / 手动触发打包 | macOS `.dmg`、Windows 安装包 & 便携版、Linux `.deb` 及 GitHub Release |

> [!TIP]
> 发布新版本时，先同步更新 `main.go` 中的 `const Version` 与 `build/config.yml` 中的 `version`，再推送对应标签（例如 `git tag v2.0.0 && git push origin v2.0.0`），工作流会自动发布三平台安装包与对应版本镜像。

---

## 参与贡献

欢迎通过 [Issues](https://github.com/quietseek/mines/issues) 反馈问题或提出建议，也欢迎提交 Pull Request：

1. Fork 本仓库并从 `main` 创建功能分支。
2. 按[本地开发与构建](#本地开发与构建)准备环境，使用 `wails3 dev` 验证改动。
3. 提交前确保后端测试与前端类型检查通过：

```bash
go test -race ./internal/server/...
cd frontend && npm run build
```

## 许可

本项目基于 [MIT License](LICENSE) 开源。
