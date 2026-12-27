import nock from 'nock';

nock.disableNetConnect();
export const hour = 3600000;
export const close = Date.UTC(2026, 0, 15, 12);

// Newest first with an open bucket containing extreme volume.
export function candles(count = 100) {
  return Array.from({ length: count + 1 }, (_, i) => ({
    start: String((close - i * hour) / 1000),
    open: String(1000 - i), high: String(1003 - i),
    low: String(999 - i), close: String(1001 - i),
    volume: String(i === 0 ? 1e9 : i === 1 ? 300 : i % 11),
  }));
}

export function coinbase(rows) {
  return nock('https://api.coinbase.com')
    .get('/api/v3/brokerage/market/products/BTC-USD/candles')
    .query(q => q.granularity === 'ONE_HOUR' && Number(q.end) === close / 1000 &&
      Number(q.start) % 3600 === 0 && Number(q.start) <= (close - 100 * hour) / 1000)
    .reply(200, { candles: rows });
}

export function binance(rows) {
  return nock('https://api.binance.com').get('/api/v3/klines')
    .query(q => q.symbol === 'BTCUSDT' && q.interval === '1h')
    .reply(200, rows.map(({ start, open, high, low, close, volume }) =>
      [start * 1000, open, high, low, close, volume, start * 1000 + hour - 1, '5000', 2, '0', '0', '0']));
}

export function mockAll() {
  const rows = candles();
  const common = rows.map(({ start, open, high, low, close, volume }) =>
    [String(start * 1000), open, high, low, close, volume, '5000']);
  coinbase(rows);
  binance(rows.toReversed());
  nock('https://api.gateio.ws').get('/api/v4/spot/candlesticks')
    .query(q => q.currency_pair === 'BTC_USDT' && q.interval === '1h')
    .reply(200, rows.map((r, i) =>
      [r.start, '5000', r.close, r.high, r.low, r.open, r.volume, String(i > 0)]));
  nock('https://api.kucoin.com').get('/api/v1/market/candles')
    .query(q => q.symbol === 'BTC-USDT' && q.type === '1hour')
    .reply(200, { code: '200000', data: rows.map(r =>
      [r.start, r.open, r.close, r.high, r.low, r.volume, '5000']) });
  const hl = nock('https://api.hyperliquid.xyz');
  hl.post('/info', { type: 'allPerpMetas' }).reply(200, [{ universe: [{ name: 'BTC', szDecimals: 5 }] }]);
  hl.post('/info', { type: 'spotMeta' }).reply(200, { tokens: [], universe: [] });
  hl.post('/info', { type: 'perpDexs' }).reply(200, [null]);
  hl.post('/info', b => b.type === 'candleSnapshot' && b.req.coin === 'BTC' && b.req.interval === '1h')
    .reply(200, rows.map(r => ({
      t: r.start * 1000, T: r.start * 1000 + hour - 1, s: 'BTC', i: '1h',
      o: r.open, h: r.high, l: r.low, c: r.close, v: r.volume, n: 1,
    })));
  nock('https://api.kraken.com').get('/0/public/OHLC')
    .query(q => q.pair === 'XBTUSD' && q.interval === '60')
    .reply(200, { error: [], result: { last: close / 1000, XXBTZUSD: rows.map(r =>
      [Number(r.start), r.open, r.high, r.low, r.close, '1000', r.volume, 1]) } });
  nock('https://api-aws.huobi.pro').get('/market/history/kline')
    .query(q => q.symbol === 'btcusdt' && q.period === '60min')
    .reply(200, { status: 'ok', data: rows.map(r => ({
      id: Number(r.start), open: Number(r.open), high: Number(r.high), low: Number(r.low),
      close: Number(r.close), amount: Number(r.volume), vol: 5000, count: 1,
    })) });
  nock('https://api.bybit.com').get('/v5/market/kline')
    .query(q => q.category === 'spot' && q.symbol === 'BTCUSDT' && q.interval === '60')
    .reply(200, { retCode: 0, retMsg: 'OK', result: { list: common } });
  nock('https://www.okx.com').get('/api/v5/market/candles')
    .query(q => q.instId === 'BTC-USDT' && q.bar === '1H')
    .reply(200, { code: '0', msg: '', data: common.map((r, i) => [...r, '5000', i ? '1' : '0']) });
  nock('https://api.bitget.com').get('/api/v3/market/candles')
    .query(q => q.symbol === 'BTCUSDT' && q.category === 'SPOT' && q.interval === '1H')
    .reply(200, { code: '00000', msg: 'success', data: common });
}
