const assert = require('node:assert/strict');
const { test } = require('node:test');
const { buildSync } = require('esbuild');
const Module = require('node:module');
const path = require('node:path');
const entry = 'src/shared/nineTurn.ts';
const built = buildSync({entryPoints:[entry],bundle:true,platform:'node',format:'cjs',write:false});
const mod = new Module(path.resolve(entry + '.test.cjs'), module);
mod._compile(built.outputFiles[0].text, path.resolve(entry));
const { calculateNineTurn } = mod.exports;

test('前四根不计数，连续上涨或下跌在第十三根完成九转', () => {
  for (const direction of ['up', 'down']) {
    const closes = Array.from({length:16}, (_,i) => direction==='up'?10+i:30-i);
    const result = calculateNineTurn(closes);
    assert.deepEqual(result.slice(0,4), [null,null,null,null]);
    assert.deepEqual(result.slice(4,13), Array.from({length:9},(_,i)=>({direction,count:i+1})));
    assert.deepEqual(result.slice(13), [null,null,null], 'do not repeat 9 or invent another setup');
  }
});

test('与四根前收盘相等中断计数，恢复后从一开始', () => {
  const result = calculateNineTurn([10,11,12,13,14,15,12,16]);
  assert.deepEqual(result.slice(4), [{direction:'up',count:1},{direction:'up',count:2},null,{direction:'up',count:1}]);
});

test('方向反转从一重新计数，比较的是四根前而非上一根', () => {
  const result = calculateNineTurn([10,11,12,13,14,13,11,12,15]);
  assert.deepEqual(result.slice(4), [{direction:'up',count:1},{direction:'up',count:2},{direction:'down',count:1},{direction:'down',count:2},{direction:'up',count:1}]);
});

test('无效价格和不足数据不生成信号', () => {
  assert.deepEqual(calculateNineTurn([]), []);
  assert.deepEqual(calculateNineTurn([10,11,12]), [null,null,null]);
  for (const invalid of [NaN, Infinity, -1, 0]) {
    const result = calculateNineTurn([10,11,12,13,14,invalid,16,17,18,19]);
    assert.equal(result[5], null);
    assert.deepEqual(result[6], {direction:'up',count:1});
    assert.equal(result[9], null, 'invalid reference close also breaks the setup');
  }
});

test('历史信号只使用当前及此前数据，不读取未来，未收盘价格变化重新计算当前根', () => {
  const closes = Array.from({length:15},(_,i)=>10+i);
  const full = calculateNineTurn(closes);
  for(let end=1;end<=closes.length;end++) assert.deepEqual(calculateNineTurn(closes.slice(0,end)),full.slice(0,end));
  const forming = closes.slice(0,13);
  assert.deepEqual(calculateNineTurn(forming).at(-1), {direction:'up',count:9});
  forming[12] = forming[8];
  assert.equal(calculateNineTurn(forming).at(-1), null);
});

test('分时按交易日重置，午休不打断有效分钟序列', () => {
  const prices = Array.from({length:26},(_,i)=>100+i);
  const days = prices.map((_,i)=>i<13?'2026-12-14':'2026-12-15');
  const result = calculateNineTurn(prices, days);
  assert.deepEqual(result[12], {direction:'up',count:9});
  assert.deepEqual(result.slice(13,17), [null,null,null,null]);
  assert.deepEqual(result[17], {direction:'up',count:1});
  assert.deepEqual(result[25], {direction:'up',count:9});
  // Only supplied prices count; no prices are fabricated for the lunch break.
  assert.deepEqual(calculateNineTurn(prices.slice(0,13), days.slice(0,13)),result.slice(0,13));
});
