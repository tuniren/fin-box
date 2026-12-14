const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");

if (process.platform !== "darwin") {
  console.log("SKIP: macOS zoom integration test");
} else if (!process.versions.electron) {
  const env = { ...process.env };
  delete env.ELECTRON_RUN_AS_NODE;
  delete env.VITE_DEV_SERVER_URL;
  const child = require("node:child_process").spawn(require("electron"), [__filename], { env, stdio: "inherit" });
  child.on("exit", (code) => process.exit(code ?? 1));
} else {
  const { app, BrowserWindow, Menu, session } = require("electron");
  const root = path.resolve(__dirname, "..");
  const testDir = fs.mkdtempSync(path.join(os.tmpdir(), "fin-box-mac-zoom-"));
  app.setPath("appData", testDir);
  app.setPath("userData", testDir);
  const delay = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
  const until = async (predicate) => {
    const deadline = Date.now() + 10000;
    while (Date.now() < deadline) {
      if (await predicate()) return;
      await delay(30);
    }
    throw new Error("Zoom test timed out");
  };
  const watchdog = setTimeout(() => { console.error("Zoom test exceeded 45s"); app.exit(1); }, 45000);
  const key = (win, keyCode) => {
    win.webContents.sendInputEvent({ type: "keyDown", keyCode, modifiers: ["meta"] });
    win.webContents.sendInputEvent({ type: "keyUp", keyCode, modifiers: ["meta"] });
  };
  const evaluate = (win, code) => win.webContents.executeJavaScript(code);
  const near = (actual, expected) => assert.ok(Math.abs(actual - expected) < 0.01, `${actual} != ${expected}`);
  const pinch = async (win) => {
    if (!win.webContents.debugger.isAttached()) win.webContents.debugger.attach("1.3");
    const { width, height } = win.getContentBounds();
    await win.webContents.debugger.sendCommand("Input.synthesizePinchGesture", {
      x: width / 2, y: height / 2, scaleFactor: 1.5, relativeSpeed: 800, gestureSourceType: "touch"
    });
  };

  // Run the actual main process and preload against isolated configuration, with all HTTP requests blocked.
  app.whenReady().then(async () => {
    session.defaultSession.webRequest.onBeforeRequest((details, callback) => callback({ cancel: /^https?:/.test(details.url) }));
    try {
      let main;
      await until(async () => {
        main = BrowserWindow.getAllWindows().find((win) => win.getTitle() === "FinBox");
        return main && !main.webContents.isLoading() && evaluate(main, '!!document.querySelector(".workspace.macos")');
      });
      app.focus({ steal: true });
      main.focus();
      const menu = Menu.getApplicationMenu();
      const zoomIn = menu.getMenuItemById("view-zoom-in");
      const zoomOut = menu.getMenuItemById("view-zoom-out");
      await until(() => zoomIn.enabled);
      zoomIn.click(zoomIn, main, {});
      near(main.webContents.getZoomFactor(), 1.2);
      zoomOut.click(zoomOut, main, {});
      near(main.webContents.getZoomFactor(), 1);
      for (const plus of ["=", "+"]) {
        key(main, plus);
        await until(() => main.webContents.getZoomFactor() > 1.1);
        key(main, "-");
        await until(() => Math.abs(main.webContents.getZoomFactor() - 1) < 0.01);
      }
      for (let i = 0; i < 30; i++) zoomIn.click(zoomIn, main, {});
      near(main.webContents.getZoomFactor(), 3);
      for (let i = 0; i < 30; i++) zoomOut.click(zoomOut, main, {});
      near(main.webContents.getZoomFactor(), 0.5);
      await until(async () => Math.abs(await evaluate(main, 'Number(getComputedStyle(document.documentElement).getPropertyValue("--page-zoom-factor"))') - 0.5) < 0.01);
      near(await evaluate(main, 'document.querySelector(".title-bar").getBoundingClientRect().height') * 0.5, 35);
      key(main, "0");
      await until(() => Math.abs(main.webContents.getZoomFactor() - 1) < 0.01);
      await evaluate(main, "new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)))");
      await pinch(main);
      await until(async () => await evaluate(main, "visualViewport.scale") > 1.2);
      key(main, "0");
      await until(async () => Math.abs(await evaluate(main, "visualViewport.scale") - 1) < 0.01);

      await evaluate(main, "window.finBox.toggleWatchlistFloatWindow()");
      let floating;
      await until(() => {
        floating = BrowserWindow.getAllWindows().find((win) => win.webContents.getURL().endsWith("#/watch-float"));
        return floating && !floating.webContents.isLoading();
      });
      floating.focus();
      await until(() => !zoomIn.enabled);
      near(floating.webContents.getZoomFactor(), 1);
      await pinch(floating);
      near(await evaluate(floating, "visualViewport.scale"), 1);
      main.focus();
      await until(() => zoomIn.enabled);
      key(main, "=");
      await until(() => main.webContents.getZoomFactor() > 1.1);
      near(floating.webContents.getZoomFactor(), 1);

      await evaluate(main, 'window.finBox.openKLineWindow("sz002594", "Zoom test")');
      let chart;
      await until(() => {
        chart = BrowserWindow.getAllWindows().find((win) => win.webContents.getURL().includes("#/kline/"));
        return chart && !chart.webContents.isLoading();
      });
      chart.focus();
      await until(() => zoomIn.enabled);
      key(chart, "=");
      await until(() => chart.webContents.getZoomFactor() > 1.1);
      near(main.webContents.getZoomFactor(), 1.2);
      console.log("PASS: macOS 菜单、⌘+/⌘=/⌘−/⌘0、50%–300% 限制、捏合与重置、标题栏、独立图表和浮窗隔离");
      clearTimeout(watchdog);
      app.quit();
    } catch (error) {
      console.error(error);
      app.exit(1);
    }
  });
  require(path.join(root, "dist-electron/main/main.js"));
}
