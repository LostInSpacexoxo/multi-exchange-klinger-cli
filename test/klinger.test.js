import assert from 'node:assert/strict';
import test from 'node:test';
import { klinger } from '../dist/klinger.js';

function bars(direction = 1) {
  return Array.from({ length: 69 }, (_, i) => {
    const price = 100 + direction * i;
    return { start: i * 60000, open: price, high: price + 1, low: price - 1, close: price, volume: 0 };
  });
}

test('the first possible crossover uses the previous signal, including equality', () => {
  for (const direction of [1, -1]) {
    const candles = bars(direction);
    assert.throws(() => klinger(candles.slice(1)), /69/);
    candles.at(-1).volume = 69;
    // CM = 138, DM = 2. Only the last force is nonzero.
    const expected = direction * 6700 * (2 / 35 - 2 / 56);
    const result = klinger(candles);
    assert.ok(Math.abs(result.oscillator - expected) < 1e-10);
    assert.ok(Math.abs(result.signal - expected / 7) < 1e-10);
    assert.equal(result.crossover, direction === 1 ? 'bullish' : 'bearish');
  }
});

test('SMA seeds decay from the first nonzero force and a sustained spread is no cross', () => {
  const candles = bars();
  candles[2].volume = 3; // VF = 100
  const spread = i => 100 / 34 * (33 / 35) ** (i - 34) - 100 / 55 * (54 / 56) ** (i - 55);
  const seed = Array.from({length: 13}, (_, i) => spread(55 + i)).reduce((a,b) => a+b) / 13;
  const result = klinger(candles);
  assert.ok(Math.abs(result.oscillator - spread(68)) < 1e-10);
  assert.ok(Math.abs(result.signal - (seed * 6 + spread(68)) / 7) < 1e-10);
  assert.equal(result.crossover, 'none');
});

test('a reversal restarts CM at the sum of consecutive ranges', () => {
  const candles = bars();
  Object.assign(candles.at(-1), { open: 100, close: 100, high: 103, low: 97, volume: 2 });
  assert.ok(Math.abs(klinger(candles).oscillator + 100 * (2 / 35 - 2 / 56)) < 1e-10);
});

test('flat prices yield zero and invalid data never becomes zero volume', () => {
  const candles = bars().map(c => ({ ...c, open: 1, high: 1, low: 1, close: 1, volume: 100 }));
  assert.deepEqual(klinger(candles), {oscillator: 0, signal: 0, crossover: 'none'});
  for (const volume of [undefined, null, '', NaN, -1, Infinity]) {
    candles[5].volume = volume;
    assert.throws(() => klinger(candles), /volume/);
  }
  assert.throws(() => klinger(bars().reverse()), /contiguous/);
  assert.throws(() => klinger(bars().with(4, bars()[5])), /contiguous/);
});
