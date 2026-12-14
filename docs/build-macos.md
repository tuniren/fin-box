# macOS 本地构建

使用项目根目录的 `.nvmrc` 选择 Node.js 版本，然后安装依赖和 Electron 运行时：

```bash
nvm use
npm ci
npm run electron:install
npm run dev
```

`npm run build` 执行 TypeScript 检查并编译前端和主进程。`npm run dist:mac -- --publish never` 生成本机架构的 DMG 和 ZIP，不发布到 GitHub。

## Electron 下载缓慢或失败

Electron 42 提供项目内的 `install-electron` 命令。使用 `npm run electron:install`，避免依赖未安装完整时让 `npx` 下载 npm 上另一个同名包。

macOS 系统代理不一定会自动应用到 Node.js 下载器。可运行 `scutil --proxy` 查看系统代理，然后为当前命令设置代理。以下地址只是示例，应替换为本机有效的 HTTP 代理：

```bash
HTTPS_PROXY=http://127.0.0.1:7888 \
HTTP_PROXY=http://127.0.0.1:7888 \
ELECTRON_GET_USE_PROXY=1 npm run electron:install
```

下载器会校验文件并缓存在 `~/Library/Caches/electron`。已安装完整的运行时也可直接供打包使用，避免再次下载：

```bash
npm run dist:mac -- --publish never -c.electronDist=node_modules/electron/dist
```

## DMG 工具缺少 libintl.8.dylib

electron-builder 26.8.1 附带的 Intel DMG 工具在没有 Homebrew gettext 的机器上可能因缺少 `/usr/local/opt/gettext/lib/libintl.8.dylib` 而退出。可使用独立 Python 虚拟环境中的 dmgbuild，无需修改系统 Python 或安装 Homebrew：

```bash
python3 -m venv "$HOME/Library/Caches/fin-box-build/dmgbuild-venv"
"$HOME/Library/Caches/fin-box-build/dmgbuild-venv/bin/python" -m pip install dmgbuild==1.6.5

CUSTOM_DMGBUILD_PATH="$HOME/Library/Caches/fin-box-build/dmgbuild-venv/bin/dmgbuild" \
npm run dist:mac -- --publish never -c.electronDist=node_modules/electron/dist
```

需要可用的 `python3`。Intel Mac 可添加 `--x64`，Apple 芯片 Mac 可添加 `--arm64` 来明确指定架构。

项目默认使用最大压缩率；本地验证时可在打包参数末尾添加 `-c.compression=normal`，缩短 ZIP 压缩时间。

## 产物及更新元数据

产物位于 `release/`，包括 `mac/FinBox.app`（Intel）或 `mac-arm64/FinBox.app`（Apple 芯片）、DMG、ZIP 和 `latest-mac.yml`。没有 Apple 开发者证书时，生成的包仅用于本地测试，未完成开发者签名和公证。

后续发布 macOS 自动更新时，需要上传 `latest-mac.yml` 及其引用的 ZIP 等产物；Windows 的 `latest.yml` 仍需保留。仅构建本地包不会补齐 GitHub 上已有版本的 macOS 更新附件。
