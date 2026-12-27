import { spawnSync } from 'node:child_process';
import assert from 'node:assert/strict';
import test from 'node:test';

function run(file, args, live = '', preload = './test/demo.js') {
  return spawnSync(process.execPath, ['--import', preload, file, ...args], {
    encoding: 'utf8', env: { ...process.env, RUN_LIVE_TESTS: live },
  });
}

test('text output identifies the interval, close, instrument and cross', () => {
  const cmd = run('dist/cli.js', ['--venues', 'coinbase,hyperliquid']);
  assert.equal(cmd.status, 0, cmd.stderr);
  assert.match(cmd.stdout, /BTC 1h.*2026-01-15T12:00:00.000Z/);
  assert.match(cmd.stdout, /coinbase\s+BTC-USD.*bullish/);
  assert.match(cmd.stdout, /hyperliquid\s+BTC-PERP/);
  assert.doesNotMatch(cmd.stdout, /binance/);
});

test('JSON is machine readable and a partial scan exits 1', () => {
  const cmd = run('dist/cli.js', ['--venues', 'coinbase,binance', '--json']);
  assert.equal(cmd.status, 0, cmd.stderr);
  assert.equal(JSON.parse(cmd.stdout).rows.length, 2);
  const partial = run('dist/cli.js', ['--venues', 'coinbase,binance', '--json'], '', './test/partial.js');
  assert.equal(partial.status, 1);
  const [failed, healthy] = JSON.parse(partial.stdout).rows;
  assert.match(failed.error, /request/);
  assert.equal(healthy.candles, 100);
});

test('argument errors exit 2 before any scan', () => {
  for (const args of [['--interval', '2h'], ['--venues', 'unknown'], ['--base', '../bad'], ['--live']]) {
    const cmd = run('dist/cli.js', args);
    assert.equal(cmd.status, 2);
    assert.match(cmd.stderr, /Error:/);
    assert.equal(cmd.stdout, '');
  }
});

test('live runner needs an exact opt-in and reports every venue under network interception', () => {
  const skipped = run('scripts/live.js', [], 'true');
  assert.equal(skipped.status, 0);
  assert.match(skipped.stdout, /SKIP/);
  const enabled = run('scripts/live.js', [], '1');
  assert.equal(enabled.status, 0, enabled.stdout + enabled.stderr);
  assert.equal(enabled.stdout.match(/^PASS /gm).length, 10);
  assert.match(enabled.stdout, /PASS coinbase /);
});

test('the gated runner reports failed reads and exits nonzero under interception', () => {
  const cmd = run('scripts/live.js', [], '1', './test/partial.js');
  assert.equal(cmd.status, 1);
  assert.match(cmd.stdout, /PASS binance /);
  assert.match(cmd.stdout, /FAIL coinbase /);
  assert.equal(cmd.stdout.match(/^FAIL /gm).length, 9);
});
