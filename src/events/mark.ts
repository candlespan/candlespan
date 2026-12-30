import { shielded } from '../controls/element.ts';
import { icon } from '../controls/icons.ts';
import type { ChartEvent } from './types.ts';
import type { Scene } from './scene.ts';

/** The tip is where the price is, as on the chart. */
const [BUY, SELL] = ['M8 2.5 13.5 13h-11z', 'M8 13.5 2.5 3h11z'];

/** The sign of an event, or of a whole kind, in front of its name. For the eye only. */
export function drawMark(
  parent: HTMLElement,
  kind: string,
  event: ChartEvent | null,
  { colors, looks }: Pick<Scene, 'colors' | 'looks'>,
): void {
  const own = event && looks.color(event);
  const box = shielded(
    parent,
    'span',
    { display: 'flex', alignItems: 'center', justifyContent: 'center', flex: 'none', width: '20px', height: '20px' },
    { 'aria-hidden': 'true' },
  );
  if (kind === 'trade') {
    const side = event?.kind === 'trade' ? event.side : 'buy';
    const color = own ?? (side === 'buy' ? colors?.up : colors?.down) ?? 'currentColor';
    // Forced colors would paint both the same, and the shape still tells them apart.
    icon(box, side === 'buy' ? BUY : SELL, {
      color: event ? color : 'inherit',
      fill: side === 'buy' ? 'none' : 'currentColor',
    });
    return;
  }
  const color = own ?? 'var(--candlespan-muted-foreground)';
  Object.assign(box.style, {
    border: `1.5px solid ${color}`,
    borderRadius: '10px',
    fontSize: '11px',
    lineHeight: '1',
    fontWeight: '600',
  });
  box.textContent = looks.mark(kind);
}
