import { binance, candles, close } from './responses.js';

Date.now = () => close + 12000;
binance(candles());
