export interface Candle {
  /** UTC bucket start, in Unix milliseconds. */
  start: number;
  open: number;
  high: number;
  low: number;
  close: number;
  volume: number;
}

export interface Reading {
  oscillator: number;
  signal: number;
  crossover: 'bullish' | 'bearish' | 'none';
}

const FAST = 34, SLOW = 55, SIGNAL = 13;
// One initial range, then enough forces for the slow EMA, signal and next bar.
export const MIN_CANDLES = 1 + SLOW + SIGNAL;

export function candleError({ open, high, low, close, volume }: Candle) {
  if (!Number.isFinite(volume) || volume < 0) return 'missing or invalid volume';
  if (![open, high, low, close].every(Number.isFinite) || low < 0 ||
      low > Math.min(open, close) || high < Math.max(open, close)) return 'invalid OHLC';
}

// The first element is the mean of the first period observations.
function ema(values: number[], period: number): number[] {
  let mean = values.slice(0, period).reduce((a, b) => a + b) / period;
  const result = [mean];
  for (let i = period; i < values.length; i++) {
    mean += (values[i] - mean) * (2 / (period + 1));
    result.push(mean);
  }
  return result;
}

const range = (c: Candle) => c.high - c.low;
const total = (c: Candle) => c.high + c.low + c.close;

/** Latest KVO and signal from contiguous closed candles in ascending order. */
export function klinger(candles: readonly Candle[]): Reading {
  if (candles.length < MIN_CANDLES) throw new RangeError(`Need at least ${MIN_CANDLES} candles`);
  const step = candles[1].start - candles[0].start;
  const forces: number[] = [];
  let trend = 0;
  let cumulative = 0;
  for (const [i, candle] of candles.entries()) {
    if (!Number.isSafeInteger(candle.start) || step <= 0 ||
        candle.start !== candles[0].start + i * step) {
      throw new RangeError('Expected ascending contiguous candles');
    }
    const error = candleError(candle);
    if (error) throw new RangeError(`Candle ${i}: ${error}`);
    if (i === 0) continue;
    const previous = candles[i - 1];
    const direction = total(candle) > total(previous) ? 1 : -1;
    const dm = range(candle);
    cumulative = (direction === trend ? cumulative : range(previous)) + dm;
    trend = direction;
    const factor = cumulative === 0 ? 0 : Math.abs(2 * dm / cumulative - 1);
    forces.push(100 * candle.volume * trend * factor);
  }

  const fast = ema(forces, FAST);
  const oscillator = ema(forces, SLOW).map((slow, i) => fast[i + SLOW - FAST] - slow);
  const signal = ema(oscillator, SIGNAL);
  const current = oscillator.at(-1)!;
  const trigger = signal.at(-1)!;
  const previous = oscillator.at(-2)! - signal.at(-2)!;
  if (![current, trigger, previous].every(Number.isFinite)) throw new RangeError('KVO overflow');
  const crossover = previous <= 0 && current > trigger ? 'bullish'
    : previous >= 0 && current < trigger ? 'bearish' : 'none';
  return { oscillator: current, signal: trigger, crossover };
}
