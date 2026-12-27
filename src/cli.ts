#!/usr/bin/env node
import { parseArgs } from 'node:util';
import { readFileSync } from 'node:fs';
import { scan, venues, type Interval, type Venue, type Report } from './index.js';

const help = `Usage: multi-exchange-klinger-cli [options]

Compare public Klinger (34, 55, 13) readings at one closed UTC candle.

  --base SYMBOL    Base asset, default BTC
  --interval SIZE  5m, 15m or 1h (default)
  --venues LIST    Comma-separated subset, default all
                   ${venues.join(',')}
  --json           Print full precision JSON
  -h, --help       Show help
  -v, --version    Show version`;

function printTable(report: Report) {
  const { base, interval, close, lagBuckets, rows } = report;
  console.log(`${base} ${interval} | close ${close}${lagBuckets ? ' (one bucket behind)' : ''}`);
  const columns = (venue: string, market: string, bars: string, kvo: string, signal: string, cross: string) =>
    [venue.padEnd(12), market.padEnd(12), bars.padStart(4), kvo.padStart(14), signal.padStart(14), cross].join('  ');
  console.log(columns('Venue', 'Market', 'Bars', 'KVO', 'Signal', 'Crossover'));
  for (const row of rows) {
    if ('error' in row) {
      console.log(`${row.venue.padEnd(12)}  ${row.market.padEnd(12)}  ERROR  ${row.error}`);
    } else {
      console.log(columns(row.venue, row.market, String(row.candles), row.oscillator.toFixed(4),
        row.signal.toFixed(4), row.crossover));
    }
  }
}

async function main() {
  const { values } = parseArgs({
    options: {
      base: { type: 'string' },
      interval: { type: 'string' },
      venues: { type: 'string' },
      json: { type: 'boolean' },
      help: { type: 'boolean', short: 'h' },
      version: { type: 'boolean', short: 'v' },
    },
  });
  if (values.help) return console.log(help);
  if (values.version) {
    const manifest = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8'));
    return console.log(manifest.version);
  }
  // scan validates the same options for CLI and library callers.
  const report = await scan({
    base: values.base,
    interval: values.interval as Interval | undefined,
    venues: values.venues?.split(',') as Venue[] | undefined,
  });
  if (values.json) console.log(JSON.stringify(report, null, 2));
  else printTable(report);
  if (report.rows.some(row => 'error' in row)) process.exitCode = 1;
}

main().catch(error => {
  console.error(`Error: ${error.message}\nRun with --help for usage.`);
  process.exitCode = 2;
});
