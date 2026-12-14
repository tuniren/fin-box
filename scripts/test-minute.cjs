const assert = require('node:assert/strict');
const { test } = require('node:test');
const { buildSync } = require('esbuild');
const Module = require('node:module');
const path = require('node:path');
function load(entry) {
  const result = buildSync({ entryPoints: [entry], bundle: true, platform: 'node', format: 'cjs', write: false, external: ['undici'] });
  const mod = new Module(path.resolve(entry + '.test.cjs'), module);
  mod.filename = path.resolve(entry + '.test.cjs'); mod.paths = module.paths;
  mod._compile(result.outputFiles[0].text, mod.filename); return mod.exports;
}
const { TencentMinuteFeed, mergeTencentQuote, TENCENT_PUSH_URL } = load('src/main/tencentMinute.ts');
const { minuteTimeline, minutePriceBounds } = load('src/shared/minuteChart.ts');
const { sourceNumberText, sourceDecimalPlaces, minutePricePrecision, formatMinutePrice } = load('src/shared/marketNumber.ts');
const { fetchTencentMinuteData } = load('src/main/sina.ts');
const flush = () => new Promise(resolve => setImmediate(resolve));
const point = (time, volume = 100, price = 10) => ({ day: '2026-12-14', time, volume, price, prevClose: 10, avgPrice: 10 });
const quote = (stamp, price, total) => ({ '3': String(price), '4': '10', '6': String(total), '30': stamp, '37': String(total * 100 * price / 10000) });
class Socket {
  readyState = 0; onopen = null; onclose = null; onmessage = null; onerror = null; sent = []; closed = false;
  send(data) { this.sent.push(JSON.parse(data)); }
  close() { this.closed = true; this.readyState = 3; }
  open() { this.readyState = 1; this.onopen?.(); }
  receive(cmdId, data, topic = 'quote_qt') { this.onmessage?.({ data: JSON.stringify({ cmdId, topic, topicDataJson: JSON.stringify(data) }) }); }
  ack() { this.receive(101, { subNum: 1 }); }
  push(fields, code = 'sz002594') { this.receive(201, { qt: [{ code, kv: fields }] }); }
}

test('腾讯原始价格精度保留，包含三位小数、末尾零和均价额外精度', () => {
  for (const text of ['350.400', '1.096', '7.5000', '84', '84.30']) {
    assert.equal(formatMinutePrice(Number(text), text), text);
  }
  assert.equal(formatMinutePrice(84.3, '84.3000', 2), '84.3000');
  assert.equal(formatMinutePrice(84.3), '84.3');
  assert.equal(formatMinutePrice(undefined, '84.300'), '--');
  assert.equal(formatMinutePrice(84.3, '84.400'), '84.3');
  assert.equal(formatMinutePrice(84.3, '<b>84.3</b>'), '84.3');
  assert.equal(sourceNumberText('Infinity'), undefined);
  assert.equal(sourceDecimalPlaces('1.096e-2'), 5);
  const digits = minutePricePrecision([{price:1.096,priceText:'1.096',prevClose:1.09,prevCloseText:'1.090',time:'09:30',volume:0}]);
  assert.equal(digits, 3);
  assert.equal(formatMinutePrice(1.095625, undefined, digits), '1.096', 'computed average follows source price precision');
});

test('HTTP 历史分时原始价格和昨收的小数位完整传递', async () => {
  for (const [code, price, previous, unit] of [['hk00700','350.400','347.200',1], ['sz159001','1.0960','1.0900',100]]) {
    const qt = []; qt[4] = previous;
    const payload = {code:0,data:{[code]:{qt:{[code]:qt},data:{date:'20261214',data:[`0930 ${price} 1000 ${Number(price)*1000*unit}`, ['0931',price,'1200',String(Number(price)*1200*unit)]]}}}};
    const points = await fetchTencentMinuteData(code, undefined, async () => new Response(JSON.stringify(payload)));
    assert.equal(points.length, 2);
    for (const entry of points) {
      assert.equal(entry.price, Number(price)); assert.equal(entry.priceText, price);
      assert.equal(entry.prevCloseText, previous);
      assert.equal(formatMinutePrice(entry.price, entry.priceText), price);
      assert.equal(entry.avgPriceText, undefined, 'HTTP average is calculated from amount and volume');
    }
  }
});

test('WebSocket 保留 A 股和港股价格、昨收和均价的独立源精度', async t => {
  for (const [code, avgTag] of [['sz002594','51'], ['hk00700','73']]) {
    const socket = new Socket(), updates = [];
    const feed = new TencentMinuteFeed(code, code, 'websocket', update => updates.push(structuredClone(update)), {
      snapshot: async () => [], connect: async () => ({socket,dispose(){}})
    });
    t.after(() => feed.stop()); feed.start(); await flush(); socket.open(); socket.ack(); await flush();
    socket.push({'3':'350.400','4':'347.200','6':'1000','30':'20261214093001',[avgTag]:'350.3500'}, code);
    let latest = updates.at(-1).points.at(-1);
    assert.equal(latest.priceText, '350.400'); assert.equal(latest.prevCloseText, '347.200');
    assert.equal(latest.avgPriceText, '350.3500');
    socket.push({'3':'350.410','30':'20261214093002'}, code);
    latest = updates.at(-1).points.at(-1);
    assert.equal(latest.priceText, '350.410'); assert.equal(latest.avgPriceText, '350.3500');
  }
});

test('腾讯增量合并：分钟量差分、同分钟更新、跨日、乱序与午休过滤', () => {
  const start = [point('09:30'), point('09:31', 200)];
  const first = mergeTencentQuote(start, 'sz002594', quote('20261214093140', 10.2, 350));
  assert.equal(first.points.at(-1).volume, 250);
  assert.equal(first.points.at(-1).avgPrice, 10.2);
  const next = mergeTencentQuote(first.points, 'sz002594', quote('20261214093201', 10.3, 500), first.stamp);
  assert.deepEqual(next.points.map(p => p.volume), [100, 250, 150]);
  assert.equal(mergeTencentQuote(next.points, 'sz002594', quote('20261214093159', 10, 400), next.stamp), undefined);
  assert.equal(mergeTencentQuote(next.points, 'sz002594', quote('20261214120100', 10, 500)), undefined);
  assert.equal(mergeTencentQuote(next.points, 'sz002594', quote('20261214093300', 10, 90)), undefined);
  assert.deepEqual(mergeTencentQuote(next.points, 'sz002594', quote('20261215093000', 11, 50)).points.map(p => p.volume), [50]);
  assert.equal(mergeTencentQuote(start, 'sz002594', { ...quote('20261214093300', 10, 500), '3': 'NaN' }), undefined);
  const hk = mergeTencentQuote([], 'hk00700', { ...quote('20261214093000', 100, 1000), '37': '100000', '51': '44.2' });
  assert.equal(hk.points[0].avgPrice, 100, 'HK turnover is currency and volume is shares');
});

test('全天坐标保留未来空白、移除午休，价轴围绕昨收对称', () => {
  const times = minuteTimeline([point('09:30')], 'sz002594');
  assert.equal(times[0], '09:30'); assert.equal(times.at(-1), '15:00');
  assert.equal(times.includes('12:00'), false); assert.equal(times.includes('13:00'), true);
  const hk = minuteTimeline([point('09:30')], 'hk00700'); assert.equal(hk.at(-1), '16:00');
  const bounds = minutePriceBounds([point('09:30', 100, 11)]);
  assert.ok(Math.abs((bounds.max + bounds.min) / 2 - 10) < 1e-10);
  assert.ok(minutePriceBounds([point('09:30')], 15).max > 15);
});

test('断线明确通知、保持 WebSocket 模式、退避重连，HTTP 补齐后继续推送', async t => {
  t.mock.timers.enable({ apis: ['setTimeout', 'setInterval', 'Date'], now: 1000000 });
  let snapshot = [point('09:30')], calls = 0;
  const sockets = [], updates = [];
  const feed = new TencentMinuteFeed('test', 'sz002594', 'websocket', value => updates.push(value), {
    snapshot: async () => { calls++; return snapshot; },
    connect: async () => { const socket = new Socket(); sockets.push(socket); return { socket, dispose() {} }; }, retryMs: 100, timeoutMs: 1000, reconcileMs: 10000
  });
  t.after(() => feed.stop());
  feed.start(); await flush();
  const socket = sockets[0]; socket.open();
  assert.equal(socket.sent[0].topic, 'quote_qt');
  assert.equal(JSON.parse(socket.sent[0].topicDataJson).subList[0].code[0], 'sz002594');
  socket.ack(); await flush(); assert.equal(updates.at(-1).status, 'subscribed');
  socket.push(quote('20261214093100', 10.1, 300));
  assert.equal(updates.at(-1).status, 'live'); assert.equal(updates.at(-1).points.at(-1).volume, 200);
  snapshot = [point('09:30'), point('09:31', 200, 10.1), point('09:32', 300, 10.2)];
  socket.onclose(); await flush();
  assert.equal(updates.at(-1).status, 'reconnecting'); assert.match(updates.at(-1).message, /断开/);
  assert.ok(updates.at(-1).retryAt > Date.now()); assert.equal(updates.at(-1).points.at(-1).time, '09:32');
  assert.ok(updates.every(value => value.mode === 'websocket'), 'HTTP filling must never change WebSocket mode');
  t.mock.timers.tick(100); await flush(); assert.equal(sockets.length, 2); assert.equal(updates.at(-1).attempt, 2);
  sockets[1].open(); sockets[1].ack(); await flush();
  sockets[1].push(quote('20261214093300', 10.3, 1000));
  assert.equal(updates.at(-1).status, 'live'); assert.equal(updates.at(-1).points.length, 4);
  assert.equal(updates.at(-1).points.at(-1).volume, 400);
  const prior = calls; feed.stop(); t.mock.timers.tick(120000); await flush();
  assert.equal(calls, prior); assert.ok(sockets.every(item => item.closed));
});

test('拒绝订阅、格式异常、握手超时均重连；停止后忽略迟到连接与 HTTP', async t => {
  t.mock.timers.enable({ apis: ['setTimeout', 'setInterval', 'Date'], now: 1000000 });
  const sockets = [], updates = [];
  const feed = new TencentMinuteFeed('test', 'sz002594', 'websocket', value => updates.push(value), {
    snapshot: async () => [], connect: async () => { const socket = new Socket(); sockets.push(socket); return { socket, dispose() {} }; }, retryMs: 100, timeoutMs: 200
  });
  t.after(() => feed.stop()); feed.start(); await flush(); sockets[0].open(); sockets[0].receive(101, { subNum: 0 }); await flush();
  assert.equal(updates.at(-1).status, 'reconnecting');
  t.mock.timers.tick(100); await flush(); sockets[1].open(); sockets[1].onmessage({ data: 'bad-json' }); await flush();
  assert.match(updates.at(-1).message, /格式异常/);
  t.mock.timers.tick(200); await flush(); t.mock.timers.tick(200); await flush();
  assert.match(updates.at(-1).message, /超时/);
  feed.stop(); const length = updates.length; t.mock.timers.tick(5000); await flush(); assert.equal(updates.length, length);
  let finishConnection, finishSnapshot, disposed = false;
  const late = new Socket();
  const stopped = new TencentMinuteFeed('late', 'sz002594', 'websocket', value => updates.push(value), {
    snapshot: () => new Promise(resolve => { finishSnapshot = resolve; }),
    connect: () => new Promise(resolve => { finishConnection = resolve; })
  });
  stopped.start(); stopped.stop(); const before = updates.length;
  finishConnection({ socket: late, dispose() { disposed = true; } }); finishSnapshot([point('09:30')]); await flush();
  assert.ok(late.closed && disposed); assert.equal(updates.length, before);
});

test('推送先于历史返回、同秒多次增量及 HTTP 迟到时不覆盖新行情', async t => {
  let resolveSnapshot;
  const updates = [], socket = new Socket();
  const feed = new TencentMinuteFeed('race', 'sz002594', 'websocket', value => updates.push(value), {
    snapshot: () => new Promise(resolve => { resolveSnapshot = resolve; }), connect: async () => ({ socket, dispose() {} })
  });
  t.after(() => feed.stop()); feed.start(); await flush(); socket.open(); socket.ack();
  socket.push(quote('20261214093110', 10.1, 300));
  resolveSnapshot([point('09:30')]); await flush();
  assert.equal(updates.at(-1).points.at(-1).volume, 200);
  socket.push({ '3': '10.2', '6': '320' });
  assert.equal(updates.at(-1).points.at(-1).price, 10.2); assert.equal(updates.at(-1).points.at(-1).volume, 220);
  socket.push(quote('20261214093200', 10.3, 500));
  resolveSnapshot([point('09:30')]); await flush();
  assert.equal(updates.at(-1).points.at(-1).time, '09:32');
  assert.equal(updates.at(-1).points.at(-1).price, 10.3);
});

test('HTTP 仅在明确选择 HTTP 模式时持续轮询', async t => {
  t.mock.timers.enable({ apis: ['setTimeout', 'setInterval'] });
  let calls = 0, connections = 0; const updates = [];
  const feed = new TencentMinuteFeed('http', 'sz002594', 'http', value => updates.push(value), {
    snapshot: async () => { calls++; return [point('09:30')]; }, connect: async () => { connections++; throw Error('unexpected'); }, pollMs: 200
  });
  t.after(() => feed.stop()); feed.start(); await flush(); t.mock.timers.tick(200); await flush();
  assert.equal(calls, 2); assert.equal(connections, 0); assert.equal(updates.at(-1).status, 'polling');
  assert.ok(updates.every(value => value.mode === 'http')); assert.equal(TENCENT_PUSH_URL.startsWith('wss://'), true);
});

test('HTTP 补齐失败不改变连接模式，补齐会重试；静默断线由心跳检测并重连', async t => {
  t.mock.timers.enable({ apis: ['setTimeout', 'setInterval', 'Date'], now: 1000000 });
  const socket = new Socket(), updates = []; let failing = true;
  const feed = new TencentMinuteFeed('heartbeat', 'sz002594', 'websocket', value => updates.push(value), {
    snapshot: async () => { if (failing) throw Error('HTTP offline'); return [point('09:30')]; },
    connect: async () => ({ socket, dispose() {} }), retryMs: 100, reconcileMs: 120000
  });
  t.after(() => feed.stop()); feed.start(); await flush(); socket.open(); socket.ack(); await flush();
  assert.equal(updates.at(-1).status, 'subscribed'); assert.equal(updates.at(-1).snapshotError, 'HTTP offline');
  failing = false; t.mock.timers.tick(5000); await flush();
  assert.equal(updates.at(-1).points.length, 1); assert.equal(updates.at(-1).snapshotError, undefined);
  for (let i = 0; i < 4; i++) { t.mock.timers.tick(15000); await flush(); }
  assert.equal(updates.at(-1).status, 'reconnecting'); assert.match(updates.at(-1).message, /心跳超时/);
  assert.ok(updates.every(value => value.mode === 'websocket')); assert.ok(socket.closed);
});

test('迟到的前一交易日 HTTP 快照不得覆盖当日推送；空补齐保留有效行情', async t => {
  let snapshot = [point('09:30')]; const socket = new Socket(), updates = [];
  const feed = new TencentMinuteFeed('stale', 'sz002594', 'websocket', value => updates.push(value), {
    snapshot: async () => snapshot, connect: async () => ({ socket, dispose() {} })
  });
  t.after(() => feed.stop()); feed.start(); await flush(); socket.open(); socket.ack(); await flush();
  socket.push(quote('20261214093100', 10.2, 300));
  snapshot = [{ ...point('09:30'), day: '2026-12-13' }]; await feed.refresh();
  assert.equal(updates.at(-1).points.at(-1).day, '2026-12-14');
  assert.equal(updates.at(-1).points.at(-1).price, 10.2);
  snapshot = []; await feed.refresh(); assert.equal(updates.at(-1).points.length, 2);
  assert.match(updates.at(-1).snapshotError, /空数据/); assert.equal(updates.at(-1).status, 'live');
});

test('港股使用实际日期格式和均价字段，部分字段推送仍可持续更新', async t => {
  const socket = new Socket(), updates = [];
  const feed = new TencentMinuteFeed('hk', 'hk00700', 'websocket', value => updates.push(value), {
    snapshot: async () => [point('09:30', 1000, 350)], connect: async () => ({ socket, dispose() {} })
  });
  t.after(() => feed.stop()); feed.start(); await flush(); socket.open(); socket.ack(); await flush();
  assert.ok(JSON.parse(socket.sent[0].topicDataJson).subList[0].tag.includes('73'));
  socket.push({ '3': '351', '4': '350', '6': '1500', '30': '2026/12/14 09:31:01', '37': '526000', '51': '44.2', '73': '350.667' }, 'hk00700');
  assert.equal(updates.at(-1).points.at(-1).avgPrice, 350.667);
  assert.equal(updates.at(-1).points.at(-1).volume, 500);
  socket.push({ '3': '352', '6': '1600', '30': '2026/12/14 09:31:02' }, 'hk00700');
  assert.equal(updates.at(-1).points.at(-1).price, 352);
  assert.equal(updates.at(-1).points.at(-1).volume, 600);
});

test('HTTP 插入缺失分钟后，保留的推送分钟重新差分成交量，避免重复计算', async t => {
  let complete, delayed = false; const socket = new Socket(), updates = [];
  const feed = new TencentMinuteFeed('volume-gap', 'sz002594', 'websocket', value => updates.push(value), {
    snapshot: async () => delayed ? new Promise(resolve => { complete = resolve; }) : [point('09:30')],
    connect: async () => ({ socket, dispose() {} })
  });
  t.after(() => feed.stop()); feed.start(); await flush(); socket.open(); socket.ack(); await flush();
  delayed = true; const pending = feed.refresh();
  socket.push(quote('20261214093200', 10.2, 600));
  socket.push(quote('20261214093300', 10.3, 1000));
  complete([point('09:30'), point('09:31', 200, 10.1)]); await pending;
  assert.deepEqual(updates.at(-1).points.map(p => p.volume), [100, 200, 300, 400]);
  assert.equal(updates.at(-1).points.reduce((sum, p) => sum + p.volume, 0), 1000);
});
