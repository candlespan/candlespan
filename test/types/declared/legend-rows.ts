import { legendRows } from '../../../src/legend-rows.ts';

export const rows = legendRows((index) => ({ label: String(index), values: [] }));
