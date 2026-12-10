# 扫雷联机 · Wails3 桌面端 + 移动端 PWA + Docker 服务端

基于 **Go + Wails3 + React + TypeScript** 构建的多人实时合作扫雷应用（最多 8 人共享棋盘）。

- **仓库地址**：<https://github.com/quietseek/mines>
- **容器镜像**：`ghcr.io/quietseek/mines:latest`（自动构建 `linux/amd64` + `linux/arm64`）
- **桌面端（单文件集成 `bin/mines.exe`）**：Wails3 无边框原生应用，**内置本地联机服务端**，支持一键开启「局域网共享」供同 Wi-Fi 手机浏览器直连，也可随时切换连接任意远端 Docker 服务器。
- **远端 Docker 服务端 + Web/移动端 PWA**：纯 Go 无头服务端（`cmd/server`），托管响应式 React PWA，支持手机添加到主屏幕、长按插旗、滚轮/双指缩放拖拽大棋盘、在线房间实时列表与 WebRTC 语音。

## Docker 快速部署（推荐：拉取 GHCR 预构建镜像）

1. 将 `.env.example` 复制为 `.env`，填写至少 8 位的 `ADMIN_PASSWORD`：

```bash
cp .env.example .env
```

2. 拉取并启动服务：

```bash
docker compose pull
docker compose up -d
```

- 网页 / 移动端入口：`http://localhost:3000`
- 管理后台：`http://localhost:3000/admin`（账号 `admin`）
- 数据持久化卷：`mines-data` -> `/app/data/game.sqlite`（100% 兼容旧版 Node.js 版本的 SQLite 表结构与 scrypt 密码）

如需从本地源码自行构建镜像：

```bash
docker build -t mines:local .
```

## GitHub Actions 自动化构建

- **GHCR 多架构服务端镜像**（[.github/workflows/docker.yml](.github/workflows/docker.yml)）：
  - 推送至 `main`、发布 `v*` 标签或手动触发时自动运行服务端竞态测试，构建 `linux/amd64` + `linux/arm64` 镜像并推送至 `ghcr.io/quietseek/mines`（标签含 `latest`、版本号及 `sha-*`）。
- **三平台桌面端稳定包**（[.github/workflows/build.yml](.github/workflows/build.yml)）：
  - `main` 分支与 PR 自动执行前端类型检查、构建、`go vet` 与服务端测试；
  - 打 `v*` 标签（需与 `main.go` 中 `Version` 一致）或手动 `workflow_dispatch` 时，自动构建并上传 **macOS Universal (`.dmg`)**、**Windows x64 安装包与便携版 (`.exe`)**、**Linux amd64 (`.deb`)**，打 `v*` 标签时同步自动创建 GitHub Release。

## 构建桌面端（已内置本地服务端）

```bash
# 开发模式（热重载）
wails3 dev

# 构建生产版桌面端（自动生成图标、强类型绑定、构建前端并输出 bin/mines.exe）
wails3 build

# 打包安装包（Windows NSIS / MSIX）
wails3 package
```

如需构建期预设默认远端服务器地址：

```bash
VITE_DEFAULT_SERVER_URL=https://mines.example.com wails3 build
```

## 运行服务端测试

```bash
go test -v -race ./internal/server/...
```

## 目录结构

```text
main.go                     Wails3 桌面端入口（内嵌前端 + 内置本地服务端）
cmd/server/main.go          Docker 远端无头服务端入口
internal/desktop/           桌面端原生服务（内置本地服务、局域网共享、多服配置、无边框窗口控制）
internal/server/            Go 核心服务（SQLite、扫雷引擎、WS 房间、在线房间、WebRTC 信令、排行榜、后台）
frontend/                   共享 React + TypeScript + Vite + PWA 前端
.github/workflows/          GitHub Actions 自动测试与 GHCR 多架构镜像发布
Dockerfile                  Node + Go + Alpine 多架构精简镜像
compose.yaml                基于 GHCR 镜像的 Docker Compose 部署配置
```
