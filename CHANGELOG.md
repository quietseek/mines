# 更新日志

每个版本发布时，GitHub Release 的说明取自本文件对应版本的小节，按「修复问题、新增功能、优化改进、下载地址」组织，没有内容的小节不写。发版前请先在这里补充内容。

## v2.0.4

<!-- 亮点：新增棋盘 ? 疑问标记、房主可控房间复活次数、个人资料头像设置与棋局图片导出，修复移动端顶栏溢出 -->

### 修复问题

- 修复移动端房间顶部信息栏在窄屏下右侧按钮被裁切溢出的问题（中窄屏收起进度轨道，手机端切换为紧凑双行自适应布局，并同步优化底部多按钮排版）。

### 新增功能

- **棋盘 `?` 疑问标记（兼容移动端）**：
  - 除「挖开」和「标旗」外新增「疑问（`?`）」标记模式；支持桌面端右键与移动端长按在 `空 → 标旗 → ? → 空` 间循环，亦支持键盘 `Q` / `?` 快捷键。
  - 疑问标记与旗子互斥，不占用剩余雷数配额，挖开或展开格子时自动清除。
- **房主可控的房间复活次数**：
  - 房间默认可复活 **1 次**，房主可在「房间状态」弹窗中按 `0 ~ 当前房间人数` 动态调整（成员离开导致人数减少时自动收敛上限，重开新一局自动沿用配置）。
  - 玩家挖开或和弦（chord）触雷且剩余复活次数大于 0 时，不翻开雷格、不揭露雷区真实情况，仅全员提醒与播放提示音并消耗一次复活；超出次数后触雷则结束本局。
- **个人资料、头像与密码管理**：
  - 支持随时修改昵称、用户名、个人简介与默认旗子颜色，提供多套内置预设头像与自定义图片上传，并支持账号安全修改密码（自动刷新会话令牌）。
  - 房间顶栏、成员列表、排行榜与管理后台同步展示玩家头像与昵称。
- **棋局高清图片导出与分享**：
  - 房间内支持一键将当前棋局渲染为高清 PNG 图片，支持切换深/浅色主题及开关标题栏、坐标轴与成员列表，支持复制到剪贴板或桌面端/浏览器直接保存到本地。

### 下载地址

| 平台 | 安装包 / 镜像 |
| --- | --- |
| macOS（Apple 芯片与 Intel 通用） | [Mines-2.0.4-mac-universal.dmg](https://github.com/quietseek/mines/releases/download/v2.0.4/Mines-2.0.4-mac-universal.dmg) |
| Windows 10 / 11（安装版） | [Mines-2.0.4-win-x64-setup.exe](https://github.com/quietseek/mines/releases/download/v2.0.4/Mines-2.0.4-win-x64-setup.exe) |
| Windows 10 / 11（便携版） | [Mines-2.0.4-win-x64-portable.exe](https://github.com/quietseek/mines/releases/download/v2.0.4/Mines-2.0.4-win-x64-portable.exe) |
| Linux（Debian / Ubuntu） | [Mines-2.0.4-linux-amd64.deb](https://github.com/quietseek/mines/releases/download/v2.0.4/Mines-2.0.4-linux-amd64.deb) |
| Docker 服务端（`amd64` / `arm64`） | `ghcr.io/quietseek/mines:2.0.4` |

> Windows 需要 WebView2 运行时（系统通常已自带，安装程序会自动补装）；Linux 需要 GTK 4 与 WebKitGTK 6.0（Ubuntu 24.04+ / Debian 13+）。

## v2.0.3

<!-- 亮点：优化桌面端全宽底栏布局与移动端动态栏高度，简化 Windows 默认安装目录 -->

### 修复问题

- 修复移动端底部动态栏纵向被压缩偏窄、右侧缩放百分比对齐偏移的问题。

### 优化改进

- **桌面端全宽底部栏**：底栏改为与顶栏一致的全宽贴底样式，并将操作按钮组（挖开/标旗、旗色、重开、语音、音量、成员、缩放）置于左侧，右侧展示实时动态、成员与回合信息；同时屏蔽棋盘间隙的浏览器右键菜单，左键点击已标旗格时避免无效请求。
- **简化 Windows 安装目录**：默认安装路径由 `Program Files\Mines\扫雷联机` 简化为 `Program Files\Mines`（不再追加中文目录名），且应用内自动更新会自动沿用当前实际安装目录静默覆盖升级。

### 下载地址

| 平台 | 安装包 / 镜像 |
| --- | --- |
| macOS（Apple 芯片与 Intel 通用） | [Mines-2.0.3-mac-universal.dmg](https://github.com/quietseek/mines/releases/download/v2.0.3/Mines-2.0.3-mac-universal.dmg) |
| Windows 10 / 11（安装版） | [Mines-2.0.3-win-x64-setup.exe](https://github.com/quietseek/mines/releases/download/v2.0.3/Mines-2.0.3-win-x64-setup.exe) |
| Windows 10 / 11（便携版） | [Mines-2.0.3-win-x64-portable.exe](https://github.com/quietseek/mines/releases/download/v2.0.3/Mines-2.0.3-win-x64-portable.exe) |
| Linux（Debian / Ubuntu） | [Mines-2.0.3-linux-amd64.deb](https://github.com/quietseek/mines/releases/download/v2.0.3/Mines-2.0.3-linux-amd64.deb) |
| Docker 服务端（`amd64` / `arm64`） | `ghcr.io/quietseek/mines:2.0.3` |

> Windows 需要 WebView2 运行时（系统通常已自带，安装程序会自动补装）；Linux 需要 GTK 4 与 WebKitGTK 6.0（Ubuntu 24.04+ / Debian 13+）。

## v2.0.2

<!-- 亮点：房间内支持自定义且互不相同的个人旗子颜色，桌面端底栏合并与棋盘自适应占满短边 -->

### 新增功能

- **房间内自定义唯一旗子颜色**：
  - 内置 12 种高区分度旗子配色，适配深色与浅色双主题；进入房间自动分配不重复颜色，并记住个人偏好色。
  - 支持在底部「旗色」按钮或成员列表中随时更换旗子颜色，已占用颜色自动标注对应成员并禁用，换色后棋盘上本人已插旗帜实时同步变色。
  - 棋盘旗格按标记玩家着色并支持悬浮查看标记人，底栏与成员列表同步展示每位成员的旗色标识。

### 优化改进

- **桌面端统一底部栏**：将原本上下叠放的实时动态条与操作栏合并为同一条单行浮条，界面更紧凑协调，并释放更多纵向棋盘视野（移动端保留双段触控布局）。
- **棋盘默认自适应占满短边**：移除桌面端单格低尺寸上限，按窗口可用空间自动贴合占满短边；同时在桌面端底栏新增 `-` / `100%` / `+` 缩放控制按钮（支持 `45% – 250%` 调节及一键还原）。

### 下载地址

| 平台 | 安装包 / 镜像 |
| --- | --- |
| macOS（Apple 芯片与 Intel 通用） | [Mines-2.0.2-mac-universal.dmg](https://github.com/quietseek/mines/releases/download/v2.0.2/Mines-2.0.2-mac-universal.dmg) |
| Windows 10 / 11（安装版） | [Mines-2.0.2-win-x64-setup.exe](https://github.com/quietseek/mines/releases/download/v2.0.2/Mines-2.0.2-win-x64-setup.exe) |
| Windows 10 / 11（便携版） | [Mines-2.0.2-win-x64-portable.exe](https://github.com/quietseek/mines/releases/download/v2.0.2/Mines-2.0.2-win-x64-portable.exe) |
| Linux（Debian / Ubuntu） | [Mines-2.0.2-linux-amd64.deb](https://github.com/quietseek/mines/releases/download/v2.0.2/Mines-2.0.2-linux-amd64.deb) |
| Docker 服务端（`amd64` / `arm64`） | `ghcr.io/quietseek/mines:2.0.2` |

> Windows 需要 WebView2 运行时（系统通常已自带，安装程序会自动补装）；Linux 需要 GTK 4 与 WebKitGTK 6.0（Ubuntu 24.04+ / Debian 13+）。

## v2.0.1

<!-- 亮点：新增桌面端应用内自动更新，默认服务端口调整为 3654 -->

### 新增功能

- **桌面端应用内自动更新**：
  - 启动时静默检查 GitHub Releases 最新版本（6 小时本地缓存，支持顶栏红点提醒与手动刷新）。
  - 支持在「关于与更新」弹窗内实时显示下载进度，一键下载并自动安装重启（Windows NSIS 静默更新、macOS `.dmg` 无感替换 `.app`、Linux `pkexec dpkg -i` 升级）；便携版与开发构建自动引导前往下载页。

### 优化改进

- 将服务端、桌面端内置本地服务、Docker 镜像、Docker Compose 与前端默认连接端口由 `3000` 统一调整为 `3654`，减少与本机常见端口的冲突。

### 下载地址

| 平台 | 安装包 / 镜像 |
| --- | --- |
| macOS（Apple 芯片与 Intel 通用） | [Mines-2.0.1-mac-universal.dmg](https://github.com/quietseek/mines/releases/download/v2.0.1/Mines-2.0.1-mac-universal.dmg) |
| Windows 10 / 11（安装版） | [Mines-2.0.1-win-x64-setup.exe](https://github.com/quietseek/mines/releases/download/v2.0.1/Mines-2.0.1-win-x64-setup.exe) |
| Windows 10 / 11（便携版） | [Mines-2.0.1-win-x64-portable.exe](https://github.com/quietseek/mines/releases/download/v2.0.1/Mines-2.0.1-win-x64-portable.exe) |
| Linux（Debian / Ubuntu） | [Mines-2.0.1-linux-amd64.deb](https://github.com/quietseek/mines/releases/download/v2.0.1/Mines-2.0.1-linux-amd64.deb) |
| Docker 服务端（`amd64` / `arm64`） | `ghcr.io/quietseek/mines:2.0.1` |

> Windows 需要 WebView2 运行时（系统通常已自带，安装程序会自动补装）；Linux 需要 GTK 4 与 WebKitGTK 6.0（Ubuntu 24.04+ / Debian 13+）。

## v2.0.0

<!-- 亮点：基于 Go + Wails3 + React + TypeScript 全面重构，支持三平台桌面端内置本地服、移动端 PWA 与 Docker 多架构部署 -->

### 新增功能

- **Wails3 原生桌面端（一体化内置本地服）**：
  - 无边框窗口与右侧红绿灯窗口控制，支持顶栏拖拽移动与双击最大化/还原。
  - 桌面端内置完整 Go 联机服务端，开箱即用；支持一键开启「局域网共享」并自动筛选展示本机局域网地址，同 Wi-Fi 手机浏览器可直接扫码/直连联机。
  - 支持在登录页与顶栏随时管理、探测并切换多台远端 Docker 服务器，各服登录会话独立持久化。
- **Go 纯静态联机服务端与 Docker 多架构镜像**：
  - 采用纯 Go SQLite（`modernc.org/sqlite`，零 CGO）与原生 WebSocket 重写完整服务端，100% 兼容旧版 Node.js 版本的 SQLite 表结构与 `scrypt` 密码哈希。
  - 发布多架构容器镜像 `ghcr.io/quietseek/mines`（`linux/amd64` + `linux/arm64`），支持一条 `docker run` 命令或 Docker Compose 极速部署。
- **全新 React + TypeScript 响应式界面与移动端 PWA**：
  - 沿用温润深炭灰（`#191b1d`）配色并提供深/浅色双主题切换，大幅精简提示文案，采用克制利落的小圆角仪器风格。
  - 完整重构多人扫雷棋盘（含 `A–AD` / `1–16` 坐标、滚轮与双指捏合缩放、鼠标拖拽平移、手机长按插旗）、大厅实时在线房间横排列表、Web Audio 合成音效、WebRTC 房间语音、多难度排行榜与全宽管理后台。

### 下载地址

| 平台 | 安装包 / 镜像 |
| --- | --- |
| macOS（Apple 芯片与 Intel 通用） | [Mines-2.0.0-mac-universal.dmg](https://github.com/quietseek/mines/releases/download/v2.0.0/Mines-2.0.0-mac-universal.dmg) |
| Windows 10 / 11（安装版） | [Mines-2.0.0-win-x64-setup.exe](https://github.com/quietseek/mines/releases/download/v2.0.0/Mines-2.0.0-win-x64-setup.exe) |
| Windows 10 / 11（便携版） | [Mines-2.0.0-win-x64-portable.exe](https://github.com/quietseek/mines/releases/download/v2.0.0/Mines-2.0.0-win-x64-portable.exe) |
| Linux（Debian / Ubuntu） | [Mines-2.0.0-linux-amd64.deb](https://github.com/quietseek/mines/releases/download/v2.0.0/Mines-2.0.0-linux-amd64.deb) |
| Docker 服务端（`amd64` / `arm64`） | `ghcr.io/quietseek/mines:2.0.0` |

> Windows 需要 WebView2 运行时（系统通常已自带，安装程序会自动补装）；Linux 需要 GTK 4 与 WebKitGTK 6.0（Ubuntu 24.04+ / Debian 13+）。
