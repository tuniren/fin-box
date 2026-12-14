import { BrowserWindow, screen } from "electron";
import type { BrowserWindowConstructorOptions } from "electron";

const windows = new WeakMap<BrowserWindow, { fitted: boolean }>();

export function createMacWatchFloatWindow(options: BrowserWindowConstructorOptions): BrowserWindow {
  const win = new BrowserWindow({
    ...options, width: 240, height: 112, minWidth: 120, minHeight: 56,
    acceptFirstMouse: true, maximizable: false, fullscreenable: false,
    roundedCorners: false
  });
  const state = { fitted: false };
  windows.set(win, state);
  // Electron emits will-resize for a native user resize, but not setContentSize.
  // Latch this before applying any delayed initial-fit request from the renderer.
  win.on("will-resize", () => { state.fitted = true; });
  return win;
}

export function isMacWatchFloatWindow(win: BrowserWindow): boolean {
  return windows.has(win);
}

function setSize(win: BrowserWindow, width: number, height: number): void {
  const area = screen.getDisplayMatching(win.getBounds()).workArea;
  win.setContentSize(
    Math.min(area.width, Math.max(120, Math.ceil(width))),
    Math.min(area.height, Math.max(56, Math.ceil(height))), false
  );
}

export function fitMacWatchFloatWindow(win: BrowserWindow, width: number, height: number): void {
  const state = windows.get(win);
  if (!state || state.fitted || !Number.isFinite(width) || !Number.isFinite(height)) return;
  state.fitted = true;
  setSize(win, width, height);
}

export function resizeMacWatchFloatWindow(win: BrowserWindow, width: number, height: number): void {
  const state = windows.get(win);
  if (!state || !Number.isFinite(width) || !Number.isFinite(height)) return;
  state.fitted = true;
  setSize(win, width, height);
}
