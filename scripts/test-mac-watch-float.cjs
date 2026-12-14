// Exercise the real macOS panel, main-process IPC and preload with isolated config.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

if (process.platform !== 'darwin') {
  console.log('SKIP: macOS watchlist panel integration test');
} else if (!process.versions.electron) {
  const env = {...process.env};
  delete env.ELECTRON_RUN_AS_NODE;
  delete env.VITE_DEV_SERVER_URL;
  const child = require('node:child_process').spawn(require('electron'), [__filename], {env, stdio:'inherit'});
  child.on('exit', code => process.exit(code ?? 1));
} else {
  const {app, BrowserWindow, session} = require('electron');
  const root = path.resolve(__dirname, '..');
  const testDir = fs.mkdtempSync(path.join(os.tmpdir(), 'fin-box-mac-watch-float-'));
  app.setPath('appData', testDir);
  app.setPath('userData', testDir);
  let freezeQuotes = false;
  globalThis.fetch = async input => {
    const url = new URL(String(input));
    if (url.hostname !== 'hq.sinajs.cn') throw new Error('Network disabled in macOS watchlist integration test');
    // Keep the core's periodic two-stock snapshot from replacing the synthetic
    // twenty-stock fixture while exercising scrolling and layout changes.
    if (freezeQuotes) return new Promise(() => {});
    const quotes = (url.searchParams.get('list') ?? '').split(',').map(code => {
      const values = Array(33).fill('0');
      Object.assign(values,{0:'Mock',1:'100',2:'100',3:'101',4:'102',5:'99',8:'1000',9:'100000',30:'2026-12-14',31:'10:00:00'});
      return `var hq_str_${code}="${values.join(',')}";`;
    });
    return new Response(quotes.join('\n'));
  };
  fs.mkdirSync(path.join(testDir, 'fin-box'));
  fs.writeFileSync(path.join(testDir, 'fin-box/config.yaml'), JSON.stringify({
    total_investment:100000, cash:50000, trading_refresh_interval_ms:10000, stocks:[
      {code:'sz002594',alias:'比亚迪',tags:['watchlist'],positions:[]},
      {code:'sh600000',alias:'名称较长的自选股票',tags:['watchlist'],positions:[]}
    ], watch_float:{stock_codes:['sz002594','sh600000'],columns:['name','change'],layout:'vertical',show_news:false,
      style:{font_family:'system-ui, -apple-system, "PingFang SC", sans-serif',font_size:15,background_opacity:0}}
  }));
  const delay = ms => new Promise(resolve => setTimeout(resolve, ms));
  const until = async (predicate, message) => {
    const deadline = Date.now()+10000;
    while (Date.now()<deadline) { if (await predicate()) return; await delay(40); }
    throw new Error(message || 'macOS panel test timed out');
  };
  const evaluate = (win, code) => win.webContents.executeJavaScript(code);
  const watchdog = setTimeout(() => {console.error('macOS panel test exceeded 60s');app.exit(1)},60000);
  const errors = [];

  app.whenReady().then(async () => {
    session.defaultSession.webRequest.onBeforeRequest((details, callback) => callback({cancel:/^https?:/.test(details.url)}));
    try {
      let main;
      await until(async () => {
        main = BrowserWindow.getAllWindows().find(win=>win.getTitle()==='FinBox');
        return main && !main.webContents.isLoading() && evaluate(main,'!!document.querySelector(".workspace.macos")');
      });
      main.hide();
      await evaluate(main,'window.finBox.toggleWatchlistFloatWindow()');
      let floating;
      await until(async () => {
        floating = BrowserWindow.getAllWindows().find(win=>win.webContents.getURL().endsWith('#/watch-float'));
        return floating && !floating.webContents.isLoading() && evaluate(floating,'document.querySelectorAll(".mac-watch-float-shell .watch-float-row").length===2');
      });
      floating.webContents.on('console-message', event => {if(event.level==='error')errors.push(event.message)});
      await delay(250);
      assert.equal(floating.isResizable(),true);
      assert.equal(await evaluate(floating,'getComputedStyle(document.querySelector(".watch-float-body")).webkitAppRegion'),'no-drag');
      assert.equal(await evaluate(floating,`(()=>{const body=document.querySelector('.watch-float-body');return body.scrollHeight<=body.clientHeight+1 && body.scrollWidth<=body.clientWidth+1})()`),true,'initial fit includes every row and complete name');
      fs.writeFileSync(path.join(testDir,'initial.png'),(await floating.webContents.capturePage()).toPNG());

      const nativeBounds = {...floating.getBounds(),width:650,height:230};
      floating.emit('will-resize',{preventDefault(){}},nativeBounds,{edge:'bottom-right'});
      floating.setBounds(nativeBounds);
      await until(()=>evaluate(floating,'innerWidth===650 && innerHeight===230'));
      // Stale fit requests and the legacy resize IPC must never overwrite manual bounds.
      await evaluate(floating,'Promise.all([window.finBox.resizeWindow(128,42),window.finBox.resizeWindowHeight(42),window.finBox.fitWatchlistFloatWindow(160,56)])');
      assert.deepEqual(floating.getContentSize(),[650,230]);
      floating.webContents.reload();
      await until(()=>!floating.webContents.isLoading() && evaluate(floating,'!!document.querySelector(".mac-watch-float-resize")'));
      await delay(250);
      assert.deepEqual(floating.getContentSize(),[650,230],'renderer remount cannot repeat initial fit');

      // Send pointer input to the actual grip and exercise the dedicated manual-resize IPC.
      const grip = await evaluate(floating,`(()=>{const r=document.querySelector('.mac-watch-float-resize').getBoundingClientRect();return {x:r.x+r.width/2,y:r.y+r.height/2}})()`);
      floating.webContents.debugger.attach('1.3');
      const mouse = params => floating.webContents.debugger.sendCommand('Input.dispatchMouseEvent',params);
      await mouse({type:'mousePressed',...grip,button:'left',buttons:1,clickCount:1});
      await mouse({type:'mouseMoved',x:grip.x+80,y:grip.y+40,button:'left',buttons:1});
      await mouse({type:'mouseReleased',x:grip.x+80,y:grip.y+40,button:'left',buttons:0,clickCount:1});
      await until(()=>{const [w,h]=floating.getContentSize();return w===730 && h===270},'resize grip must change the native content size by the pointer delta');

      const state = await evaluate(floating,'window.finBox.getState()');
      freezeQuotes = true;
      state.stocks = Array.from({length:20},(_,i)=>({...state.stocks[0],config:{...state.stocks[0].config,code:'sz'+String(i).padStart(6,'0'),alias:'自选股票完整名称'+i},market:{name:'测试',current_price:100+i,prev_close:100}}));
      state.config.stocks = state.stocks.map(stock=>stock.config);
      state.config.watch_float.stock_codes = state.stocks.map(stock=>stock.config.code);
      for(let i=0;i<5;i++) {
        state.stocks[0].market.current_price=1000+i;
        floating.webContents.send('state',state);
        await delay(100);
        assert.deepEqual(floating.getContentSize(),[730,270],'quote updates must preserve manual dimensions');
      }
      await until(()=>evaluate(floating,'document.querySelectorAll(".watch-float-row").length===20'));
      const bodyPosition = await evaluate(floating,`(()=>{const el=document.querySelector('.watch-float-body'),r=el.getBoundingClientRect();el.scrollTop=0;return {x:Math.round(r.left+r.width/2),y:Math.round(r.top+r.height/2)}})()`);
      floating.webContents.sendInputEvent({type:'mouseMove',...bodyPosition});
      floating.webContents.sendInputEvent({type:'mouseWheel',...bodyPosition,deltaY:-240,canScroll:true});
      await until(()=>evaluate(floating,'document.querySelector(".watch-float-body").scrollTop>0'),'trackpad/mouse wheel must scroll over the stock rows');
      fs.writeFileSync(path.join(testDir,'manual-resize-and-scroll.png'),(await floating.webContents.capturePage()).toPNG());

      state.config.watch_float.layout='horizontal';
      state.config.watch_float.style.font_size=18;
      floating.webContents.send('state',state);
      await until(()=>evaluate(floating,'document.querySelectorAll(".watch-float-row.horizontal").length===20'));
      await delay(150);
      assert.deepEqual(floating.getContentSize(),[730,270],'layout and font changes cannot resize a manually sized panel');
      assert.equal(await evaluate(floating,`Array.from(document.querySelectorAll('.watch-float-cell')).every(el=>el.scrollWidth<=el.clientWidth+1)`),true,'horizontal rows keep complete names and values');
      fs.writeFileSync(path.join(testDir,'horizontal.png'),(await floating.webContents.capturePage()).toPNG());
      floating.destroy();
      // Reproduce a native resize before the first renderer fit has arrived.
      app.once('browser-window-created', (_event, win) => {
        win.webContents.once('dom-ready', () => {
          const bounds = {...win.getBounds(),width:620,height:240};
          win.emit('will-resize',{preventDefault(){}},bounds,{edge:'bottom-right'});
          win.setBounds(bounds);
        });
      });
      await evaluate(main,'window.finBox.toggleWatchlistFloatWindow()');
      await until(async () => {
        floating = BrowserWindow.getAllWindows().find(win=>win.webContents.getURL().endsWith('#/watch-float'));
        return floating && !floating.webContents.isLoading() && evaluate(floating,'!!document.querySelector(".mac-watch-float-resize")');
      });
      await delay(200);
      assert.deepEqual(floating.getContentSize(),[620,240],'a delayed first fit must not override an early native user resize');
      assert.deepEqual(errors,[]);
      console.log('PASS: macOS 独立无边框浮窗、首次适配、原生与右下角缩放、旧 IPC 和重载不覆盖手动尺寸、连续行情刷新、触控板滚动、横向排列与字号变化');
      console.log('UI screenshots: '+testDir);
      clearTimeout(watchdog);
      app.quit();
    } catch(error) {console.error(error);app.exit(1)}
  });
  require(path.join(root,'dist-electron/main/main.js'));
}
