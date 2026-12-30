import { marketInfo } from '../../../src/market-info.ts';

export const market = marketInfo({ source: { info: () => ({ status: null }) } });
