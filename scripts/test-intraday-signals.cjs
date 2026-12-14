const assert = require('node:assert/strict');
const { test } = require('node:test');
const { buildSync } = require('esbuild');
const Module = require('node:module');
const path = require('node:path');
const entry = 'src/shared/intradaySignals.ts';
const built = buildSync({entryPoints:[entry],bundle:true,platform:'node',format:'cjs',write:false});
const mod = new Module(path.resolve(entry + '.test.cjs'), module);
mod._compile(built.outputFiles[0].text, path.resolve(entry));
const { calculateIntradaySignals, normalizeIntradaySignalOptions } = mod.exports;
const rows = (prices, volumes=prices.map(()=>100), day='2026-12-14') => prices.map((price,i)=>({day,time:`09:${String(30+i).padStart(2,'0')}`,price,volume:volumes[i]}));
const options = {window:5};

test('OBV 与 TA-Lib 方向规则一致，平价不增减成交量', () => {
  const result=calculateIntradaySignals(rows([10,11,11,10,12],[100,200,50,40,10]));
  assert.deepEqual(result.map(p=>p.obv),[100,300,300,260,270]);
  assert.ok(result.every(p=>!p.accumulation&&!p.breakout));
});
test('积在完整窗口后由窄幅价格和正向 OBV 确认，同一段只标记一次', () => {
  const result=calculateIntradaySignals(rows(Array.from({length:10},(_,i)=>100+i*.01)),options);
  assert.ok(result.slice(0,5).every(p=>!p.accumulation));
  assert.equal(result[5].accumulation,true);assert.equal(result[5].pressure,1);
  assert.ok(result.slice(6).every(p=>!p.accumulation));
  assert.equal(calculateIntradaySignals(rows([10,11,12,13,14,15]),options).at(-1).accumulation,false,'large price range is not accumulation');
  assert.equal(calculateIntradaySignals(rows([10,10,10,10,10,10]),options).at(-1).accumulation,false,'flat closes provide no positive OBV confirmation');
});
test('突严格突破此前窗口高点并放量；当前价格不纳入比较高点', () => {
  const prices=[10,10.1,10,10.05,10,10.2], volumes=[100,100,100,100,100,200];
  const result=calculateIntradaySignals(rows(prices,volumes),options).at(-1);
  assert.equal(result.channelHigh,10.1);assert.equal(result.volumeRatio,2);assert.equal(result.breakout,true);
  assert.equal(calculateIntradaySignals(rows([...prices.slice(0,5),10.1],volumes),options).at(-1).breakout,false);
  assert.equal(calculateIntradaySignals(rows(prices,[...volumes.slice(0,5),199]),options).at(-1).breakout,false);
  assert.equal(calculateIntradaySignals(rows(prices,volumes.map(()=>0)),options).at(-1).breakout,false);
});
test('跨日、无效价格和负成交量重新预热，不沿用昨天的通道', () => {
  const before=rows([10,10.1,10,10.05,10,10.2],[100,100,100,100,100,200]);
  const result=calculateIntradaySignals([...before,...rows([20,20.1,20.2],undefined,'2026-12-15')],options);
  assert.ok(result.slice(6).every(p=>p.channelHigh===undefined&&!p.breakout));
  for(const invalid of [{price:NaN,volume:100},{price:10,volume:-1}]) {
    const result=calculateIntradaySignals([...before,{...before[0],...invalid},...before.slice(0,3)],options);
    assert.ok(result.slice(6).every(p=>p.channelHigh===undefined&&!p.accumulation&&!p.breakout));
  }
});
test('连续放量突破按配置的有效分钟间隔抑制重复标记', () => {
  const result=calculateIntradaySignals(rows([10,10.1,10,10.05,10,10.2,10.4,10.5],[100,100,100,100,100,200,300,500]),{...options,cooldown:2});
  assert.deepEqual(result.slice(5).map(p=>p.breakout),[true,false,true]);
});
test('历史信号没有未来数据依赖，成交量单位切换不会改变信号', () => {
  const points=rows([10,10.1,10,10.05,10,10.2,10.4,10.5],[100,100,100,100,100,200,300,500]);
  const result=calculateIntradaySignals(points,options);
  for(let end=1;end<=points.length;end++) assert.deepEqual(calculateIntradaySignals(points.slice(0,end),options),result.slice(0,end));
  const scaled=calculateIntradaySignals(points.map(p=>({...p,volume:p.volume*100})),options);
  assert.deepEqual(scaled.map(p=>[p.accumulation,p.breakout]),result.map(p=>[p.accumulation,p.breakout]));
});
test('参数归一化抵御损坏的设置值并限制窗口范围', () => {
  const result=normalizeIntradaySignalOptions({window:NaN,volumeMultiplier:0,accumulationPressure:Infinity,maxRangePercent:100,cooldown:0});
  assert.deepEqual(result,{window:20,volumeMultiplier:1,accumulationPressure:.3,maxRangePercent:5,cooldown:1});
});
