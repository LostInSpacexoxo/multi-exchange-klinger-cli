// Preload with node --import to run the CLI against repeatable SDK responses.
import { close, mockAll } from './responses.js';

Date.now = () => close + 12000;
mockAll();
