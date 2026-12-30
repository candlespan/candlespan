import { useMemo } from 'react';
import { CandlespanChart, type CandlespanChartProps } from '../../../src/react.ts';
import { dark, light, theme } from '../../../src/theme.ts';
import { volume } from '../../../src/volume.ts';

export const useModules = (isDark: boolean) => useMemo(() => [theme(isDark ? dark : light), volume()], [isDark]);

// What an app does not know yet may be undefined.
export const Panel = (props: CandlespanChartProps) => (
  <CandlespanChart {...props} className={undefined} style={undefined} ref={undefined} />
);
