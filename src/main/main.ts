import { app, BrowserWindow, globalShortcut, ipcMain, Menu, nativeImage, net, shell, Tray } from "electron";
import { autoUpdater } from "electron-updater";
import fs from "node:fs";
import path from "node:path";
import { AppCore } from "./core";
import { clearRequestLogs, getRequestLogs, onRequestLogsChanged } from "./requestLog";
import { openTencentMinuteSocket, TencentMinuteFeed } from "./tencentMinute";
import { fetchTencentMinuteData } from "./sina";
import { createMacWatchFloatWindow, fitMacWatchFloatWindow, isMacWatchFloatWindow, resizeMacWatchFloatWindow } from "./macWatchFloat";
import type { MinuteFeedMode } from "../shared/types";
import type { AppConfig, KLinePoint, KLineScale, MottoConfig, NoteTreeItem, Position, StockJournalNote, UpdateStatus, WatchFloatColumn, WatchFloatConfig } from "../shared/types";

process.env.ELECTRON_DISABLE_SECURITY_WARNINGS = "true";

const APP_USER_MODEL_ID = "com.finbox.desktop";

app.setName("FinBox");
if (process.platform === "win32") {
  app.setAppUserModelId(APP_USER_MODEL_ID);
}

const singleInstanceLock = app.requestSingleInstanceLock();
if (!singleInstanceLock) {
  app.quit();
}

let mainWindow: BrowserWindow | undefined;
let camouflageFloatWindow: BrowserWindow | undefined;
let watchlistFloatWindow: BrowserWindow | undefined;
let mottoFloatWindow: BrowserWindow | undefined;
let tray: Tray | undefined;
let isQuitting = false;
let core: AppCore;
const klineWindows = new Map<string, BrowserWindow>();
let appIcon: Electron.NativeImage | undefined;
const minuteFeeds = new Map<string, TencentMinuteFeed>();
function stopMinuteFeeds(owner: number) {
  for (const [key, feed] of minuteFeeds) {
    if (key.startsWith(`${owner}:`)) { feed.stop(); minuteFeeds.delete(key); }
  }
}

onRequestLogsChanged((logs) => {
  BrowserWindow.getAllWindows().forEach((window) => {
    if (!window.isDestroyed()) window.webContents.send("request-logs", logs);
  });
});

function notesRoot(): string {
  return path.join(app.getPath("userData"), "notes");
}

function ensureNotesRoot(): string {
  const root = notesRoot();
  fs.mkdirSync(root, { recursive: true });
  return root;
}

function normalizeRelativeNotePath(notePath: string): string {
  return notePath.replace(/\\/g, "/").replace(/^\/+/, "");
}

function resolveNotePath(notePath = ""): string {
  const root = ensureNotesRoot();
  const normalized = normalizeRelativeNotePath(notePath);
  const resolved = path.resolve(root, normalized);
  const relative = path.relative(root, resolved);
  if (relative.startsWith("..") || path.isAbsolute(relative)) {
    throw new Error("Note path is outside the notes folder.");
  }
  return resolved;
}

function noteRelativePath(absolutePath: string): string {
  return path.relative(notesRoot(), absolutePath).replace(/\\/g, "/");
}

function sanitizeNoteName(name: string, type: "file" | "directory"): string {
  const trimmed = name.trim().replace(/[<>:"/\\|?*\x00-\x1f]/g, "-");
  if (!trimmed || trimmed === "." || trimmed === "..") {
    throw new Error("Enter a valid name.");
  }
  return type === "file" && !trimmed.toLowerCase().endsWith(".md") ? `${trimmed}.md` : trimmed;
}

function readNotesTree(): NoteTreeItem[] {
  const root = ensureNotesRoot();
  return fs.readdirSync(root, { withFileTypes: true })
    .filter((entry) => entry.isDirectory() || (entry.isFile() && entry.name.toLowerCase().endsWith(".md")))
    .sort(compareNoteEntries)
    .map((entry) => readNoteEntry(path.join(root, entry.name), entry));
}

function readNoteEntry(absolutePath: string, entry: fs.Dirent): NoteTreeItem {
  if (entry.isDirectory()) {
    const children = fs.readdirSync(absolutePath, { withFileTypes: true })
      .filter((child) => child.isDirectory() || (child.isFile() && child.name.toLowerCase().endsWith(".md")))
      .sort(compareNoteEntries)
      .map((child) => readNoteEntry(path.join(absolutePath, child.name), child));
    return { name: entry.name, path: noteRelativePath(absolutePath), type: "directory", children };
  }
  return { name: entry.name, path: noteRelativePath(absolutePath), type: "file" };
}

function compareNoteEntries(left: fs.Dirent, right: fs.Dirent): number {
  if (left.isDirectory() !== right.isDirectory()) return left.isDirectory() ? -1 : 1;
  return left.name.localeCompare(right.name, undefined, { numeric: true, sensitivity: "base" });
}

function getAppIcon(): Electron.NativeImage {
  if (appIcon && !appIcon.isEmpty()) return appIcon;

  const icoIconPath = path.join(app.getAppPath(), "public", "assets", "app-icon.ico");
  if (fs.existsSync(icoIconPath)) {
    appIcon = nativeImage.createFromPath(icoIconPath);
  }

  if (!appIcon || appIcon.isEmpty()) {
    const svgIconPath = path.join(app.getAppPath(), "public", "assets", "app-icon.svg");
    if (fs.existsSync(svgIconPath)) {
      const svg = fs.readFileSync(svgIconPath, "utf8");
      appIcon = nativeImage.createFromDataURL(`data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`);
    }
  }

  if (!appIcon || appIcon.isEmpty()) {
    const fallbackIconPath = path.join(app.getPath("userData"), "app-icon-svg.ico");
    if (!fs.existsSync(fallbackIconPath)) {
      fs.writeFileSync(fallbackIconPath, createVSCodeStyleIco());
    }
    appIcon = nativeImage.createFromPath(fallbackIconPath);
  }

  return appIcon;
}
function createIcoFromSvgContent(svg: string): Buffer {
  const background = readSvgColor(svg, /<rect[^>]*fill="([^"]+)"/, [0, 0, 0, 0]);
  const primary = readSvgColor(svg, /<path[^>]*fill="([^"]+)"/, [0, 0, 0, 255]);
  const width = 32;
  const height = 32;
  const pixels = new Uint8ClampedArray(width * height * 4);

  fillPolygon(pixels, width, height, [[0, 0], [256, 0], [256, 256], [0, 256]], background);
  fillPolygon(pixels, width, height, [[188, 28], [70, 137], [32, 108], [14, 123], [69, 173], [188, 28]], withAlpha(primary, 42));
  fillPolygon(pixels, width, height, [[188, 228], [70, 119], [32, 148], [14, 133], [69, 83], [188, 228]], withAlpha(primary, 72));
  fillPolygon(pixels, width, height, [[188, 28], [238, 52], [238, 204], [188, 228]], withAlpha(primary, 235));
  clearPolygon(pixels, width, height, [[188, 70], [217, 84], [217, 172], [188, 186]]);

  return createIcoFromPixels(pixels, width, height);
}

function readSvgColor(svg: string, pattern: RegExp, fallback: number[]): number[] {
  const match = svg.match(pattern);
  if (!match) return fallback;
  return parseColor(match[1], fallback);
}

function parseColor(value: string, fallback: number[]): number[] {
  const normalized = value.trim().toLowerCase();
  if (normalized === "#fff" || normalized === "white") return [255, 255, 255, 255];
  if (normalized === "#000" || normalized === "black") return [0, 0, 0, 255];
  const longHex = normalized.match(/^#([0-9a-f]{6})$/);
  if (!longHex) return fallback;
  const hex = longHex[1];
  return [parseInt(hex.slice(0, 2), 16), parseInt(hex.slice(2, 4), 16), parseInt(hex.slice(4, 6), 16), 255];
}

function withAlpha(rgba: number[], alpha: number): number[] {
  return [rgba[0], rgba[1], rgba[2], alpha];
}

function createVSCodeStyleIco(): Buffer {
  const width = 32;
  const height = 32;
  const pixels = new Uint8ClampedArray(width * height * 4);

  fillPolygon(pixels, width, height, [[188, 28], [70, 137], [32, 108], [14, 123], [69, 173], [188, 28]], [0, 0, 0, 120]);
  fillPolygon(pixels, width, height, [[188, 228], [70, 119], [32, 148], [14, 133], [69, 83], [188, 228]], [0, 0, 0, 170]);
  fillPolygon(pixels, width, height, [[188, 28], [238, 52], [238, 204], [188, 228]], [0, 0, 0, 255]);
  clearPolygon(pixels, width, height, [[188, 70], [217, 84], [217, 172], [188, 186]]);

  return createIcoFromPixels(pixels, width, height);
}

function createIcoFromPixels(pixels: Uint8ClampedArray, width: number, height: number): Buffer {
  const headerSize = 40;
  const xorSize = width * height * 4;
  const maskStride = Math.ceil(width / 32) * 4;
  const maskSize = maskStride * height;
  const imageSize = headerSize + xorSize + maskSize;
  const buffer = Buffer.alloc(6 + 16 + imageSize);

  buffer.writeUInt16LE(0, 0);
  buffer.writeUInt16LE(1, 2);
  buffer.writeUInt16LE(1, 4);
  buffer.writeUInt8(width, 6);
  buffer.writeUInt8(height, 7);
  buffer.writeUInt8(0, 8);
  buffer.writeUInt8(0, 9);
  buffer.writeUInt16LE(1, 10);
  buffer.writeUInt16LE(32, 12);
  buffer.writeUInt32LE(imageSize, 14);
  buffer.writeUInt32LE(22, 18);

  const dibOffset = 22;
  buffer.writeUInt32LE(headerSize, dibOffset);
  buffer.writeInt32LE(width, dibOffset + 4);
  buffer.writeInt32LE(height * 2, dibOffset + 8);
  buffer.writeUInt16LE(1, dibOffset + 12);
  buffer.writeUInt16LE(32, dibOffset + 14);
  buffer.writeUInt32LE(0, dibOffset + 16);
  buffer.writeUInt32LE(xorSize, dibOffset + 20);
  buffer.writeInt32LE(0, dibOffset + 24);
  buffer.writeInt32LE(0, dibOffset + 28);
  buffer.writeUInt32LE(0, dibOffset + 32);
  buffer.writeUInt32LE(0, dibOffset + 36);

  const pixelOffset = dibOffset + headerSize;
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const src = ((height - 1 - y) * width + x) * 4;
      const dst = pixelOffset + (y * width + x) * 4;
      buffer[dst] = pixels[src + 2];
      buffer[dst + 1] = pixels[src + 1];
      buffer[dst + 2] = pixels[src];
      buffer[dst + 3] = pixels[src + 3];
    }
  }

  return buffer;
}

function fillPolygon(pixels: Uint8ClampedArray, width: number, height: number, points: number[][], rgba: number[]): void {
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const px = ((x + 0.5) / width) * 256;
      const py = ((y + 0.5) / height) * 256;
      if (!insidePolygon(px, py, points)) continue;

      const index = (y * width + x) * 4;
      const alpha = rgba[3] / 255;
      pixels[index] = Math.round(rgba[0] * alpha + pixels[index] * (1 - alpha));
      pixels[index + 1] = Math.round(rgba[1] * alpha + pixels[index + 1] * (1 - alpha));
      pixels[index + 2] = Math.round(rgba[2] * alpha + pixels[index + 2] * (1 - alpha));
      pixels[index + 3] = Math.max(pixels[index + 3], rgba[3]);
    }
  }
}

function clearPolygon(pixels: Uint8ClampedArray, width: number, height: number, points: number[][]): void {
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const px = ((x + 0.5) / width) * 256;
      const py = ((y + 0.5) / height) * 256;
      if (!insidePolygon(px, py, points)) continue;

      const index = (y * width + x) * 4;
      pixels[index] = 0;
      pixels[index + 1] = 0;
      pixels[index + 2] = 0;
      pixels[index + 3] = 0;
    }
  }
}

function insidePolygon(x: number, y: number, points: number[][]): boolean {
  let inside = false;
  for (let i = 0, j = points.length - 1; i < points.length; j = i, i += 1) {
    const xi = points[i][0];
    const yi = points[i][1];
    const xj = points[j][0];
    const yj = points[j][1];
    const intersect = yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi;
    if (intersect) inside = !inside;
  }
  return inside;
}

let updateStatus: UpdateStatus = { state: "idle", currentVersion: app.getVersion() };

function publishUpdateStatus(patch: Partial<UpdateStatus>): UpdateStatus {
  updateStatus = { ...updateStatus, ...patch, currentVersion: app.getVersion() };
  for (const win of BrowserWindow.getAllWindows()) {
    if (!win.isDestroyed()) win.webContents.send("update-status", updateStatus);
  }
  return updateStatus;
}

function configureAutoUpdater(): void {
  if (!app.isPackaged) {
    publishUpdateStatus({ state: "disabled", message: "Updates are available in packaged builds only." });
    return;
  }
  autoUpdater.autoDownload = false;
  autoUpdater.autoInstallOnAppQuit = true;
  autoUpdater.on("checking-for-update", () => publishUpdateStatus({ state: "checking", message: undefined, percent: undefined }));
  autoUpdater.on("update-available", (info) => publishUpdateStatus({ state: "available", version: info.version, percent: 0 }));
  autoUpdater.on("update-not-available", (info) => publishUpdateStatus({ state: "not-available", version: info.version, percent: undefined }));
  autoUpdater.on("download-progress", (progress) => publishUpdateStatus({ state: "downloading", percent: Math.round(progress.percent * 10) / 10 }));
  autoUpdater.on("update-downloaded", (info) => publishUpdateStatus({ state: "downloaded", version: info.version, percent: 100 }));
  autoUpdater.on("error", (error) => publishUpdateStatus({ state: "error", message: error.message, percent: undefined }));
  setTimeout(() => void checkForUpdates(), 10000);
}

async function downloadUpdate(): Promise<UpdateStatus> {
  if (!app.isPackaged) return publishUpdateStatus({ state: "disabled", message: "Updates are available in packaged builds only." });
  if (updateStatus.state !== "available") return updateStatus;
  try {
    publishUpdateStatus({ state: "downloading", percent: 0, message: undefined });
    await autoUpdater.downloadUpdate();
  } catch (error) {
    publishUpdateStatus({ state: "error", message: error instanceof Error ? error.message : String(error), percent: undefined });
  }
  return updateStatus;
}

async function checkForUpdates(): Promise<UpdateStatus> {
  if (!app.isPackaged) return publishUpdateStatus({ state: "disabled", message: "Updates are available in packaged builds only." });
  try {
    publishUpdateStatus({ state: "checking", message: undefined, percent: undefined });
    await autoUpdater.checkForUpdates();
  } catch (error) {
    publishUpdateStatus({ state: "error", message: error instanceof Error ? error.message : String(error) });
  }
  return updateStatus;
}

function createTray(): Tray {
  if (tray && !tray.isDestroyed()) return tray;

  tray = new Tray(getAppIcon());
  tray.setToolTip("FinBox");
  tray.setContextMenu(Menu.buildFromTemplate([
    { label: "Show FinBox", click: () => showMainWindow() },
    { type: "separator" },
    { label: "Quit", click: () => quitApp() }
  ]));
  tray.on("double-click", () => showMainWindow());
  return tray;
}

type WindowZoomAction = "in" | "out" | "reset";

function canZoomWindow(win: BrowserWindow | undefined): win is BrowserWindow {
  return Boolean(win && !win.isDestroyed() && (win === mainWindow || [...klineWindows.values()].includes(win)));
}

async function changeWindowZoom(win: BrowserWindow | undefined, action: WindowZoomAction): Promise<void> {
  if (!canZoomWindow(win)) return;
  const contents = win.webContents;
  if (action === "reset") {
    contents.setZoomFactor(1);
    // Layout zoom and trackpad visual zoom are separate Chromium settings.
    await contents.setVisualZoomLevelLimits(1, 1);
    if (!contents.isDestroyed()) await contents.setVisualZoomLevelLimits(1, 3);
    return;
  }
  const level = contents.getZoomLevel() + (action === "in" ? 1 : -1);
  contents.setZoomLevel(Math.min(Math.log(3) / Math.log(1.2), Math.max(Math.log(0.5) / Math.log(1.2), level)));
}

function configureMacWindowZoom(win: BrowserWindow): void {
  if (process.platform !== "darwin") return;
  win.webContents.on("before-input-event", (event, input) => {
    if (input.type !== "keyDown" || !input.meta || input.control || input.alt) return;
    const action = input.key === "+" || input.key === "=" ? "in"
      : input.key === "-" ? "out" : input.key === "0" ? "reset" : undefined;
    if (!action) return;
    event.preventDefault();
    void changeWindowZoom(win, action).catch(console.error);
  });
}

function installMacApplicationMenu(): void {
  Menu.setApplicationMenu(Menu.buildFromTemplate([
    {
      label: app.name,
      submenu: [
        { role: "about" },
        { type: "separator" },
        { role: "services" },
        { type: "separator" },
        { role: "hide" },
        { role: "hideOthers" },
        { role: "unhide" },
        { type: "separator" },
        { role: "quit" }
      ]
    },
    { role: "editMenu" },
    {
      label: "View",
      submenu: [
        { id: "view-reset-zoom", label: "Actual Size", accelerator: "Command+0", click: () => { void changeWindowZoom(BrowserWindow.getFocusedWindow() ?? undefined, "reset").catch(console.error); } },
        { id: "view-zoom-in", label: "Zoom In", accelerator: "Command+=", click: () => { void changeWindowZoom(BrowserWindow.getFocusedWindow() ?? undefined, "in").catch(console.error); } },
        { id: "view-zoom-out", label: "Zoom Out", accelerator: "Command+-", click: () => { void changeWindowZoom(BrowserWindow.getFocusedWindow() ?? undefined, "out").catch(console.error); } }
      ]
    },
    {
      label: "Window",
      submenu: [
        { role: "minimize" },
        { role: "zoom" },
        { type: "separator" },
        { role: "front" }
      ]
    }
  ]));

  app.on("browser-window-focus", (_event, win) => {
    // A newly created window can receive focus before its reference is assigned.
    setImmediate(() => {
      if (win.isDestroyed()) return;
      const enabled = canZoomWindow(win);
      const menu = Menu.getApplicationMenu();
      for (const id of ["view-reset-zoom", "view-zoom-in", "view-zoom-out"]) {
        const item = menu?.getMenuItemById(id);
        if (item) item.enabled = enabled;
      }
    });
  });
}

function showMainWindow(): BrowserWindow {
  const win = mainWindow && !mainWindow.isDestroyed() ? mainWindow : createMainWindow();
  if (win.isMinimized()) win.restore();
  win.show();
  win.moveTop();
  win.focus();
  return win;
}

function openWatchlistFloatSettings(): void {
  const win = showMainWindow();
  const sendOpenSettings = () => win.webContents.send("open-watchlist-float-settings");
  if (win.webContents.isLoading()) {
    win.webContents.once("did-finish-load", sendOpenSettings);
  } else {
    sendOpenSettings();
  }
}

function quitApp(): void {
  isQuitting = true;
  app.quit();
}

function closeMainWindowByPreference(win: BrowserWindow): void {
  if (core?.getState().config.window_close_behavior === "close") {
    win.close();
    return;
  }

  createTray();
  win.hide();
}

function createMainWindow(): BrowserWindow {
  const win = new BrowserWindow({
    width: 1240,
    height: 780,
    minWidth: 980,
    minHeight: 640,
    title: "FinBox",
    ...(process.platform === "darwin"
      ? { titleBarStyle: "hiddenInset" as const, trafficLightPosition: { x: 14, y: 11 } }
      : { frame: false }),
    icon: getAppIcon(),
    backgroundColor: "#f8f8f8",
    webPreferences: {
      preload: path.join(__dirname, "../preload.js"),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: false
    }
  });

  applyWindowIcon(win);
  configureMacWindowZoom(win);
  win.setMenuBarVisibility(false);
  win.maximize();
  win.on("close", (event) => {
    if (isQuitting || core?.getState().config.window_close_behavior === "close") return;
    event.preventDefault();
    createTray();
    win.hide();
  });
  win.on("closed", () => {
    if (mainWindow === win) mainWindow = undefined;
    closeDerivedWindows();
  });
  void loadRenderer(win);
  return win;
}

function closeDerivedWindows(): void {
  if (camouflageFloatWindow && !camouflageFloatWindow.isDestroyed()) {
    camouflageFloatWindow.close();
  }
  camouflageFloatWindow = undefined;

  if (watchlistFloatWindow && !watchlistFloatWindow.isDestroyed()) {
    watchlistFloatWindow.close();
  }
  watchlistFloatWindow = undefined;

  if (mottoFloatWindow && !mottoFloatWindow.isDestroyed()) {
    mottoFloatWindow.close();
  }
  mottoFloatWindow = undefined;

  for (const win of klineWindows.values()) {
    if (!win.isDestroyed()) win.close();
  }
  klineWindows.clear();
}

function createCamouflageFloatWindow(): BrowserWindow {
  if (camouflageFloatWindow && !camouflageFloatWindow.isDestroyed()) {
    camouflageFloatWindow.show();
    camouflageFloatWindow.focus();
    return camouflageFloatWindow;
  }

  const win = new BrowserWindow({
    width: 180,
    height: 22,
    frame: false,
    transparent: true,
    alwaysOnTop: true,
    skipTaskbar: true,
    resizable: false,
    hasShadow: false,
    icon: getAppIcon(),
    webPreferences: {
      preload: path.join(__dirname, "../preload.js"),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: false
    }
  });

  applyWindowIcon(win);
  win.setAlwaysOnTop(true, "screen-saver");
  win.setMenuBarVisibility(false);
  win.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true });
  win.on("closed", () => {
    if (camouflageFloatWindow === win) camouflageFloatWindow = undefined;
  });
  camouflageFloatWindow = win;
  void loadRenderer(win, "#/float");
  return win;
}

function createWatchlistFloatWindow(): BrowserWindow {
  if (watchlistFloatWindow && !watchlistFloatWindow.isDestroyed()) {
    watchlistFloatWindow.show();
    watchlistFloatWindow.focus();
    return watchlistFloatWindow;
  }

  const options: Electron.BrowserWindowConstructorOptions = {
    width: 128,
    height: 180,
    minWidth: 1,
    minHeight: 1,
    frame: false,
    transparent: true,
    alwaysOnTop: true,
    skipTaskbar: true,
    resizable: true,
    hasShadow: false,
    icon: getAppIcon(),
    backgroundColor: "#00000000",
    webPreferences: {
      preload: path.join(__dirname, "../preload.js"),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: false
    }
  };
  const win = process.platform === "darwin" ? createMacWatchFloatWindow(options) : new BrowserWindow(options);

  applyWindowIcon(win);
  win.setAlwaysOnTop(true, "screen-saver");
  win.setMenuBarVisibility(false);
  win.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true });
  win.on("closed", () => {
    if (watchlistFloatWindow === win) watchlistFloatWindow = undefined;
  });
  watchlistFloatWindow = win;
  void loadRenderer(win, "#/watch-float");
  return win;
}

function createMottoFloatWindow(): BrowserWindow {
  if (mottoFloatWindow && !mottoFloatWindow.isDestroyed()) {
    mottoFloatWindow.show();
    mottoFloatWindow.focus();
    return mottoFloatWindow;
  }

  const win = new BrowserWindow({
    width: 260,
    height: 70,
    minWidth: 120,
    minHeight: 42,
    frame: false,
    transparent: true,
    alwaysOnTop: true,
    skipTaskbar: true,
    resizable: true,
    hasShadow: false,
    icon: getAppIcon(),
    backgroundColor: "#00000000",
    webPreferences: {
      preload: path.join(__dirname, "../preload.js"),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: false
    }
  });

  applyWindowIcon(win);
  win.setAlwaysOnTop(true, "screen-saver");
  win.setMenuBarVisibility(false);
  win.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true });
  win.on("closed", () => {
    if (mottoFloatWindow === win) mottoFloatWindow = undefined;
  });
  mottoFloatWindow = win;
  void loadRenderer(win, "#/motto");
  return win;
}

function createKLineWindow(code: string, name: string): BrowserWindow {
  const existed = klineWindows.get(code);
  if (existed && !existed.isDestroyed()) {
    existed.show();
    existed.focus();
    return existed;
  }

  const win = new BrowserWindow({
    width: 800,
    height: 600,
    title: `${name} - ${code}`,
    icon: getAppIcon(),
    transparent: true,
    backgroundColor: "#00000000",
    webPreferences: {
      preload: path.join(__dirname, "../preload.js"),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: false,
      additionalArguments: [`--kline=${code}`, `--kline-name=${encodeURIComponent(name)}`]
    }
  });
  applyWindowIcon(win);
  configureMacWindowZoom(win);
  win.setMenuBarVisibility(false);
  win.on("closed", () => klineWindows.delete(code));
  klineWindows.set(code, win);
  void loadRenderer(win, `#/kline/${encodeURIComponent(code)}/${encodeURIComponent(name)}`);
  return win;
}

function applyWindowIcon(win: BrowserWindow): void {
  if (process.platform === "win32") {
    win.setIcon(getAppIcon());
  }
}

async function loadRenderer(win: BrowserWindow, hash = ""): Promise<void> {
  if (process.env.VITE_DEV_SERVER_URL) {
    await win.loadURL(`${process.env.VITE_DEV_SERVER_URL}${hash}`);
  } else {
    await win.loadFile(path.join(__dirname, "../../dist/index.html"), { hash: hash.replace(/^#/, "") });
  }
}

app.on("second-instance", () => {
  if (!app.isReady()) return;
  showMainWindow();
});

app.whenReady().then(() => {
  if (process.platform === "darwin") installMacApplicationMenu();
  else Menu.setApplicationMenu(null);

  core = new AppCore(() => BrowserWindow.getAllWindows());
  mainWindow = createMainWindow();
  if (process.platform !== "darwin") createTray();
  core.start();
  configureAutoUpdater();

  globalShortcut.register("CommandOrControl+Alt+8", () => {
    mainWindow?.webContents.send("cycle-stock");
    camouflageFloatWindow?.webContents.send("cycle-stock");
  });
  globalShortcut.register("CommandOrControl+Alt+9", () => {
    if (camouflageFloatWindow && !camouflageFloatWindow.isDestroyed()) {
      if (camouflageFloatWindow.isVisible()) {
        camouflageFloatWindow.hide();
      } else {
        camouflageFloatWindow.show();
      }
    } else {
      createCamouflageFloatWindow();
    }
  });
  globalShortcut.register("CommandOrControl+Alt+0", () => {
    if (watchlistFloatWindow && !watchlistFloatWindow.isDestroyed()) {
      if (watchlistFloatWindow.isVisible()) {
        watchlistFloatWindow.hide();
      } else {
        watchlistFloatWindow.show();
      }
    } else {
      createWatchlistFloatWindow();
    }
  });

  app.on("activate", () => {
    if (process.platform === "darwin") showMainWindow();
    else if (BrowserWindow.getAllWindows().length === 0) mainWindow = createMainWindow();
  });
});

app.on("window-all-closed", () => {
  if (process.platform !== "darwin") app.quit();
});

// Native Cmd+Q and system shutdown must bypass the close-to-tray handler.
app.on("before-quit", () => {
  isQuitting = true;
});

app.on("will-quit", () => {
  isQuitting = true;
  globalShortcut.unregisterAll();
  core?.stop();
  for (const feed of minuteFeeds.values()) feed.stop();
  minuteFeeds.clear();
});

ipcMain.handle("get-state", () => core.getState());
ipcMain.handle("open-stock-industry", (_event, code: string) => core.openStockIndustry(code));
ipcMain.handle("update-stock-industry", (_event, code, patch) => core.updateStockIndustry(code, patch));
const sectorInterestOwners = new Set<number>();
ipcMain.handle("set-sector-interest", (event, key, interest) => {
  const owner = event.sender.id;
  if (!sectorInterestOwners.has(owner)) {
    sectorInterestOwners.add(owner);
    event.sender.once("destroyed", () => { core.clearSectorInterests(owner); sectorInterestOwners.delete(owner); });
    event.sender.once("render-process-gone", () => core.clearSectorInterests(owner));
  }
  core.setSectorInterest(owner, key, interest);
});
ipcMain.handle("force-refresh", () => core.forceRefresh());
ipcMain.handle("get-update-status", () => updateStatus);
ipcMain.handle("get-request-logs", () => getRequestLogs());
ipcMain.handle("clear-request-logs", () => clearRequestLogs());
ipcMain.handle("check-for-updates", () => checkForUpdates());
ipcMain.handle("download-update", () => downloadUpdate());
ipcMain.handle("install-update", () => {
  if (updateStatus.state !== "downloaded") return;
  isQuitting = true;
  autoUpdater.quitAndInstall(false, true);
});
ipcMain.handle("open-config-file", () => core.openConfigFile());
ipcMain.handle("open-config-dir", () => core.openConfigDir());
ipcMain.handle("quit", () => quitApp());
ipcMain.handle("search-stocks", (_event, query: string) => core.searchStocks(query));
ipcMain.handle("add-stock", (_event, code: string, alias?: string) => core.addStock(code, alias));
ipcMain.handle("remove-stock", (_event, code: string) => core.removeStock(code));
ipcMain.handle("update-account-config", (_event, patch: Pick<AppConfig, "total_investment" | "cash">) => core.updateAccountConfig(patch));
ipcMain.handle("update-motto", (_event, motto: MottoConfig) => core.updateMotto(motto));
ipcMain.handle("update-watch-float-config", (_event, config: WatchFloatConfig) => core.updateWatchFloatConfig(config));
ipcMain.handle("update-watch-tree-columns", (_event, columns: WatchFloatColumn[]) => core.updateWatchTreeColumns(columns));

ipcMain.handle("update-trading-refresh-interval", (_event, intervalMs: number) => core.updateTradingRefreshInterval(intervalMs));
ipcMain.handle("update-window-close-behavior", (_event, behavior: AppConfig["window_close_behavior"]) => core.updateWindowCloseBehavior(behavior));
ipcMain.handle("update-theme", (_event, themeName: string) => core.updateTheme(themeName));
ipcMain.handle("update-stock-alias", (_event, code: string, alias?: string) => core.updateStockAlias(code, alias));
ipcMain.handle("update-stock-tags", (_event, code: string, tags: string[]) => core.updateStockTags(code, tags));
ipcMain.handle("update-stock-groups", (_event, groups: string[]) => core.updateStockGroups(groups));
ipcMain.handle("update-stock-group-order", (_event, tag: string, codes: string[]) => core.updateStockGroupOrder(tag, codes));
ipcMain.handle("update-stock-positions", (_event, code: string, positions: Position[]) => core.updateStockPositions(code, positions));
ipcMain.handle("fetch-kline", (_event, code: string, scale: KLineScale, force?: boolean) => core.fetchKLine(code, scale, force));
ipcMain.handle("get-stock-journal", (_event, code: string) => core.getStockJournal(code));
ipcMain.handle("start-stock-journal", (_event, code: string, followedAt: string) => core.startStockJournal(code, followedAt));
ipcMain.handle("save-stock-journal-note", (_event, code: string, note: Pick<StockJournalNote, "id" | "date" | "content">) => core.saveStockJournalNote(code, note));
ipcMain.handle("archive-daily-kline", (_event, code: string, points: KLinePoint[]) => core.archiveDailyKLine(code, points));
ipcMain.handle("fetch-minute-data", (_event, code: string) => core.fetchMinuteData(code));
const minuteFeedOwners = new Set<number>();
ipcMain.handle("subscribe-minute-feed", (event, id: string, code: string, mode: MinuteFeedMode) => {
  if (typeof id !== "string" || id.length > 120 || typeof code !== "string" || !["http", "websocket"].includes(mode)) throw new Error("无效的分时订阅参数");
  const owner = event.sender.id, key = `${owner}:${id}`;
  if (!minuteFeedOwners.has(owner)) {
    minuteFeedOwners.add(owner);
    event.sender.once("destroyed", () => { stopMinuteFeeds(owner); minuteFeedOwners.delete(owner); });
    event.sender.on("did-start-navigation", (_event, _url, _inPlace, mainFrame) => { if (mainFrame) stopMinuteFeeds(owner); });
    event.sender.on("render-process-gone", () => stopMinuteFeeds(owner));
  }
  minuteFeeds.get(key)?.stop();
  const feed = new TencentMinuteFeed(id, code, mode, update => {
    if (!event.sender.isDestroyed()) event.sender.send("minute-feed", update);
  }, {
    connect: () => openTencentMinuteSocket(url => event.sender.session.resolveProxy(url)),
    snapshot: (symbol, signal) => fetchTencentMinuteData(symbol, signal, (input, init) => net.fetch(input instanceof URL ? input.href : input, init))
  });
  minuteFeeds.set(key, feed);
  feed.start();
});
ipcMain.handle("unsubscribe-minute-feed", (event, id: string) => {
  const key = `${event.sender.id}:${id}`;
  minuteFeeds.get(key)?.stop();
  minuteFeeds.delete(key);
});
ipcMain.handle("refresh-minute-feed", (event, id: string) => minuteFeeds.get(`${event.sender.id}:${id}`)?.requestRefresh());
ipcMain.handle("fetch-five-day-minute-data", (_event, code: string) => core.fetchFiveDayMinuteData(code));
ipcMain.handle("fetch-stock-news", (_event, code: string, page: number, keyword?: string) => core.fetchStockNews(code, page, keyword));
ipcMain.handle("fetch-stock-news-article", (_event, url: string) => core.fetchStockNewsArticle(url));
ipcMain.handle("open-external-url", (_event, url: string) => {
  const parsedUrl = new URL(url);
  if (parsedUrl.protocol !== "http:" && parsedUrl.protocol !== "https:") throw new Error("Unsupported URL.");
  return shell.openExternal(parsedUrl.toString());
});

ipcMain.handle("list-notes", () => readNotesTree());
ipcMain.handle("read-note", (_event, notePath: string) => {
  const absolutePath = resolveNotePath(notePath);
  if (!fs.existsSync(absolutePath) || !fs.statSync(absolutePath).isFile()) {
    throw new Error("Note does not exist.");
  }
  return { path: normalizeRelativeNotePath(notePath), content: fs.readFileSync(absolutePath, "utf8") };
});
ipcMain.handle("save-note", (_event, notePath: string, content: string) => {
  const absolutePath = resolveNotePath(notePath);
  if (!fs.existsSync(absolutePath) || !fs.statSync(absolutePath).isFile()) {
    throw new Error("Note does not exist.");
  }
  fs.writeFileSync(absolutePath, content, "utf8");
});
ipcMain.handle("get-camouflage-document", () => core.getCamouflageDocument());
ipcMain.handle("create-note", (_event, parentPath: string, type: "file" | "directory", name: string) => {
  const parent = resolveNotePath(parentPath);
  if (!fs.existsSync(parent) || !fs.statSync(parent).isDirectory()) {
    throw new Error("Parent folder does not exist.");
  }
  const target = path.join(parent, sanitizeNoteName(name, type));
  if (fs.existsSync(target)) throw new Error("A note with that name already exists.");
  if (type === "directory") {
    fs.mkdirSync(target);
  } else {
    fs.writeFileSync(target, "", "utf8");
  }
  return readNotesTree();
});
ipcMain.handle("rename-note", (_event, notePath: string, name: string) => {
  const current = resolveNotePath(notePath);
  if (!fs.existsSync(current)) throw new Error("Note does not exist.");
  const stats = fs.statSync(current);
  const target = path.join(path.dirname(current), sanitizeNoteName(name, stats.isDirectory() ? "directory" : "file"));
  if (fs.existsSync(target)) throw new Error("A note with that name already exists.");
  fs.renameSync(current, target);
  return readNotesTree();
});
ipcMain.handle("delete-note", async (_event, notePath: string) => {
  const absolutePath = resolveNotePath(notePath);
  if (!fs.existsSync(absolutePath)) return readNotesTree();
  await shell.trashItem(absolutePath);
  return readNotesTree();
});
ipcMain.handle("open-notes-dir", () => {
  core.openStockNotesDir();
});
ipcMain.handle("fit-watchlist-float-window", (event, width: number, height: number) => {
  const win = BrowserWindow.fromWebContents(event.sender);
  if (win && !win.isDestroyed()) fitMacWatchFloatWindow(win, width, height);
});
ipcMain.handle("resize-watchlist-float-window", (event, width: number, height: number) => {
  const win = BrowserWindow.fromWebContents(event.sender);
  if (win && !win.isDestroyed()) resizeMacWatchFloatWindow(win, width, height);
});
ipcMain.handle("resize-window", (event, width: number, height: number) => {
  const win = BrowserWindow.fromWebContents(event.sender);
  if (!win || win.isDestroyed()) return;

  if (isMacWatchFloatWindow(win)) return;

  const nextWidth = Math.round(width);
  const nextHeight = Math.round(height);
  const [currentWidth, currentHeight] = win.getSize();
  if (currentWidth === nextWidth && currentHeight === nextHeight) return;

  const wasResizable = win.isResizable();
  if (!wasResizable) win.setResizable(true);
  win.setBounds({ width: nextWidth, height: nextHeight }, false);
  if (!wasResizable) win.setResizable(false);
});
ipcMain.handle("resize-window-height", (event, height: number) => {
  const win = BrowserWindow.fromWebContents(event.sender);
  if (!win || win.isDestroyed()) return;

  if (isMacWatchFloatWindow(win)) return;

  const nextHeight = Math.round(height);
  const [currentWidth, currentHeight] = win.getSize();
  if (currentHeight === nextHeight) return;

  const wasResizable = win.isResizable();
  if (!wasResizable) win.setResizable(true);
  win.setBounds({ width: currentWidth, height: nextHeight }, false);
  if (!wasResizable) win.setResizable(false);
});
ipcMain.handle("start-drag", (event) => {
  const win = BrowserWindow.fromWebContents(event.sender);
  win?.moveTop();
});
ipcMain.handle("open-kline-window", (_event, code: string, name: string) => {
  createKLineWindow(code, name);
});
ipcMain.handle("toggle-motto-float-window", () => {
  if (mottoFloatWindow && !mottoFloatWindow.isDestroyed()) {
    mottoFloatWindow.close();
    mottoFloatWindow = undefined;
    return;
  }
  createMottoFloatWindow();
});
ipcMain.handle("toggle-camouflage-float-window", () => {
  if (camouflageFloatWindow && !camouflageFloatWindow.isDestroyed()) {
    camouflageFloatWindow.close();
    camouflageFloatWindow = undefined;
    return;
  }
  createCamouflageFloatWindow();
});
ipcMain.handle("toggle-watchlist-float-window", () => {
  if (watchlistFloatWindow && !watchlistFloatWindow.isDestroyed()) {
    watchlistFloatWindow.close();
    watchlistFloatWindow = undefined;
    return;
  }
  createWatchlistFloatWindow();
});
ipcMain.handle("open-watchlist-float-settings", () => openWatchlistFloatSettings());
ipcMain.handle("window-minimize", (event) => {
  BrowserWindow.fromWebContents(event.sender)?.minimize();
});
ipcMain.handle("window-toggle-maximize", (event) => {
  const win = BrowserWindow.fromWebContents(event.sender);
  if (!win) return;
  if (win.isMaximized()) {
    win.unmaximize();
  } else {
    win.maximize();
  }
});
ipcMain.handle("window-close", (event) => {
  const win = BrowserWindow.fromWebContents(event.sender);
  if (!win) return;
  if (win === mainWindow) {
    closeMainWindowByPreference(win);
    return;
  }
  win.close();
});
