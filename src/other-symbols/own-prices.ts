import type { Frame, Hit, Hold, Painter, PointerAt } from '../module-types.ts';

/** The frame of a pane for a layer whose prices, times the factor, are those of the axis. */
export function frameIn(frame: Frame, factor: number): Frame {
  if (factor === 1) {
    return frame;
  }
  // Not a copy: that would measure the legend, which only a module that asks for it needs.
  const own = {
    ...Object.getOwnPropertyDescriptors(frame),
    y: { value: (value: number) => frame.y(value * factor), enumerable: true },
    value: { value: (y: number) => frame.value(y) / factor, enumerable: true },
  };
  return Object.freeze(Object.defineProperties({}, own)) as Frame;
}

export function painterIn(painter: Painter, factor: number): Painter {
  if (factor === 1) {
    return painter;
  }
  return { ...painter, axisLabel: (value, text, color) => painter.axisLabel(value * factor, text, color) };
}

type Turn = (at: PointerAt) => PointerAt;

/** What a module gave, but these functions of it get a pointer in its own prices. Everything else is read when somebody asks. */
function turned<T extends object>(
  given: T,
  names: readonly PropertyKey[],
  turn: Turn,
  result = <R>(value: R) => value,
): T {
  return new Proxy({} as T, {
    get(_, name) {
      const member: unknown = Reflect.get(given, name);
      if (typeof member !== 'function') {
        return member;
      }
      return (at: PointerAt, ...more: unknown[]) =>
        result(member.call(given, names.includes(name) ? turn(at) : at, ...more));
    },
  });
}

/** `turn` puts a pointer into the prices of the layer. */
export function hitIn(hit: Hit, turn: Turn): Hit {
  const hold = <R>(given: R) =>
    given && typeof given === 'object' ? (turned(given, ['move', 'release'], turn) as R & Hold) : given;
  return turned(hit, ['press', 'drag', 'menu', 'items'], turn, hold);
}
