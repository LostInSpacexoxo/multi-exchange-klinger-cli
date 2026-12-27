# multi-exchange-klinger-cli

Compare the Klinger volume oscillator (KVO), its signal line and the latest crossover on ten markets at one UTC close. Version 0.1.0 provides a CLI and a typed ESM library. Both use keyless public market data. There is no order path.

## Install and run

Use Node.js 22.18 or newer and npm. From the project root, install the locked dependencies and build the CLI.

```sh
npm ci
npm run build
node dist/cli.js --version
```

The version command prints `0.1.0`. These scans contact public exchange endpoints.

```sh
node dist/cli.js
node dist/cli.js --base ETH --interval 15m --venues coinbase,kraken --json
```

To install the built package in a separate project without publishing it, run these commands from the source checkout.

```sh
npm pack
mkdir -p .scratch/example
cd .scratch/example
npm init -y
npm install ../../multi-exchange-klinger-cli-0.1.0.tgz
npx --no-install multi-exchange-klinger-cli --base BTC --interval 1h
```

| Option | Meaning |
| --- | --- |
| `--base` | Base asset symbol, default `BTC`. Each venue must list the corresponding market. |
| `--interval` | `5m`, `15m` or `1h` (default). |
| `--venues` | Comma-separated venue IDs from the table below. Defaults to all ten. |
| `--json` | Print full-precision values with the shared `close`, `lagBuckets` and per-market `rows`. |
| `--help`, `--version` | Print usage or version and exit. |

A complete scan exits 0. If a venue fails, its row contains an error, the remaining rows are still printed and the process exits 1. Invalid arguments exit 2.

## Reproduce an offline comparison

From the checkout after building, preload the test data to run the CLI with HTTP intercepted beneath the real SDKs.

```sh
node --import ./test/demo.js dist/cli.js --venues coinbase,binance
```

Actual output from that command, using synthetic candles and a fixed clock. Both markets receive the same prices and base volumes in opposite orders.

```text
BTC 1h | close 2026-01-15T12:00:00.000Z
Venue         Market        Bars             KVO          Signal  Crossover
coinbase      BTC-USD        100        622.1095         97.4431  bullish
binance       BTCUSDT        100        622.1095         97.4431  bullish
```

## ESM library

In the project where the tarball is installed, save this as `scan.mjs` and run `node scan.mjs` to query public candles.

```js
import { scan } from 'multi-exchange-klinger-cli';

const report = await scan({ base: 'BTC', interval: '1h', venues: ['coinbase', 'kraken'] });
for (const row of report.rows) {
  if ('error' in row) console.error(row.venue, row.error);
  else console.log(report.close, row.market, row.oscillator, row.signal, row.crossover);
}
```

For offline calculations, `klinger(candles)` returns `{ oscillator, signal, crossover }`. Pass at least 69 closed, evenly spaced candles in ascending order. Each candle has numeric `start` (Unix milliseconds), `open`, `high`, `low`, `close` and `volume` (base units). Invalid input throws. The package also exports `venues`, `MIN_CANDLES` and TypeScript declarations.

## Reading the comparison

- The scanner snapshots the clock once, indexes bars by their UTC start and walks backward from the last completed interval. It uses the previous close only when that adds more successful rows. A one-bucket delay appears in the header and in JSON. The reported close is the exclusive end of the candle.
- [Coinbase public candles](https://docs.cdp.coinbase.com/api-reference/advanced-trade-api/rest-api/public/get-public-product-candles) use aligned start and end times in seconds. Response order does not matter. Duplicate timestamps count once. Unfinished Gate.io and OKX bars are excluded using their close flags.
- Each row uses up to 200 consecutive candles. A gap, invalid price or missing volume ends the usable history. Zero volume is valid. Fewer than 69 usable bars produces an error. Check the bar count when comparing EMA warm-up across venues.
- Volume is measured in base units. USD, USDT and perpetual markets can have different volumes and prices. The absolute KVO magnitude depends on trading volume.

The [Klinger worksheet](https://nexusfi.com/attachments/255238d1536854261#page=3) gives the volume force convention used here. Trend is +1 when high + low + close rises, otherwise −1. DM is high minus low. CM adds DM to the running range during a trend and resets to the previous DM plus current DM on a reversal. The first candle supplies the initial range.

```text
force  = 100 × volume × trend × abs(2 × DM / CM − 1)    (zero when CM is zero)
KVO    = EMA34(force) − EMA55(force)
signal = EMA13(KVO)
```

Each EMA starts with a simple mean over its period. A bullish cross moves from at or below the signal to above it. A bearish cross moves from at or above to below. All other cases report `none`.

## SDKs and markets

This project uses the Siebly SDKs because their typed clients make exchange-specific requests easy to construct and check. For example, the Coinbase client accepts named granularities and the Hyperliquid client resolves asset metadata. The SDKs handle signing for authenticated methods. This scanner uses public REST methods only and leaves broker and referral defaults intact.

| Venue ID | Default market | npm | GitHub |
| --- | --- | --- | --- |
| gateio | BTC_USDT | [gateio-api](https://www.npmjs.com/package/gateio-api) | [source](https://github.com/sieblyio/gateio-api) |
| kucoin | BTC-USDT | [kucoin-api](https://www.npmjs.com/package/kucoin-api) | [source](https://github.com/sieblyio/kucoin-api) |
| coinbase | BTC-USD | [coinbase-api](https://www.npmjs.com/package/coinbase-api) | [source](https://github.com/sieblyio/coinbase-api) |
| hyperliquid | BTC-PERP (perpetual) | [@siebly/hyperliquid-api](https://www.npmjs.com/package/@siebly/hyperliquid-api) | [source](https://github.com/sieblyio/hyperliquid-api) |
| kraken | XBTUSD | [@siebly/kraken-api](https://www.npmjs.com/package/@siebly/kraken-api) | [source](https://github.com/sieblyio/kraken-api) |
| htx | btcusdt | [@siebly/htx-api](https://www.npmjs.com/package/@siebly/htx-api) | [source](https://github.com/sieblyio/htx-api) |
| binance | BTCUSDT | [binance](https://www.npmjs.com/package/binance) | [source](https://github.com/sieblyio/binance) |
| bybit | BTCUSDT | [bybit-api](https://www.npmjs.com/package/bybit-api) | [source](https://github.com/sieblyio/bybit-api) |
| okx | BTC-USDT | [okx-api](https://www.npmjs.com/package/okx-api) | [source](https://github.com/sieblyio/okx-api) |
| bitget | BTCUSDT | [bitget-api](https://www.npmjs.com/package/bitget-api) | [source](https://github.com/sieblyio/bitget-api) |

## Verification

Run the following from the source root. The test suite blocks exchange traffic. Package verification requires `tar` and npm registry access. It checks the archive for unexpected files, common secrets and private paths, then tests a fresh CLI and library install with filesystem access restricted to that install.

```sh
npm run typecheck
npm run build
npm run lint
npm test
npm run verify:package
```

The live smoke test skips by default. The following opt-in command contacts the ten public **production** markets, prints PASS or FAIL per venue and exits nonzero on any failure. No credentials are needed.

```sh
RUN_LIVE_TESTS=1 npm run test:live
```

[MIT license](LICENSE)
