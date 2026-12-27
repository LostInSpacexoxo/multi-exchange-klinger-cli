import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';

const scratch = resolve('.scratch');
mkdirSync(scratch, { recursive: true });
const dir = mkdtempSync(join(scratch, 'package-'));
const { name, version } = JSON.parse(readFileSync('package.json', 'utf8'));

const forbidden = [
  /-----BEGIN [A-Z ]*PRIVATE KEY-----/,
  /\b(?:gh[pousr]_|github_pat_|npm_|sk-)[A-Za-z0-9_-]{20,}/,
  /\b(?:AKIA|ASIA)[A-Z0-9]{16}\b/,
  /(?:api[_-]?key|secret|password|passphrase|token)["']?\s*[:=]\s*["']?[^\s"']{6,}/i,
  /https?:\/\/[^/\s]+:[^/\s]+@/,
  /\/(?:home|Users|workspace|root|private|tmp|mnt)\/|[a-z]:[\\/]Users[\\/]/i,
];

try {
  execFileSync('npm', ['pack', '--silent', '--pack-destination', dir], { stdio: 'inherit' });
  const tarball = join(dir, `${name}-${version}.tgz`);
  assert.equal(readdirSync(dir).length, 1);
  const files = execFileSync('tar', ['-tzf', tarball], { encoding: 'utf8' }).trim().split('\n');
  for (const file of files) {
    assert.match(file, /^package\/(?:LICENSE|README\.md|package\.json|dist\/[\w-]+\.(?:js|d\.ts))$/);
    const contents = execFileSync('tar', ['-xOzf', tarball, file], { encoding: 'utf8' });
    for (const pattern of forbidden) {
      assert.ok(!pattern.test(contents), `Potential secret or private path in ${file}`);
    }
  }
  for (const required of ['LICENSE', 'README.md', 'dist/index.d.ts', 'dist/cli.js']) {
    assert.ok(files.includes('package/' + required), `Missing ${required}`);
  }
  console.log(`PASS tarball contents and secret/private path scan (${files.length} files)`);

  writeFileSync(join(dir, 'package.json'), '{"private":true,"type":"module"}');
  execFileSync('npm', ['install', '--ignore-scripts', '--no-audit', '--no-fund', tarball],
    { cwd: dir, stdio: 'inherit' });
  // Prevent a missing dependency from resolving in the parent checkout.
  const node = (...args) => execFileSync(process.execPath,
    ['--permission', '--allow-fs-read=' + dir, ...args], { cwd: dir, encoding: 'utf8' });
  const bin = join(dir, 'node_modules', '.bin', name);
  assert.equal(node(bin, '--version').trim(), version);
  assert.match(node(bin, '--help'), /--venues/);
  const example = `
    import assert from 'node:assert/strict';
    import { scan, venues, klinger } from '${name}';
    assert.equal(typeof scan, 'function');
    assert.equal(venues.length, 10);
    const flat = Array.from({length: 70}, (_, start) =>
      ({ start, open: 1, high: 1, low: 1, close: 1, volume: 0 }));
    assert.deepEqual(klinger(flat), { oscillator: 0, signal: 0, crossover: 'none' });
  `;
  writeFileSync(join(dir, 'consumer.js'), example);
  node('consumer.js');
  console.log('PASS isolated CLI and ESM install');
} finally {
  rmSync(dir, { recursive: true, force: true });
}
