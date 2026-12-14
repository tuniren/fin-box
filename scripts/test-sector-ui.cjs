// Isolated, hidden Electron smoke test. All market/IPC data is mocked; no user configuration or network is used.
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const assert = require('node:assert/strict');

if (!process.versions.electron) {
  const env = { ...process.env }; delete env.ELECTRON_RUN_AS_NODE;
  const child = require('node:child_process').spawn(require('electron'), [__filename], { env, stdio: 'inherit', windowsHide: true });
  child.on('exit', (code) => process.exit(code ?? 1));
} else {
  const { app, BrowserWindow, session } = require('electron');
  const root = path.resolve(__dirname, '..');
  const testDir = fs.mkdtempSync(path.join(os.tmpdir(), 'fin-box-sector-ui-'));
  app.setPath('userData', testDir);
  app.disableHardwareAcceleration();
  app.whenReady().then(async () => {
    session.defaultSession.webRequest.onBeforeRequest((details, callback) => callback({ cancel: /^https?:/i.test(details.url) }));
    const { build } = require('esbuild');
    const entry = `
      import React from 'react';
      import { createRoot } from 'react-dom/client';
      import { I18nProvider } from './src/renderer/i18n';
      import { defaultThemes } from './src/shared/theme';
      import './src/renderer/App.css';
      const theme = defaultThemes.simple;
      const industry = {sectors:[{id:'01801880',name:'汽车',level:1},{id:'01801095',name:'乘用车',level:2}], selected_id:'01801095', attempted_on:'2026-11-03', updated_on:'2026-11-03', show_near_price:false, show_in_float:false};
      const stock = {config:{code:'sz002594',tags:['watchlist'],positions:[],industry},market:{name:'比亚迪',current_price:84.6,prev_close:84,open:84,high:85,low:83,time:'10:00'}};
      const colors={name:'#333333',price:'#333333',change:'#333333',day_profit:'#333333'};
      const style={font_family:'Microsoft YaHei',font_size:12,text_color:'#333333',column_colors:colors,metric_colors:{change:{up:'#e00',down:'#090'},day_profit:{up:'#e00',down:'#090'}},background_color:'#ffffff',background_opacity:1,border_color:'#cccccc',show_border:true};
      let snapshot={config:{stocks:[stock.config],current_theme:'simple',themes:defaultThemes,hide_zero_shares:false,watch_float:{stock_codes:['sz002594'],columns:['name','price','change'],layout:'vertical',show_news:false,style}},stocks:[stock],sector_quotes:{'01801095':{id:'01801095',name:'乘用车',price:101,previous_close:100,change_percent:1,time:'20261103100000',fetched_at:1},'01801880':{id:'01801880',name:'汽车',price:201,previous_close:200,change_percent:.5,time:'20261103100000',fetched_at:1}},sector_minutes:{'01801095':{date:'20261103',points:[{time:'09:30',price:100},{time:'09:31',price:100.5},{time:'09:32',price:101}],fetched_at:1}}};
      Object.assign(snapshot.config,{stock_groups:['watchlist'],stock_group_order:{},watch_tree_columns:['name','price','change'],motto:{text:'test',font_family:'Arial',font_size:14,color:'#fff'},trading_refresh_interval_ms:1000,window_close_behavior:'hide'});
      snapshot.sh_index=stock;
      const listeners=new Set();
      const minuteListeners=new Set(),minuteFeeds=new Map();
      window.test={opens:0,interests:[],sizes:[],minuteCodes:[],snapshot:()=>snapshot};
      window.test.addStock=(code,name)=>{const next={...stock,config:{...stock.config,code},market:{...stock.market,name}};snapshot={...snapshot,stocks:[...snapshot.stocks,next],config:{...snapshot.config,stocks:[...snapshot.config.stocks,next.config]}};listeners.forEach(fn=>fn(snapshot));};
      window.test.activeMinuteFeeds=()=>minuteFeeds.size;
      window.test.minutePoints=()=>Array.from(minuteFeeds.values())[0]?.points;
      window.test.emitMinute=patch=>{for(const [id,feed] of minuteFeeds){const update={...feed,...patch};minuteFeeds.set(id,update);minuteListeners.forEach(fn=>fn(update));}};
      window.test.chartOption=()=>require('echarts/core').getInstanceByDom(document.querySelector('.minute-chart')).getOption();
      window.test.chart=()=>require('echarts/core').getInstanceByDom(document.querySelector('.minute-chart'));
      window.test.candles=()=>require('echarts/core').getInstanceByDom(document.querySelector('.candles'));
      window.finBox={
        platform:'win32',
        getState:async()=>snapshot,
        getUpdateStatus:async()=>({state:'idle',currentVersion:'test'}),onUpdateStatus:()=>()=>{},
        getRequestLogs:async()=>[],onRequestLogs:()=>()=>{},onOpenWatchlistFloatSettings:()=>()=>{},
        getCamouflageDocument:async()=>({path:'test.cpp',content:'int main() {}'}),
        listNotes:async()=>[],getStockJournal:async()=>({notes:[]}),
        fetchKLine:async()=>[],
        fetchMinuteData:async(code)=>{window.test.minuteCodes.push(code);return [{day:'2026-11-03',time:'09:30',price:84,avgPrice:84,volume:100,prevClose:84},{day:'2026-11-03',time:'09:31',price:84.6,priceText:'84.600',avgPrice:84.3,avgPriceText:'84.3000',volume:200,prevClose:84,prevCloseText:'84.000'}]},
        onMinuteFeed:fn=>{minuteListeners.add(fn);return()=>minuteListeners.delete(fn)},
        subscribeMinuteFeed:async(id,code,mode)=>{window.test.minuteCodes.push(code);const update={subscriptionId:id,code,mode,status:mode==='websocket'?'subscribed':'polling',attempt:1,snapshotAt:Date.now(),points:[{day:'2026-11-03',time:'09:30',price:84,avgPrice:84,volume:100,prevClose:84},{day:'2026-11-03',time:'09:31',price:84.6,priceText:'84.600',avgPrice:84.3,avgPriceText:'84.3000',volume:200,prevClose:84,prevCloseText:'84.000'}]};minuteFeeds.set(id,update);minuteListeners.forEach(fn=>fn(update));},
        unsubscribeMinuteFeed:async(id)=>{minuteFeeds.delete(id)},
        refreshMinuteFeed:async()=>{window.test.emitMinute({status:'reconnecting',attempt:2,retryAt:undefined})},
        openStockIndustry:async()=>{window.test.opens++},
        updateStockIndustry:async(code,patch)=>{Object.assign(industry,patch);snapshot={...snapshot};listeners.forEach(fn=>fn(snapshot));},
        updateWatchFloatConfig:async(patch)=>{snapshot={...snapshot,config:{...snapshot.config,watch_float:{...snapshot.config.watch_float,...patch}}};listeners.forEach(fn=>fn(snapshot));},
        setSectorInterest:async(key,interest)=>{window.test.interests.push(interest)},
        onState:fn=>{listeners.add(fn);return()=>listeners.delete(fn)},
        resizeWindow:async(w,h)=>{window.test.sizes.push([w,h])},resizeWindowHeight:async()=>{},
        onCycleStock:()=>()=>{},openWatchlistFloatSettings:async()=>{}
      };
      // Require after installing the mock: modules bind window.finBox during evaluation.
      const {MainWorkspace}=require('./src/renderer/views/MainWorkspace');
      const {IndustryPanel,SectorBadge}=require('./src/renderer/components/IndustryPanel');
      const {WatchlistFloatView,CamouflageFloatView}=require('./src/renderer/components/FloatingWindows');
      const {GroupedWatchlist}=require('./src/renderer/components/WatchTree');
      const {KLineView}=require('./src/renderer/components/KLineView');
      const {WatchFloatIndustrySettings}=require('./src/renderer/components/WatchFloatIndustrySettings');
      function Settings(){const [state,setState]=React.useState(snapshot);React.useEffect(()=>window.finBox.onState(setState),[]);return <main style={{padding:20,background:'#fff',height:'100vh'}}><WatchFloatIndustrySettings stocks={[...state.stocks,{config:{code:'sh600000',tags:[],positions:[]},market:{name:'浦发银行'}}]} config={state.config.watch_float} onConfigChange={window.finBox.updateWatchFloatConfig}/></main>}
      function Main(){const [state,setState]=React.useState(snapshot);React.useEffect(()=>window.finBox.onState(setState),[]);return <main style={{padding:20,color:'#333',background:'#fff',height:'100vh'}}><div>84.60 <SectorBadge state={state} stock={state.stocks[0]} theme={theme}/></div><IndustryPanel state={state} stock={state.stocks[0]} theme={theme}/><div style={{width:300,marginTop:12}}><GroupedWatchlist state={state} stocks={state.stocks} groupNames={['watchlist']} groupOrder={{}} theme={theme} onSelect={()=>{}} expandedKeys={['watch-root','watch-group:watchlist']} onExpandedKeysChange={()=>{}} readOnly/></div></main>}
      if(location.hash==='#kline') window.finBox.fetchKLine=async()=>Array.from({length:36},(_,i)=>{const close=i<18?10+i:44-i;return {day:new Date(Date.UTC(2026,9,i+1)).toISOString().slice(0,10),open:close-.2,close,high:close+.5,low:close-.5,volume:1000};});
      const component=location.hash==='#workspace'?<MainWorkspace/>:location.hash==='#kline'?<KLineView code="sz002594" name="九转测试"/>:location.hash==='#settings'?<Settings/>:location.hash==='#watch'?<WatchlistFloatView/>:location.hash==='#float'?<CamouflageFloatView/>:<Main/>;
      createRoot(document.getElementById('root')).render(<I18nProvider>{component}</I18nProvider>);
    `;
    await build({ stdin: { contents: entry, resolveDir: root, loader: 'tsx' }, bundle: true, outfile: path.join(testDir, 'ui.js'), platform: 'browser', jsx: 'automatic',
      plugins: [{ name: 'yaml-raw', setup(build) {
        build.onResolve({ filter: /\.yaml\?raw$/ }, args => ({ path: path.resolve(args.resolveDir, args.path.replace(/\?raw$/, '')), namespace: 'raw' }));
        build.onLoad({ filter: /.*/, namespace: 'raw' }, args => ({ contents: fs.readFileSync(args.path, 'utf8'), loader: 'text' }));
      }}] });
    fs.writeFileSync(path.join(testDir, 'index.html'), '<!doctype html><meta charset="utf-8"><link rel="stylesheet" href="ui.css"><div id="root"></div><script src="ui.js"></script>');
    const win = new BrowserWindow({ show: false, width: 760, height: 550, webPreferences: { contextIsolation: false, nodeIntegration: false, backgroundThrottling: false } });
    const errors = [];
    win.webContents.on('console-message', (event) => { if (event.level === 'error') errors.push(event.message); });
    const evaluate = async (code) => {
      try { return await win.webContents.executeJavaScript(code); }
      catch(error) { throw new Error(`Renderer evaluation failed: ${code}\n${JSON.stringify(errors)}`, {cause:error}); }
    };
    const until = async (code) => {
      const deadline = Date.now() + 5000;
      while (Date.now() < deadline) {
        if (await evaluate(`Boolean(${code})`)) return;
        await new Promise(resolve => setTimeout(resolve, 40));
      }
      throw new Error('UI condition timed out: ' + code + '\n' + JSON.stringify({ errors, body: await evaluate('document.body.innerText') }));
    };
    await win.loadFile(path.join(testDir, 'index.html'));
    await until('document.querySelector("select") && !document.querySelector("select").disabled');
    assert.equal(await evaluate('window.test.opens'), 1);
    assert.equal(await evaluate('document.querySelector("select").value'), '01801095');
    await evaluate('document.querySelectorAll("input[type=checkbox]")[0].click()');
    await until('document.querySelector(".sector-badge")');
    await until('document.querySelector(".watch-tree-stock .sector-badge")');
    assert.equal(await evaluate('document.querySelector(".watch-tree-stock").getBoundingClientRect().height'), 28);
    assert.equal(await evaluate('document.querySelector(".sector-badge").textContent.trim()'), '+1.00');
    await evaluate('document.querySelector("button").click()');
    await until('document.querySelector(".industry-chart canvas")');
    await until('window.test.interests.some(item=>item.chart_codes.includes("sz002594"))');
    await evaluate('document.querySelector("select").value="01801880";document.querySelector("select").dispatchEvent(new Event("change",{bubbles:true}))');
    await until('document.querySelector(".industry-current").textContent.trim()==="+0.50"');
    await evaluate('document.querySelector("select").value="01801095";document.querySelector("select").dispatchEvent(new Event("change",{bubbles:true}))');
    await until('document.querySelector(".industry-current").textContent.trim()==="+1.00"');
    const screenshot = path.join(testDir, 'industry.png');
    fs.writeFileSync(screenshot, (await win.webContents.capturePage()).toPNG());

    await win.loadURL('about:blank');
    await win.loadFile(path.join(testDir, 'index.html'), { hash: 'settings' });
    await until('document.querySelector(".watch-float-industry-settings")');
    assert.equal(await evaluate('window.test.opens'), 0, 'settings must never query membership');
    assert.equal(await evaluate('window.test.interests.length'), 0, 'settings must not subscribe to market data');
    assert.equal(await evaluate('document.querySelectorAll(".watch-float-industry-row select")[1].disabled'), true);
    await evaluate('document.querySelector(".watch-float-industry-settings > label input").click()');
    await until('window.test.snapshot().config.watch_float.show_industry===false');
    await evaluate('document.querySelector(".watch-float-industry-row input").click()');
    await until('window.test.snapshot().stocks[0].config.industry.show_in_float===true');
    await evaluate('document.querySelector(".watch-float-industry-row select").value="01801880";document.querySelector(".watch-float-industry-row select").dispatchEvent(new Event("change",{bubbles:true}))');
    await until('window.test.snapshot().stocks[0].config.industry.selected_id==="01801880"');
    await until('document.querySelector(".watch-float-industry-row select").value==="01801880" && !document.querySelector(".watch-float-industry-settings > label input").checked && document.querySelector(".watch-float-industry-row input").checked');
    assert.equal(await evaluate('window.test.opens'), 0);
    assert.equal(await evaluate('window.test.interests.length'), 0);
    await new Promise(resolve => setTimeout(resolve, 100));
    fs.writeFileSync(path.join(testDir, 'settings.png'), (await win.webContents.capturePage()).toPNG());

    for (const hash of ['watch', 'float']) {
      await win.loadURL('about:blank');
      await win.loadFile(path.join(testDir, 'index.html'), { hash });
      await until(hash === 'watch' ? 'document.querySelector(".watch-float-row")' : 'document.querySelector(".float-widget")');
      if (hash === 'watch') {
        await until('window.test.sizes.length>0');
        const initialSize = await evaluate('window.test.sizes.at(-1)');
        win.setContentSize(...initialSize);
        await until(`innerWidth===${initialSize[0]} && innerHeight===${initialSize[1]}`);
      }
      assert.equal(await evaluate('window.test.opens'), 0, 'floating windows must never query membership');
      await evaluate('window.test.snapshot().stocks[0].config.industry.show_in_float=true;window.finBox.updateStockIndustry("sz002594",{})');
      await until('document.querySelector(".sector-badge.float")');
      assert.equal(await evaluate('document.querySelector(".sector-badge.float").textContent.trim()'), '+1.00');
      assert.equal(await evaluate(`(()=>{const badge=document.querySelector('.sector-badge.float');const parent=badge.parentElement;const before=badge.previousElementSibling;const a=before.getBoundingClientRect(),b=badge.getBoundingClientRect();const x=getComputedStyle(before),y=getComputedStyle(badge);return b.left>=a.right && Math.abs(b.top-a.top)<3 && x.fontFamily===y.fontFamily && x.fontSize===y.fontSize && x.fontWeight===y.fontWeight})()`), true, 'sector change must sit next to the stock change with matching typography');
      await until('window.test.interests.some(item=>item.codes.includes("sz002594"))');
      if (hash === 'watch') {
        await evaluate('window.finBox.updateWatchFloatConfig({show_industry:false})');
        await until('!document.querySelector(".sector-badge.float")');
        await until('window.test.interests[window.test.interests.length-1].codes.length===0');
        await evaluate('window.finBox.updateWatchFloatConfig({show_industry:true})');
        await until('document.querySelector(".sector-badge.float")');
        await new Promise(resolve => setTimeout(resolve, 100));
        const sectorSize = await evaluate('window.test.sizes.at(-1)');
        win.setContentSize(...sectorSize);
        await until(`innerWidth===${sectorSize[0]} && innerHeight===${sectorSize[1]}`);
        await evaluate(`window.test.savedFloat={stocks:structuredClone(window.test.snapshot().stocks),config:structuredClone(window.test.snapshot().config.watch_float)};window.test.addStock('sh600000','名称较长的自选股票');window.finBox.updateWatchFloatConfig({stock_codes:['sz002594','sh600000'],columns:['name','price','change','day_profit'],style:{...window.test.snapshot().config.watch_float.style,font_size:15}})`);
        await until('document.querySelectorAll(".watch-float-row").length===2');
        await new Promise(resolve => setTimeout(resolve, 100));
        const preferred = await evaluate('window.test.sizes.at(-1)');
        win.setContentSize(...preferred);
        await until(`innerWidth===${preferred[0]} && innerHeight===${preferred[1]}`);
        const floatContentsFit = `(()=>{const body=document.querySelector('.watch-float-body'), bounds=body.getBoundingClientRect();return Array.from(document.querySelectorAll('.watch-float-row')).every(row=>{const r=row.getBoundingClientRect();return r.bottom<=bounds.bottom-8 && Array.from(row.querySelectorAll('.watch-float-cell')).every(cell=>{const c=cell.getBoundingClientRect();return c.left>=bounds.left && c.right<=bounds.right && cell.scrollWidth<=cell.clientWidth+1})})})()`;
        assert.equal(await evaluate(floatContentsFit), true, 'automatic float size must include all rows, columns, padding and borders: '+JSON.stringify(await evaluate(`({requested:window.test.sizes,rects:Array.from(document.querySelectorAll('.watch-float-body,.watch-float-content,.watch-float-list,.watch-float-row,.watch-float-cell')).map(el=>({class:el.className,rect:el.getBoundingClientRect().toJSON(),scroll:el.scrollWidth,client:el.clientWidth}))})`)));
        win.setContentSize(900,350);
        await until('innerWidth===900 && innerHeight===350');
        await evaluate('window.test.sizes=[];window.test.snapshot().stocks[0].market.current_price=1234.56;window.finBox.updateStockIndustry("sz002594",{})');
        await new Promise(resolve => setTimeout(resolve, 150));
        assert.equal(await evaluate('window.test.sizes.every(([w,h])=>w>=900 && h>=350)'), true, 'market refresh must not undo a manually enlarged float');
        assert.equal(await evaluate(floatContentsFit), true);
        fs.writeFileSync(path.join(testDir, 'watch-manual-resize.png'), (await win.webContents.capturePage()).toPNG());
        // Apply automatic requests to the actual hidden BrowserWindow and let ResizeObserver settle.
        const settleFloatSize = async () => {
          for (let i=0;i<6;i++) {
            await new Promise(resolve => setTimeout(resolve, 60));
            const requested = await evaluate('window.test.sizes.at(-1)');
            if (!requested) return;
            const actual = await evaluate('[innerWidth,innerHeight]');
            if (actual[0]===requested[0] && actual[1]===requested[1]) return;
            win.setContentSize(...requested);
          }
          assert.fail('float resize must settle without a resize feedback loop');
        };
        await evaluate(`for(let i=0;i<10;i++)window.test.addStock('sz'+String(i).padStart(6,'0'),'横向测试股票'+i);window.test.sizes=[];window.finBox.updateWatchFloatConfig({layout:'horizontal',stock_codes:window.test.snapshot().stocks.map(s=>s.config.code)})`);
        await until('document.querySelectorAll(".watch-float-row.horizontal").length===12 && window.test.sizes.length>0');
        await settleFloatSize();
        assert.equal(await evaluate(floatContentsFit), true, 'wrapped horizontal rows must be fully visible after automatic sizing');
        win.setContentSize(950,450);
        await until('innerWidth===950 && innerHeight===450');
        await evaluate('window.test.sizes=[];window.test.snapshot().stocks[0].market.current_price=9999.99;window.finBox.updateStockIndustry("sz002594",{})');
        await new Promise(resolve => setTimeout(resolve, 150));
        assert.equal(await evaluate('window.test.sizes.every(([w,h])=>w===950 && h>=450)'), true, 'horizontal refresh must preserve manual width and height');
        assert.equal(await evaluate(floatContentsFit), true, 'horizontal names and values must not be squeezed or ellipsized');
        fs.writeFileSync(path.join(testDir, 'watch-horizontal-resize.png'), (await win.webContents.capturePage()).toPNG());
        await evaluate(`window.finBox.fetchStockNews=async()=>({items:[],hasMore:false});window.test.sizes=[];window.finBox.updateWatchFloatConfig({show_news:true})`);
        await until('document.querySelector(".watch-float-news.horizontal")');
        await settleFloatSize();
        assert.equal(await evaluate(floatContentsFit), true, 'news must not clip the stock rows');
        win.setContentSize(120,70);
        await until('innerWidth===120 && innerHeight===70');
        assert.equal(await evaluate(`(()=>{const body=document.querySelector('.watch-float-body');body.scrollTop=body.scrollHeight;body.scrollLeft=body.scrollWidth;return getComputedStyle(body).overflow==='auto' && body.scrollTop>0 && body.scrollLeft>0})()`), true, 'screen-constrained content must remain reachable by scrolling');
        console.log('PASS: 自选浮窗边框与行高测量、手动拉长后行情刷新保留尺寸、横向多行和新闻、窄窗口滚动访问完整数据');
        await evaluate('window.test.snapshot().stocks=window.test.savedFloat.stocks;window.test.snapshot().config.stocks=window.test.savedFloat.stocks.map(s=>s.config);window.finBox.updateWatchFloatConfig(window.test.savedFloat.config)');
        win.setContentSize(760,550);
      }
      fs.writeFileSync(path.join(testDir, hash + '.png'), (await win.webContents.capturePage()).toPNG());
    }
    await win.loadURL('about:blank');
    win.setSize(1360,900);
    await win.loadFile(path.join(testDir, 'index.html'), { hash: 'workspace' });
    await until('document.querySelector(".workspace .watch-tree-group-title")');
    await evaluate('document.querySelector(".watch-tree-group-title").closest(".ant-tree-treenode").querySelector(".ant-tree-switcher").click()');
    await until('document.querySelector(".workspace .watch-tree-stock")');
    assert.equal(await evaluate('Array.from(document.querySelectorAll("button")).some(b=>/AI|策略监控/.test(b.textContent+" "+b.title+" "+b.getAttribute("aria-label")))'), false);
    await evaluate('document.querySelector(".watch-tree-stock").dispatchEvent(new MouseEvent("dblclick",{bubbles:true}))');
    await until('document.querySelector(".stock-detail-view .industry-panel")');
    await until('document.querySelector(".strategy-note-section textarea")');
    assert.equal(await evaluate('/交易强度|THS DISCUSSIONS/.test(document.body.innerText)'), false);
    assert.equal(await evaluate('document.querySelectorAll("[class*=stock-ai], [class*=strategy-monitor], [class*=intensity-], .comments-panel").length'), 0);
    assert.equal(await evaluate('document.querySelectorAll(".stock-note-section textarea").length'), 2);
    await new Promise(resolve => setTimeout(resolve, 150));
    fs.writeFileSync(path.join(testDir, 'workspace.png'), (await win.webContents.capturePage()).toPNG());
    console.log('PASS: 主界面和详情删除入口验证，保留行业板块、策略笔记与每日笔记');
    const outerTabs = await evaluate('document.querySelectorAll(".editor-region > .tab-strip > button").length');
    assert.deepEqual(await evaluate('Array.from(document.querySelectorAll(".stock-detail-tabs [role=tab]")).map(tab=>[tab.textContent,tab.getAttribute("aria-selected")])'), [['概览','true'],['分时','false']]);
    assert.equal(await evaluate('document.querySelector(".minute-panel")'), null);
    assert.deepEqual(await evaluate('window.test.minuteCodes'), [], 'overview must not request minute data');
    await evaluate(`(()=>{
      const setInput=(selector,value)=>{const input=document.querySelector(selector);Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(input,value);input.dispatchEvent(new Event('input',{bubbles:true}));};
      document.querySelector('.positions-title button').click();
      setInput('.tag-entry input','待确认标签');
    })()`);
    await until('document.querySelector(".position-row input")');
    await evaluate(`(()=>{const input=document.querySelector('.position-row input');Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(input,'测试账户');input.dispatchEvent(new Event('input',{bubbles:true}));})()`);
    await evaluate('document.querySelectorAll(".stock-detail-tabs [role=tab]")[1].click()');
    await until('document.querySelector(".stock-detail-minute-tab .minute-chart canvas")');
    assert.equal(await evaluate('document.querySelectorAll(".editor-region > .tab-strip > button").length'), outerTabs, 'minute chart belongs inside stock details');
    assert.equal(await evaluate('document.querySelector(".detail-table").closest("[role=tabpanel]").hidden'), true);
    assert.equal(await evaluate('document.querySelectorAll(".stock-note-section textarea").length'), 2);
    assert.deepEqual(await evaluate('window.test.minuteCodes'), ['sz002594']);
    const chartFits = `(()=>{const tab=document.querySelector('.stock-detail-minute-tab');const chart=document.querySelector('.minute-panel').getBoundingClientRect();const canvas=document.querySelector('.minute-chart canvas').getBoundingClientRect();const shell=document.querySelector('.minute-chart-shell').getBoundingClientRect();const controls=document.querySelector('.minute-actions').getBoundingClientRect();return Math.abs(tab.clientWidth-chart.width)<2 && chart.height>400 && canvas.right<=chart.right+1 && canvas.bottom<=shell.bottom+1 && controls.right<=chart.right+1 && tab.scrollWidth<=tab.clientWidth+1})()`;
    assert.equal(await evaluate(chartFits), true, 'minute chart must fill its tab');
    win.setSize(1200,800);
    await until(chartFits);
    await new Promise(resolve => setTimeout(resolve, 150));
    fs.writeFileSync(path.join(testDir, 'workspace-minute.png'), (await win.webContents.capturePage()).toPNG());
    assert.match(await evaluate('document.querySelector(".minute-feed-status").innerText'), /腾讯自选股.*WebSocket/);
    assert.match(await evaluate('document.querySelector(".minute-feed-status").innerText'), /已连接/);
    assert.equal(await evaluate('window.test.chartOption().xAxis[0].data.at(-1)'), '15:00');
    assert.equal(await evaluate('window.test.chartOption().series[0].data.at(-1)'), null, 'future minutes must remain blank');
    assert.equal(await evaluate('window.test.chartOption().dataZoom.length'), 1, 'minute chart must not use a range slider');
    assert.equal(await evaluate('window.test.chartOption().dataZoom[0].type'), 'inside');
    assert.equal(await evaluate('document.querySelector(".minute-price-key strong").textContent'), '84.600');
    assert.equal(await evaluate('document.querySelector(".minute-average-key strong").textContent'), '84.3000');
    const rawTooltip = await evaluate('window.test.chartOption().tooltip[0].formatter([{axisValue:"09:31"}])');
    assert.match(rawTooltip, /84\.600/);
    assert.match(rawTooltip, /84\.3000/);
    assert.equal(await evaluate('window.test.chartOption().yAxis[0].axisLabel.formatter(84.6)'), '84.600');
    const hoverHelp = async (selector, text) => {
      const position = await evaluate(`(()=>{const button=document.querySelector('${selector}');button.scrollIntoView({block:'nearest'});const rect=button.getBoundingClientRect();return {x:Math.round(rect.left+rect.width/2),y:Math.round(rect.top+rect.height/2)}})()`);
      win.webContents.sendInputEvent({type:'mouseMove',...position});
      await until(`Array.from(document.querySelectorAll('[role=tooltip]')).some(el=>el.textContent.includes('${text}') && el.getBoundingClientRect().width>0 && getComputedStyle(el.closest('.ant-tooltip')).visibility!=='hidden')`);
      await new Promise(resolve => setTimeout(resolve, 250));
      assert.equal(await evaluate(`Array.from(document.querySelectorAll('[role=tooltip]')).some(el=>el.textContent.includes('${text}') && Number(getComputedStyle(el.closest('.ant-tooltip')).opacity)>0.95 && el.getBoundingClientRect().height>0)`), true, 'hover tooltip must be visibly rendered after its animation');
      fs.writeFileSync(path.join(testDir, selector.slice(1)+'.png'), (await win.webContents.capturePage()).toPNG());
      win.webContents.sendInputEvent({type:'mouseMove',x:5,y:5});
    };
    await hoverHelp('.minute-interaction-help', '双击复位');
    await hoverHelp('.minute-widget-help', 'MACDFS');
    console.log('PASS: 两处问号实际鼠标悬停提示，腾讯原始价格与均价小数位和尾零');
    const hoverMinute = async time => {
      const position = await evaluate(`(()=>{const chart=window.test.chart(),rect=chart.getDom().getBoundingClientRect();const x=chart.convertToPixel({xAxisIndex:0},'${time}');const y=chart.convertToPixel({yAxisIndex:0},84.25);window.test.pointerY=Math.round(rect.top+y)-rect.top;return {x:Math.round(rect.left+x),y:Math.round(rect.top+y)}})()`);
      win.webContents.sendInputEvent({type:'mouseMove',...position});
    };
    const crosshairAtPointer = `(()=>{const chart=window.test.chart(),option=chart.getOption();return [0,1].every(index=>{const axis=option.yAxis[index];return axis.axisPointer.status==='show' && Math.abs(chart.convertToPixel({yAxisIndex:index},axis.axisPointer.value)-window.test.pointerY)<1;});})()`;
    const visibleMinuteTooltip = `Array.from(document.querySelectorAll('.minute-chart > div')).find(el=>el.querySelector('b') && getComputedStyle(el).visibility==='visible' && Number(getComputedStyle(el).opacity)>0.95)`;
    await hoverMinute('09:31');
    await until(`${visibleMinuteTooltip} && (${visibleMinuteTooltip}).textContent.includes('09:31')`);
    assert.equal(await evaluate(crosshairAtPointer), true, 'both horizontal crosshair axes must follow cursor height without snapping to price');
    assert.equal(await evaluate('window.test.chartOption().yAxis[1].axisPointer.label.formatter({value:84.25})'), '+0.30%');
    await evaluate('window.test.savedMinutePoints=structuredClone(window.test.minutePoints())');
    // Keep the mouse still through multiple quote refreshes, including a new minute.
    for (let tick = 0; tick < 3; tick++) {
      await new Promise(resolve => setTimeout(resolve, 1000));
      await evaluate(`window.test.emitMinute({points:[...window.test.savedMinutePoints.map(p=>p.time==='09:31'?{...p,price:84.7,priceText:'84.700'}:p),{day:'2026-11-03',time:'09:32',price:84.8,priceText:'84.800',volume:300,prevClose:84}]})`);
      await until(`${visibleMinuteTooltip} && (${visibleMinuteTooltip}).textContent.includes('84.700')`);
      assert.match(await evaluate('document.querySelector(".minute-readout-time").textContent'), /选中.*09:31/);
      assert.equal(await evaluate(crosshairAtPointer), true, 'quote refresh must preserve the horizontal line at cursor height');
    }
    fs.writeFileSync(path.join(testDir, 'minute-crosshair.png'), (await win.webContents.capturePage()).toPNG());
    win.webContents.sendInputEvent({type:'mouseMove',x:5,y:5});
    await until(`!(${visibleMinuteTooltip}) && document.querySelector('.minute-readout-time').textContent.includes('最新')`);
    await evaluate('window.test.emitMinute({status:"live",pushAt:Date.now()})');
    await new Promise(resolve => setTimeout(resolve, 300));
    assert.equal(await evaluate(`Boolean(${visibleMinuteTooltip})`), false, 'quote refresh must not reopen the tooltip after the mouse leaves');
    await hoverMinute('09:31');
    await until(`${visibleMinuteTooltip} && (${visibleMinuteTooltip}).textContent.includes('09:31')`);
    await hoverMinute('13:00');
    await until(`!(${visibleMinuteTooltip})`);
    await hoverMinute('09:30');
    await until(`${visibleMinuteTooltip} && (${visibleMinuteTooltip}).textContent.includes('09:30')`);
    await evaluate('Array.from(document.querySelectorAll(".minute-chart-tools button")).find(b=>b.textContent.includes("全天复位")).click()');
    await until(`!(${visibleMinuteTooltip}) && document.querySelector('.minute-readout-time').textContent.includes('最新')`);
    await evaluate('window.test.emitMinute({points:window.test.savedMinutePoints})');
    await until('window.test.chartOption().series[0].data.filter(value=>value!==null).length===window.test.savedMinutePoints.length');
    console.log('PASS: 分时悬停读数在连续刷新和新分钟后持续显示，移出或无数据处隐藏，移回显示并可复位');
    const minutePointCount = await evaluate('window.test.chartOption().series[0].data.filter(value=>value!==null).length');
    const wheelMinute = async deltaY => {
      const position = await evaluate(`(()=>{const rect=document.querySelector('.minute-chart canvas').getBoundingClientRect();return {x:Math.round(rect.left+rect.width/2),y:Math.round(rect.top+rect.height/3)}})()`);
      win.webContents.sendInputEvent({type:'mouseMove',...position});
      win.webContents.sendInputEvent({type:'mouseWheel',...position,deltaY,canScroll:true});
    };
    const minuteScroll = await evaluate('document.querySelector(".stock-detail-minute-tab").scrollTop');
    await wheelMinute(120);
    await until('window.test.chartOption().dataZoom[0].end-window.test.chartOption().dataZoom[0].start<100');
    const wheelSpan = await evaluate('window.test.chartOption().dataZoom[0].end-window.test.chartOption().dataZoom[0].start');
    assert.equal(await evaluate('window.test.chartOption().series[0].data.filter(value=>value!==null).length'), minutePointCount, 'wheel zoom must preserve the entire minute series');
    await wheelMinute(-120);
    await until(`window.test.chartOption().dataZoom[0].end-window.test.chartOption().dataZoom[0].start>${wheelSpan}`);
    assert.equal(await evaluate('document.querySelector(".stock-detail-minute-tab").scrollTop'), minuteScroll, 'wheel over the plot must not scroll the details page');
    await evaluate('Array.from(document.querySelectorAll(".minute-chart-tools button")).find(b=>b.textContent.includes("全天复位")).click()');
    await until('window.test.chartOption().dataZoom[0].start===0 && window.test.chartOption().dataZoom[0].end===100');
    await evaluate('document.querySelector("button[aria-label=放大分时图]").click()');
    await until('window.test.chartOption().dataZoom[0].end-window.test.chartOption().dataZoom[0].start<100');
    await evaluate('Array.from(document.querySelectorAll(".minute-chart-tools button")).find(b=>b.textContent.includes("全天复位")).click()');
    await until('window.test.chartOption().dataZoom[0].start===0 && window.test.chartOption().dataZoom[0].end===100');
    await evaluate('window.test.emitMinute({status:"reconnecting",message:"测试：网络已断开",retryAt:Date.now()+5000})');
    await until('document.querySelector(".minute-feed-status[role=alert]")');
    assert.match(await evaluate('document.querySelector(".minute-feed-status").innerText'), /已断线.*自动重连/);
    assert.match(await evaluate('document.querySelector(".minute-feed-connection strong").title'), /模式保持 WebSocket/);
    assert.equal(await evaluate('document.querySelector(".minute-actions select").value'), 'websocket', 'disconnection must never switch the selected mode to HTTP');
    await evaluate('document.querySelector(".minute-title button").click()');
    await until('document.querySelector(".minute-feed-status").innerText.includes("连接中")');
    await until(chartFits);
    fs.writeFileSync(path.join(testDir, 'workspace-minute-reconnecting.png'), (await win.webContents.capturePage()).toPNG());
    await evaluate('window.test.emitMinute({status:"live",message:undefined,pushAt:Date.now()})');
    await until('!document.querySelector(".minute-feed-status[role=alert]")');
    await evaluate(`window.test.beforeNinePoints=structuredClone(window.test.minutePoints());window.test.emitMinute({points:Array.from({length:13},(_,i)=>({day:'2026-11-03',time:'09:'+String(30+i).padStart(2,'0'),price:84+i/10,priceText:(84+i/10).toFixed(3),prevClose:84,volume:100}))})`);
    await until('window.test.chartOption().series[0].markPoint.data.length===9');
    assert.deepEqual(await evaluate('window.test.chartOption().series[0].markPoint.data.map(p=>p.value)'), [1,2,3,4,5,6,7,8,9]);
    assert.equal(await evaluate('window.test.chartOption().series[0].markPoint.data.at(-1).coord[0]'), '09:42');
    assert.equal(await evaluate('window.test.chartOption().series[0].markPoint.data.filter(p=>p.label.show).length'), 1, 'full-session view shows completed 9 without overlapping intermediate labels');
    assert.equal(await evaluate('window.test.chartOption().series[0].markPoint.data.at(-1).label.rich.badge.width'), 18);
    assert.equal(await evaluate('window.test.chartOption().series.find(s=>s.id==="minute-signal-segments").data.filter(v=>v!==null).length'), 4, 'completed nine highlights a short span of actual prices');
    await evaluate('window.test.chart().dispatchAction({type:"dataZoom",start:0,end:5})');
    await until('window.test.chartOption().series[0].markPoint.data.every(p=>p.label.show)');
    await evaluate('window.test.chart().dispatchAction({type:"dataZoom",start:0,end:100})');
    await until('window.test.chartOption().series[0].markPoint.data.filter(p=>p.label.show).length===1');
    assert.match(await evaluate('window.test.chartOption().tooltip[0].formatter([{axisValue:"09:42"}])'), /神奇九转.*9\/9/);
    fs.writeFileSync(path.join(testDir, 'minute-nine-turn.png'), (await win.webContents.capturePage()).toPNG());
    assert.equal(await evaluate('document.querySelectorAll(".minute-indicator-tools [role=switch]").length'), 2, 'both indicator switches are directly available above the minute chart');
    assert.equal(await evaluate('document.querySelector(".minute-indicator-tools").getBoundingClientRect().bottom<=document.querySelector(".minute-chart-shell").getBoundingClientRect().top'), true);
    await evaluate('document.querySelector(".minute-indicator-tools [role=switch][aria-label=神奇九转]").click()');
    await until('window.test.chartOption().series[0].markPoint.data.length===0');
    assert.equal(await evaluate('document.querySelector(".minute-indicator-tools [aria-label=神奇九转]").getAttribute("aria-checked")'), 'false');
    assert.doesNotMatch(await evaluate('window.test.chartOption().tooltip[0].formatter([{axisValue:"09:42"}])'), /神奇九转/);
    assert.equal(await evaluate('window.test.chartOption().series.find(s=>s.id==="minute-signal-segments").data.every(v=>v===null)'), true, 'turning nine off clears its price-line highlight');
    assert.equal(await evaluate('window.test.chartOption().series[0].data.filter(value=>value!==null).length'), 13);
    await evaluate('document.querySelector(".minute-indicator-tools [role=switch][aria-label=神奇九转]").click();window.test.emitMinute({points:window.test.beforeNinePoints})');
    await until('window.test.chartOption().series[0].data.filter(value=>value!==null).length===window.test.beforeNinePoints.length');
    await evaluate(`window.test.emitMinute({points:Array.from({length:22},(_,i)=>({day:'2026-11-03',time:'09:'+String(30+i).padStart(2,'0'),price:i===21?101:100+i*.01,prevClose:100,volume:i===21?300:100}))})`);
    await until('window.test.chartOption().series[0].markPoint.data.some(p=>p.name==="breakout")');
    assert.equal(await evaluate('window.test.chartOption().series[0].markPoint.data.filter(p=>p.name==="accumulation").length'), 1);
    assert.equal(await evaluate('window.test.chartOption().series[0].markPoint.data.find(p=>p.name==="accumulation").coord[0]'), '09:50');
    assert.equal(await evaluate('window.test.chartOption().series[0].markPoint.data.find(p=>p.name==="breakout").coord[0]'), '09:51');
    assert.match(await evaluate('window.test.chartOption().tooltip[0].formatter([{axisValue:"09:51"}])'), /突.*量倍 3.00/);
    const signalStyle = await evaluate('window.test.chartOption().series[0].markPoint.data.find(p=>p.name==="breakout")');
    assert.equal(signalStyle.label.formatter, '突');
    assert.equal(signalStyle.label.fontSize, 11, 'breakout is a small text label');
    assert.equal(signalStyle.symbolSize, 0, 'no dot or circular badge around the signal text');
    assert.equal(signalStyle.label.rich, undefined);
    const badgeTextBounds = await evaluate(`window.test.chart().getZr().storage.getDisplayList().filter(el=>el.type==='tspan' && ['9','积','突'].includes(el.style.text) && !el.invisible && !el.ignore).map(el=>{const rect=el.getBoundingRect().clone();rect.applyTransform(el.getComputedTransform());return {text:el.style.text,x:rect.x,y:rect.y,width:rect.width,height:rect.height}})`);
    assert.deepEqual(badgeTextBounds.map(b=>b.text).sort(), ['9','积','突'].sort());
    for (let i=0;i<badgeTextBounds.length;i++) for (let j=i+1;j<badgeTextBounds.length;j++) {
      const a=badgeTextBounds[i],b=badgeTextBounds[j];
      assert.equal(a.x<b.x+b.width && a.x+a.width>b.x && a.y<b.y+b.height && a.y+a.height>b.y,false, 'signal text must not overlap: '+JSON.stringify([a,b]));
    }
    fs.writeFileSync(path.join(testDir, 'minute-price-volume-signals.png'), (await win.webContents.capturePage()).toPNG());
    await evaluate('window.test.chart().dispatchAction({type:"dataZoom",start:0,end:15})');
    await until('window.test.chartOption().dataZoom[0].end===15');
    fs.writeFileSync(path.join(testDir, 'minute-signal-style-zoomed.png'), (await win.webContents.capturePage()).toPNG());
    const feedsBeforeToggles = await evaluate('window.test.minuteCodes.length');
    await evaluate('document.querySelector(".minute-indicator-tools [role=switch][aria-label=\'积 / 突\']").click()');
    await until('window.test.chartOption().series[0].markPoint.data.every(p=>p.name==="nine-turn")');
    assert.equal(await evaluate('document.querySelector(".minute-indicator-tools [aria-label=\'积 / 突\']").getAttribute("aria-checked")'), 'false');
    assert.doesNotMatch(await evaluate('window.test.chartOption().tooltip[0].formatter([{axisValue:"09:51"}])'), /OBV|量倍/);
    assert.equal(await evaluate('window.test.chartOption().series.find(s=>s.id==="minute-accumulation-segments").data.every(v=>v===null)'), true, 'turning accumulation off clears its price-line highlight');
    assert.equal(await evaluate('window.test.chartOption().series[0].data.filter(value=>value!==null).length'), 22);
    await evaluate('document.querySelector(".minute-indicator-tools [role=switch][aria-label=神奇九转]").click()');
    await until('window.test.chartOption().series[0].markPoint.data.length===0');
    assert.equal(await evaluate('window.test.chartOption().series.find(s=>s.id==="minute-signal-segments").data.every(v=>v===null)'), true, 'both switches off clear all signal highlights');
    await until('Array.from(document.querySelectorAll(".minute-indicator-tools [role=switch]")).every(el=>el.getAttribute("aria-checked")==="false")');
    await new Promise(resolve => setTimeout(resolve, 300)); // Let the switch animation and compositor settle for the screenshot.
    fs.writeFileSync(path.join(testDir, 'minute-indicators-off.png'), (await win.webContents.capturePage()).toPNG());
    await evaluate('document.querySelector(".minute-indicator-tools [role=switch][aria-label=神奇九转]").click();document.querySelector(".minute-indicator-tools [role=switch][aria-label=\'积 / 突\']").click()');
    await until('window.test.chartOption().series[0].markPoint.data.some(p=>p.name==="breakout") && window.test.chartOption().series[0].markPoint.data.some(p=>p.name==="nine-turn")');
    assert.equal(await evaluate('window.test.chartOption().dataZoom[0].end'), 15, 'all switch combinations preserve zoom');
    assert.equal(await evaluate('window.test.minuteCodes.length'), feedsBeforeToggles, 'indicator switches never resubscribe or request market data');
    await evaluate('window.test.chart().dispatchAction({type:"dataZoom",start:0,end:100});document.querySelector(".signal-settings-button").click()');
    await until('document.querySelector(".signal-settings input")');
    await evaluate(`(()=>{const input=document.querySelector('.signal-settings input');Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(input,'5');input.dispatchEvent(new Event('input',{bubbles:true}));})()`);
    await until('JSON.parse(localStorage.getItem("fin-box.minute-signal-options")).window===5');
    await evaluate('document.querySelector(".signal-settings button").click()');
    await until('JSON.parse(localStorage.getItem("fin-box.minute-signal-options")).window===20');
    await evaluate('document.querySelector(".signal-settings-button").click();window.test.emitMinute({points:window.test.beforeNinePoints})');
    await until('window.test.chartOption().series[0].data.filter(value=>value!==null).length===window.test.beforeNinePoints.length');
    console.log('PASS: OBV积累与放量突破标记、提示、开关、参数持久化，缩放自动调整九转标签密度');
    await evaluate('document.querySelectorAll(".stock-detail-tabs [role=tab]")[1].dispatchEvent(new KeyboardEvent("keydown",{key:"Home",bubbles:true}))');
    await until('document.querySelectorAll(".stock-detail-tabs [role=tab]")[0].getAttribute("aria-selected")==="true" && !document.querySelector(".minute-panel")');
    assert.equal(await evaluate('document.activeElement===document.querySelectorAll(".stock-detail-tabs [role=tab]")[0]'), true);
    assert.equal(await evaluate('document.querySelector(".position-row input").value'), '测试账户', 'position drafts survive inner tab changes');
    assert.equal(await evaluate('document.querySelector(".tag-entry input").value'), '待确认标签', 'tag drafts survive inner tab changes');
    assert.equal(await evaluate('window.test.activeMinuteFeeds()'), 0, 'leaving minute tab must release its feed');
    console.log('PASS: 股票详情分时标签、自适应、无需修饰键的滚轮缩放、缩放复位、断线重连提示、WebSocket 模式保持与订阅释放');
    // Open pages keep their own inner tab, even when their view is temporarily unmounted.
    const chooseSection = async section => {
      await evaluate(`Array.from(document.querySelectorAll('.stock-detail-tabs [role=tab]')).find(el=>el.textContent==='${section}').click()`);
      await until(`document.querySelector('.stock-detail-tabs [aria-selected=true]').textContent==='${section}'`);
    };
    const openStock = async name => {
      await evaluate(`Array.from(document.querySelectorAll('.workspace .watch-tree-stock')).find(el=>el.textContent.includes('${name}')).dispatchEvent(new MouseEvent('dblclick',{bubbles:true}))`);
      await until(`document.querySelector('.stock-detail-view .detail-heading').textContent==='${name}'`);
    };
    const activateStockPage = async (name, section) => {
      await evaluate(`Array.from(document.querySelectorAll('.editor-region > .tab-strip > button')).find(el=>el.textContent.includes('${name}')).click()`);
      await until(`document.querySelector('.stock-detail-view .detail-heading').textContent==='${name}' && document.querySelector('.stock-detail-tabs [aria-selected=true]').textContent==='${section}'`);
    };
    await chooseSection('分时');
    await evaluate('window.test.addStock("sh600000","浦发银行")');
    await until('document.querySelectorAll(".workspace .watch-tree-stock").length===2');
    await openStock('浦发银行');
    assert.equal(await evaluate('document.querySelector(".stock-detail-tabs [aria-selected=true]").textContent'), '概览');
    await activateStockPage('比亚迪', '分时');
    assert.equal(await evaluate('window.test.activeMinuteFeeds()'), 1);
    await activateStockPage('浦发银行', '概览');
    assert.equal(await evaluate('window.test.activeMinuteFeeds()'), 0);
    await chooseSection('分时');
    await activateStockPage('比亚迪', '分时');
    await chooseSection('概览');
    await activateStockPage('浦发银行', '分时');
    await evaluate('document.querySelector(".editor-region > .tab-strip > button.fixed").click()');
    await until('!document.querySelector(".stock-detail-view") && window.test.activeMinuteFeeds()===0');
    await activateStockPage('浦发银行', '分时');
    await evaluate('document.querySelector(".editor-tab.active .tab-close").click()');
    await until('document.querySelector(".stock-detail-view .detail-heading").textContent==="比亚迪"');
    assert.equal(await evaluate('document.querySelector(".stock-detail-tabs [aria-selected=true]").textContent'), '概览');
    await openStock('浦发银行');
    assert.equal(await evaluate('document.querySelector(".stock-detail-tabs [aria-selected=true]").textContent'), '概览', 'closed page must reopen with its default tab');
    await chooseSection('分时');
    await evaluate('document.querySelector(".editor-tab.active").dispatchEvent(new MouseEvent("contextmenu",{bubbles:true,clientX:400,clientY:100}))');
    await until('document.querySelector(".tab-context-menu")');
    await evaluate('Array.from(document.querySelectorAll(".tab-context-menu button")).find(el=>el.textContent.includes("Close Others")).click()');
    await until('document.querySelectorAll(".editor-tab .tab-close").length===1');
    assert.equal(await evaluate('document.querySelector(".stock-detail-tabs [aria-selected=true]").textContent'), '分时', 'closing other pages must preserve the remaining page state');
    assert.equal(await evaluate('window.test.activeMinuteFeeds()'), 1);
    console.log('PASS: 每个股票页面独立保留概览/分时标签，跨页面切换、临时离开及关闭其他页保持，关闭重开重置');
    await win.loadURL('about:blank');
    await win.loadFile(path.join(testDir, 'index.html'), {hash:'kline'});
    await until('document.querySelector(".candles canvas")');
    await until('window.test.candles()?.getOption().series?.[0]?.markPoint?.data.some(p=>p.value===9)');
    assert.equal(await evaluate('window.test.candles().getOption().series[0].markPoint.data.filter(p=>p.value===9).length'), 2);
    assert.equal(await evaluate('window.test.candles().getOption().series[0].markPoint.data.some(p=>p.label.position==="top") && window.test.candles().getOption().series[0].markPoint.data.some(p=>p.label.position==="bottom")'), true);
    fs.writeFileSync(path.join(testDir, 'kline-nine-turn.png'), (await win.webContents.capturePage()).toPNG());
    await evaluate('window.test.candles().dispatchAction({type:"dataZoom",start:10,end:80})');
    await evaluate('document.querySelector(".kline-header-actions .chart-indicator-toggle input").click()');
    await until('window.test.candles().getOption().series[0].markPoint.data.length===0');
    assert.deepEqual(await evaluate('window.test.candles().getOption().dataZoom.map(z=>[z.start,z.end])'), [[10,80],[10,80]], 'indicator toggle preserves K-line zoom');
    assert.equal(await evaluate('window.test.candles().getOption().series[0].data.length'), 36);
    await evaluate('Array.from(document.querySelectorAll(".scale-tabs button")).find(b=>b.textContent==="周K").click()');
    await until('window.test.candles()?.getOption().series?.[0]?.data.length<36');
    assert.equal(await evaluate('document.querySelector(".chart-indicator-toggle input").checked'), false);
    await evaluate('document.querySelector(".chart-indicator-toggle input").click()');
    assert.equal(await evaluate('window.test.candles().getOption().series[0].data.length<13'), true);
    await until('window.test.candles().getOption().series[0].markPoint.data.every(p=>p.value<9)');
    console.log('PASS: 分时与K线神奇九转的1–9标记、上下方向、开关和周期切换，无额外数据请求');
    assert.deepEqual(errors, []);
    console.log('PASS: 行业选择、显示开关、分时、自选列表、两类浮窗、配置页行业选择与总开关；无真实网络请求。');
    console.log('UI screenshots: ' + testDir);
    win.destroy(); app.exit(0);
  }).catch(error => { console.error(error); app.exit(1); });
}
