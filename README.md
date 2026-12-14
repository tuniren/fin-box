# FinBox 盯盘软件

## 下载
https://github.com/tuniren/fin-box/releases

1. FinBox-Setup-x.x.x-win-x64.exe（标准安装版）（推荐安装）
2. FinBox-Portable-x.x.x-win-x64.exe（便携免安装版）

macOS 安装包格式为 `.dmg` 或 `.zip`；请以 Releases 实际提供的附件为准，Intel Mac 选择 x64，Apple 芯片 Mac 选择 arm64。

## 功能简要说明

> 以下图片为 README 展示用样例路径，可将实际截图放到 `docs/screenshots` 目录后替换文件名或图片内容。

### 自选盯盘

展示自选分组、行情涨跌幅、账户盈亏和底部市场状态栏，适合日常快速查看重点股票。

![自选盯盘](docs/screenshots/image.png)

### 个股详情与笔记

查看个股实时行情、持仓明细、标签管理，并在右侧记录策略笔记和每日复盘。

![个股详情与笔记](docs/screenshots/detail.png)

### 分时与 K 线图表

独立 K 线窗口

![独立 K 线窗口](docs/screenshots/k.png)

股票详情页内提供“概览”和“分时”两个标签，切换到“分时”可独立查看盘中走势；切回概览保留未保存的标签和持仓编辑内容。

分时默认使用腾讯自选股 WebSocket 推送，页面简要标注数据源和连接状态，悬停数据源可查看推送及 HTTP 补齐时间。断线时常驻红色提示，显示尝试次数和重连倒计时，并自动重连（重试间隔逐步增加，最长 30 秒），提供“立即重连”按钮；保持 WebSocket 模式，HTTP 只补齐历史和缺失分时。也可手动选择 HTTP 轮询模式。图表操作说明收在问号图标的悬停提示中。

价格、均价与成交量共用时间轴，左侧显示价格、右侧显示相对昨收的涨跌幅。悬停显示对应分钟读数，鼠标位于图表内时可直接滚轮缩放，并支持缩放按钮、拖动平移和双击/“全天复位”。图表默认展示完整交易时段，不使用底部范围滑块；缩放只调整可视范围，保留全部已获取的分时数据。

分时和日 / 周 / 月 K 线支持神奇九转；分时另提供 OBV 积累与价格通道放量突破的“积 / 突”标记，可单独开关和调整参数。计算规则、开源参考及数据适用范围见[技术指标说明](docs/technical-indicators.md)。

WebSocket 地址为 `wss://proxy.finance.qq.com/peasy/pgw/push/web`，使用腾讯网页的 `quote_qt` 订阅协议，推送实时行情增量并聚合至对应分钟。历史来自 `https://web.ifzq.gtimg.cn/appstock/app/minute/query`，首次打开、重连成功、发现缺失分钟及每分钟校准时补齐，保留晚于补齐请求的推送数据。连接跟随系统 HTTP/HTTPS 代理，退出分时页后释放订阅。

![分时图](docs/screenshots/minute.png)

### 行业板块走势

打开 A 股详情可查看腾讯行业归属，在多个行业层级之间切换，并展开当日板块分时。默认选择最细一级行业，手动选择会保存。

详情中的“在股价附近展示”和“在浮动窗口展示”可分别开启行业涨跌幅展示，仅显示带正负号、两位小数的百分比数值（如 `+0.65`），不展示板块名称和百分号；自选列表、个股详情、自选浮窗和伪装浮窗共享所选板块。两个开关默认关闭。

在“设置 → 自选浮窗 → 行业板块”中，也可逐只股票控制展示并选择行业，同时提供仅作用于自选浮窗的总显示开关。没有可选行业时，请先打开该股票详情获取归属。

行业归属写入本地选股配置，仅在每天首次打开该股票详情时更新；板块行情跟随全局股价刷新配置，多个股票和窗口共享请求与缓存。

### 自选浮窗主题

在“设置 → 自选浮窗 → 配置方案”中切换内置主题：simple、sublime、赛博朋克、北欧、德古拉、纸墨、护眼绿、琥珀终端、落日余晖。新主题包含浅色、深色和等宽字体配色，涨跌幅与收益采用红涨绿跌。

macOS 使用独立的自选浮窗实现：顶部短条拖动位置，右下角调整大小，列表区域可用触控板或鼠标滚轮滚动。仅首次打开时适应内容；行情刷新、切换排列和修改字号都不会覆盖手动尺寸。Windows 继续使用现有浮窗。原生窗口回归验证：`npm run build && npm run test:mac-watch-float`，仅构建调试资源，不生成安装包。

切换主题会立即应用字体、颜色、背景透明度和边框；也可以调整后另存为自定义配置。已有配置会自动补齐新主题，当前选中的样式保持不变。

### 7X24 资讯

聚合市场资讯列表，方便在盯盘过程中快速关注市场动态。

![资讯](docs/screenshots/7x24.png)

## 版本号说明

版本号采用 `x.y.z` 格式：

- `x`：大版本号，表示存在重大功能、架构或兼容性变化。
- `y`：功能版本号，表示新增功能，并保持向后兼容。
- `z`：Bug 修复版本号，表示修复问题，并保持向后兼容。

## 版本规划

### 1.1.0

- [ ] 个股执行策略笔记。
- [ ] 持股支持输入购入日期，该日期为可选项，不填写也可以。
- [ ] 支持在个股中记录日常笔记。

## 技术栈

- Electron `42.2.0`
- React + TypeScript
- Vite
- esbuild
- YAML 配置文件

## 环境要求

- Node.js 22 或更高版本
- npm 10 或更高版本

当前开发机器已验证版本：

- Node.js `v22.21.1`
- npm `11.15.0`

## 安装依赖

进入项目目录：

```bash
cd fin-box
npm install
npm run electron:install
```

Electron 42 的运行时需单独下载；`npm run electron:install` 使用项目锁定的 Electron 安装器，下载完成后再运行 `npm run dev`。下载失败时可重试该命令。

## macOS 界面缩放

主窗口与独立图表窗口支持通过系统菜单“View”或 `⌘+`（也可用 `⌘=`）/ `⌘−` / `⌘0` 放大、缩小、恢复界面大小，缩放范围为 50%–300%。也支持触控板双指捏合放大（最高 3 倍），`⌘0` 可同时重置捏合缩放。浮窗保持原有字号和尺寸。键盘缩放时，原生交通灯按钮和标题栏保持固定大小。

运行 `npm run build` 后，可通过 `npm run test:mac-zoom` 验证菜单、快捷键、捏合及窗口隔离；该测试使用独立配置并禁用行情网络请求。

## 配置文件

在 Windows 上通常位于：

```text
%APPDATA%\fin-box\config.yaml
```

其他系统通常位于：

```text
macOS: ~/Library/Application Support/fin-box/config.yaml
Linux: ~/.config/fin-box/config.yaml
```

应用首次启动会自动生成默认配置。也可以在应用中打开File -> open config。

## 打包为平台可执行程序

项目使用 `electron-builder` 打包。首次使用前先安装依赖：

```bash
npm install
```

只生成当前平台的解包目录，适合快速检查打包内容：

```bash
npm run pack
```

生成当前平台的安装包/可执行程序：

```bash
npm run dist
```

按指定平台打包：

```bash
npm run dist:win
npm run dist:mac
npm run dist:linux
```

macOS 的 Electron 下载、系统代理及 DMG 打包故障处理见 [macOS 构建说明](docs/build-macos.md)。

打包产物默认输出到 `release` 目录。

常见产物：

- Windows：`FinBox-1.0.0-win-x64.exe`，包含 NSIS 安装包和 portable 可执行程序
- macOS：`.dmg` 和 `.zip`
- Linux：`.AppImage` 和 `.deb`

注意：

- 通常只能在当前系统上稳定打包当前平台。Windows 上适合打包 Windows，macOS 上适合打包 macOS。
- macOS 签名、公证，以及 Windows 代码签名需要额外证书配置；未配置时仍可生成本地测试包，但系统可能提示未知开发者。
- 如果修改版本号，产物文件名中的版本会跟随 `package.json` 的 `version`。

