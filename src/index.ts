import { candleError, klinger, MIN_CANDLES, type Candle, type Reading } from './klinger.js';
import { HISTORY, markets, minutes, venues, type Interval, type Venue } from './venues.js';

export { klinger, MIN_CANDLES, type Candle, type Reading, venues, type Venue, type Interval };

export interface ScanOptions {
  base?: string;
  interval?: Interval;
  venues?: readonly Venue[];
}

type Market = { venue: Venue; market: string };
export type Row = Market & ((Reading & { candles: number }) | { error: string });
export interface Report {
  base: string;
  interval: Interval;
  /** End of the shared UTC candle (exclusive), in ISO format. */
  close: string;
  lagBuckets: number;
  rows: Row[];
}

type Source = Market & ({ buckets: Map<number, Candle> } | { error: string });

// SDK exceptions can contain HTTP configuration. Only expose recognized codes.
function requestError(error: unknown): string {
  const fallback = 'SDK request or response failed';
  if (!error || typeof error !== 'object' || !('code' in error)) return fallback;
  const { code } = error;
  if (typeof code === 'number' && Number.isInteger(code) && code >= 400 && code < 600) {
    return `SDK request failed (HTTP ${code})`;
  }
  if (code === 'ETIMEDOUT' || code === 'ECONNABORTED') return 'SDK request timed out';
  if (code === 'ENOTFOUND' || code === 'ECONNRESET') return `SDK request failed (${code})`;
  return fallback;
}

async function fetchMarket(venue: Venue, adapter: ReturnType<typeof markets>[Venue]): Promise<Source> {
  const market = adapter.market;
  try {
    const candles = await adapter.read();
    const buckets = new Map<number, Candle>();
    for (const c of candles) {
      const existing = buckets.get(c.start);
      if (!existing || candleError(existing)) buckets.set(c.start, c);
    }
    return { venue, market, buckets };
  } catch (error) {
    return { venue, market, error: requestError(error) };
  }
}

function atClose(source: Source, close: number, step: number): Row {
  if ('error' in source) return source;
  const { venue, market, buckets } = source;
  const history: Candle[] = [];
  // Exact bucket lookups exclude current, future, misaligned and duplicate bars.
  for (let t = close - step; history.length < HISTORY; t -= step) {
    const bar = buckets.get(t);
    const error = bar ? candleError(bar) : 'missing bucket';
    if (!bar || error) {
      if (history.length >= MIN_CANDLES) break;
      return { venue, market, error: `${error} at ${new Date(t).toISOString()} (${history.length}/${MIN_CANDLES} bars)` };
    }
    history.push(bar);
  }
  try {
    return { venue, market, candles: history.length, ...klinger(history.reverse()) };
  } catch {
    return { venue, market, error: 'invalid indicator input' };
  }
}

/** Read the selected public markets using one clock snapshot for the whole scan. */
export async function scan(options: ScanOptions = {}): Promise<Report> {
  const base = (options.base ?? 'BTC').toUpperCase();
  const interval = options.interval ?? '1h';
  const selected = options.venues ?? venues;
  if (!/^[A-Z0-9]{1,16}$/.test(base)) throw new Error('Expected an alphanumeric base asset');
  if (!Object.hasOwn(minutes, interval)) throw new Error('Expected interval 5m, 15m or 1h');
  if (!selected.length || new Set(selected).size !== selected.length ||
      selected.some(v => !venues.includes(v))) throw new Error(`Choose distinct venues from ${venues.join(',')}`);
  const step = minutes[interval] * 60000;
  const end = Math.floor(Date.now() / step) * step;
  const adapters = markets(base, interval, end);
  const sources = await Promise.all(selected.map(v => fetchMarket(v, adapters[v])));
  const compare = (time: number) => sources.map(s => atClose(s, time, step));
  const latest = compare(end);
  const successes = (rows: Row[]) => rows.filter(r => !('error' in r)).length;
  const count = successes(latest);
  const previous = count < sources.length ? compare(end - step) : [];
  const lagBuckets = successes(previous) > count ? 1 : 0;
  return { base, interval, close: new Date(end - lagBuckets * step).toISOString(),
    lagBuckets, rows: lagBuckets ? previous : latest };
}
