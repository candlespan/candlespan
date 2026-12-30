// Only `@candlespan/react`: with another entry point in the same package the names could come from there.
import { lazy, memo } from 'react';
import { CandlespanChart } from '../../../src/react.ts';

export const LazyChart = lazy(() => Promise.resolve({ default: CandlespanChart }));
export const MemoChart = memo(CandlespanChart);
