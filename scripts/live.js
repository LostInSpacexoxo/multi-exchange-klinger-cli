import { scan } from '../dist/index.js';

if (process.env.RUN_LIVE_TESTS !== '1') {
  console.log('SKIP public production reads (set RUN_LIVE_TESTS=1 to enable)');
} else {
  const report = await scan();
  for (const row of report.rows) {
    if ('error' in row) {
      console.log(`FAIL ${row.venue} ${row.market} ${row.error}`);
      process.exitCode = 1;
    } else {
      console.log(`PASS ${row.venue} ${row.market} ${report.close} KVO=${row.oscillator} signal=${row.signal} ${row.crossover}`);
    }
  }
}
