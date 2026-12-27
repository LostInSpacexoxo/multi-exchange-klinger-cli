import assert from 'node:assert/strict';
import test from 'node:test';
import nock from 'nock';
import { binance, candles, close, coinbase, hour, mockAll } from './responses.js';
import { scan, klinger } from '../dist/index.js';

test.beforeEach(t => t.mock.timers.enable({ apis: ['Date'], now: close + 12000 }));
test.afterEach(() => {
  const pending = nock.pendingMocks();
  nock.cleanAll();
  assert.deepEqual(pending, []);
});

test('ten actual SDKs agree on base volume, OHLC and the latest closed bucket', async () => {
  mockAll();
  const report = await scan();
  assert.equal(report.rows.length, 10);
  assert.equal(report.close, new Date(close).toISOString());
  const expected = klinger(candles().slice(1).reverse().map(c => ({
    start: c.start * 1000, open: +c.open, close: +c.close, high: +c.high, low: +c.low, volume: +c.volume,
  })));
  for (const row of report.rows) {
    assert.equal(row.error, undefined, row.venue);
    assert.equal(row.candles, 100);
    for (const key of Object.keys(expected)) assert.equal(row[key], expected[key], row.venue);
  }
});

test('a late Coinbase bucket moves both venues back one close, ignoring duplicates', async () => {
  const rows = candles();
  coinbase([rows[10], ...rows.slice(2)]);
  binance(rows);
  const report = await scan({venues: ['coinbase', 'binance']});
  assert.equal(report.close, new Date(close - hour).toISOString());
  assert.equal(report.rows[0].candles, 99);
  assert.equal(report.rows[0].oscillator, report.rows[1].oscillator);
});

test('a recent gap or missing volume cannot be filled with older history', async () => {
  const rows = candles();
  delete rows[3].volume;
  coinbase(rows);
  binance(candles().toSpliced(14, 1));
  const { rows: [a, b] } = await scan({venues: ['coinbase', 'binance']});
  assert.match(a.error, /volume/);
  assert.match(b.error, /missing bucket/);
});

test('old gaps truncate history, stale venues cannot pull healthy venues back', async () => {
  coinbase(candles().slice(3));
  binance(candles().toSpliced(80, 1));
  const report = await scan({venues: ['coinbase', 'binance']});
  assert.equal(report.close, new Date(close).toISOString());
  assert.match(report.rows[0].error, /missing bucket/);
  assert.equal(report.rows[1].candles, 79);
});

test('a request failure leaves other venues readable', async () => {
  nock('https://api.coinbase.com').get(/candles/).reply(503, 'unavailable');
  binance(candles());
  const { rows } = await scan({venues: ['coinbase', 'binance']});
  assert.match(rows[0].error, /request/i);
  assert.equal(rows[1].candles, 100);
});

test('latest valid close wins ties, and the window is capped at 200 candles', async () => {
  coinbase(candles(250));
  const { rows, lagBuckets } = await scan({venues: ['coinbase']});
  assert.equal(lagBuckets, 0);
  assert.equal(rows[0].candles, 200);
});

test('five-minute ETH bars exclude unconfirmed candles even after their nominal close', async () => {
  const rows = candles().slice(1).map((r, i) => [
    String(close - (i + 1) * 300000), r.open, r.high, r.low, r.close, r.volume, '22', '22', i ? '1' : '0',
  ]);
  nock('https://www.okx.com').get('/api/v5/market/candles')
    .query(q => q.instId === 'ETH-USDT' && q.bar === '5m')
    .reply(200, { code: '0', msg: '', data: rows });
  const result = await scan({ base: 'eth', venues: ['okx'], interval: '5m' });
  assert.equal(result.close, new Date(close - 300000).toISOString());
  assert.equal(result.lagBuckets, 1);
  assert.equal(result.rows[0].candles, 99);
});
