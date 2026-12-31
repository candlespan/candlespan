import { chartColors, type ReadColor } from '../../controls/contrast.ts';
import type { Theme } from '../../types.ts';

/**
 * One color for as long as the theme stays: a color that is hard to see goes toward that of the text until its contrast is 3.
 * The stored one stays.
 */
export function clearColors(read?: ReadColor): (css: string, theme: Theme) => string {
  let last: Theme | undefined;
  let clear: (css: string, least: number) => string;
  const known = new Map<string, string>();
  return (css, theme) => {
    if (theme !== last) {
      ({ clear } = chartColors(theme, read));
      last = theme;
      known.clear();
    }
    let color = known.get(css);
    if (color === undefined) {
      known.set(css, (color = clear(css, 3)));
    }
    return color;
  };
}
