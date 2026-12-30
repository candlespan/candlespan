import type { Hold, PointerAt } from '../../src/module-types.ts';
import type { PointInput } from '../../src/point-input.ts';

export interface TakenInputOptions {
  drag?: 'hold' | 'null' | 'none'; // what it returns, or that there is none. Default: 'hold'
  cursor?: string;
  onPress?(): void; // after it was written down
  onRelease?(): void; // of its hold
}

/**
 * An input that writes down what it hears: 'press 50 122', 'move 50 122', 'out', 'drag 50 122', 'cancel symbol', and of
 * its hold 'to 50 132', 'release', 'hold cancel escape'. `points` are those of `press` and `release`.
 */
export function takenInput({ drag = 'hold', cursor, onPress, onRelease }: TakenInputOptions = {}) {
  const heard: string[] = [];
  const points: PointerAt[] = [];
  const place = ({ x, y }: PointerAt) => `${Math.round(x)} ${Math.round(y)}`;
  const hold: Hold = {
    move: (at) => void heard.push(`to ${place(at)}`),
    release(at) {
      heard.push(`release${at.edge ? ' edge' : ''}`);
      points.push(at);
      onRelease?.();
    },
    cancel: (reason) => void heard.push(`hold cancel ${reason}`),
  };
  const input: PointInput = {
    cursor,
    move: (at) => void heard.push(at ? `move ${place(at)}` : 'out'),
    press(at) {
      heard.push(`press ${place(at)}`);
      points.push(at);
      onPress?.();
    },
    ...(drag !== 'none' && {
      drag(at: PointerAt) {
        heard.push(`drag ${place(at)}`);
        return drag === 'hold' ? hold : null;
      },
    }),
    cancel: (reason) => void heard.push(`cancel ${reason}`),
  };
  return { ...input, heard, points };
}
