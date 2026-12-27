import { RestClient as Gate } from 'gateio-api';
import { SpotClient as Kucoin } from 'kucoin-api';
import { CBAdvancedTradeClient as Coinbase } from 'coinbase-api';
import { RestClient as Hyperliquid } from '@siebly/hyperliquid-api';
import { SpotClient as Kraken } from '@siebly/kraken-api';
import { SpotClient as Htx } from '@siebly/htx-api';
import { MainClient as Binance } from 'binance';
import { RestClientV5 as Bybit } from 'bybit-api';
import { RestClient as Okx } from 'okx-api';
import { RestClientV3 as Bitget } from 'bitget-api';
import type { Candle } from './klinger.js';

export const minutes = { '5m': 5, '15m': 15, '1h': 60 } as const;
export type Interval = keyof typeof minutes;
export const HISTORY = 200;
const limit = HISTORY + 3; // allow for an open candle and a delayed close
const network = { timeout: 15000 };

function numeric(value: unknown): number {
  if (typeof value === 'string' && value.trim()) return Number(value);
  return typeof value === 'number' ? value : NaN;
}

function candle(start: number, open: unknown, high: unknown, low: unknown,
                close: unknown, volume: unknown): Candle {
  return { start, open: numeric(open), high: numeric(high), low: numeric(low),
    close: numeric(close), volume: numeric(volume) };
}

function standard(row: readonly unknown[]): Candle {
  return candle(numeric(row[0]), row[1], row[2], row[3], row[4], row[5]);
}

export function markets(base: string, interval: Interval, end: number) {
  const size = minutes[interval];
  const start = end - (limit - 1) * size * 60000;
  const symbol = base + 'USDT';
  const dash = base + '-USDT';
  const bar = interval === '1h' ? '1H' : interval;
  const pair = (base === 'BTC' ? 'XBT' : base) + 'USD';
  const granularity = { '5m': 'FIVE_MINUTE', '15m': 'FIFTEEN_MINUTE', '1h': 'ONE_HOUR' } as const;
  return {
    gateio: {
      market: base + '_USDT',
      async read() {
        const rows = await new Gate({}, network).getSpotCandles({
          currency_pair: this.market, interval, limit,
        });
        return rows.filter(r => String(r[7]) !== 'false')
          .map(r => candle(numeric(r[0]) * 1000, r[5], r[3], r[4], r[2], r[6]));
      },
    },
    kucoin: {
      market: dash,
      async read() {
        const { data } = await new Kucoin({}, network).getKlines({
          symbol: dash, type: interval === '1h' ? '1hour' : interval === '5m' ? '5min' : '15min',
          startAt: start / 1000, endAt: end / 1000,
        });
        return data.map(r => candle(numeric(r[0]) * 1000, r[1], r[3], r[4], r[2], r[5]));
      },
    },
    coinbase: {
      market: base + '-USD',
      async read() {
        const { candles } = await new Coinbase({}, network).getPublicProductCandles({
          product_id: this.market, granularity: granularity[interval], limit,
          start: String(start / 1000), end: String(end / 1000),
        });
        return candles.map(r => candle(numeric(r.start) * 1000, r.open, r.high, r.low, r.close, r.volume));
      },
    },
    hyperliquid: {
      market: base + '-PERP',
      async read() {
        const rows = await new Hyperliquid({}, network).getCandles({
          coin: base, interval, startTime: start, endTime: end,
        });
        return rows.map(r => candle(numeric(r.t), r.o, r.h, r.l, r.c, r.v));
      },
    },
    kraken: {
      market: pair,
      async read() {
        const { result } = await new Kraken({}, network).getCandles({
          pair, interval: size, since: start / 1000,
        });
        // The returned pair key can differ from the requested symbol.
        const rows = Object.values(result).find(value => typeof value !== 'number');
        if (!Array.isArray(rows)) throw new Error('Missing OHLC');
        return rows.map(r => candle(numeric(r[0]) * 1000, r[1], r[2], r[3], r[4], r[6]));
      },
    },
    htx: {
      market: symbol.toLowerCase(),
      async read() {
        const { data } = await new Htx({}, network).getKlines({
          symbol: this.market, period: size + 'min', size: limit,
        });
        return data.map(r => candle(numeric(r.id) * 1000, r.open, r.high, r.low, r.close, r.amount));
      },
    },
    binance: {
      market: symbol,
      async read() {
        return (await new Binance({}, network).getKlines({ symbol, interval, limit })).map(standard);
      },
    },
    bybit: {
      market: symbol,
      async read() {
        const { result } = await new Bybit({}, network).getKline({
          symbol, category: 'spot', interval: String(size) as '5' | '15' | '60', limit,
        });
        return result.list.map(standard);
      },
    },
    okx: {
      market: dash,
      async read() {
        const rows = await new Okx({}, network).getCandles({ instId: dash, bar, limit: String(limit) });
        return rows.filter(r => r[8] === '1').map(standard);
      },
    },
    bitget: {
      market: symbol,
      async read() {
        const { data } = await new Bitget({}, network).getCandles({
          category: 'SPOT', symbol, interval: bar, limit: String(limit),
        });
        return data.map(standard);
      },
    },
  };
}

export type Venue = keyof ReturnType<typeof markets>;
export const venues = Object.freeze(Object.keys(markets('BTC', '1h', 0)) as Venue[]);
