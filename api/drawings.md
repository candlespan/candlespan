# @candlespan/drawings

## @candlespan/drawings

```ts
export type AnyTool = DrawingTool<any, any, any, any>;
export { ChartModule } from '@candlespan/core'
export interface DrawingChanges<Point = DrawingPoint> {
  readonly points?: readonly Point[] | undefined;
  readonly inputs?: DrawingInputValues | undefined;
  readonly locked?: boolean | undefined;
  readonly hidden?: boolean | undefined;
  readonly from?: Interval | null | undefined;
  readonly upTo?: Interval | null | undefined;
}
export type DrawingInput = {
  readonly type: 'integer';
  readonly label: string;
  readonly default: number;
  readonly min?: number | undefined;
  readonly max?: number | undefined;
  readonly unit?: string | undefined;
} | {
  readonly type: 'color';
  readonly label: string;
  readonly default: string;
} | {
  readonly type: 'text';
  readonly label: string;
  readonly default: string;
  readonly max?: number | undefined;
} | {
  readonly type: 'numbers';
  readonly label: string;
  readonly default: string;
  readonly max?: number | undefined;
} | {
  readonly type: 'choice';
  readonly label: string;
  readonly options: readonly string[];
  readonly default: string;
  readonly labels?: Readonly<Record<string, string>> | undefined;
  readonly icons?: Readonly<Record<string, string>> | undefined;
};
export type DrawingInputValues = Readonly<Record<string, number | string>>;
export type DrawingInputValuesOf<D extends DrawingInputs> = { readonly [Name in keyof D]: ValueOf<D[Name]>; };
export type DrawingInputs = Readonly<Record<string, DrawingInput>>;
export interface DrawingPoint {
  readonly time: number;
  readonly price: number;
  readonly interval: Interval;
  readonly part?: number | undefined;
}
export type DrawingRef = string | Pick<StoredDrawing, 'key'>;
export interface DrawingSettings {
  all: readonly StoredDrawing[];
  starts: DrawingStarts;
  magnet: boolean;
  keep: boolean;
  folded: boolean;
  favorites: readonly {
    readonly key: string;
  }[];
}
export type DrawingStart = Pick<StoredDrawing, 'inputs' | 'from' | 'upTo'>;
export type DrawingStarts = Readonly<Record<string, DrawingStart>>;
export interface DrawingTool<Id extends string = string, D extends DrawingInputs = DrawingInputs, N extends number = number, M extends number | undefined = undefined> {
  readonly id: Id;
  readonly name: string;
  readonly group?: string | undefined;
  readonly icon?: string | undefined;
  readonly key?: string | undefined;
  readonly points: N;
  readonly maxPoints?: M | undefined;
  readonly freehand?: boolean | undefined;
  readonly time?: 'slope' | 'ends' | 'none' | undefined;
  readonly endless?: boolean | undefined;
  readonly timeFrom?: Readonly<Record<number, number>> | undefined;
  readonly pointNames?: Several<N, string> | undefined;
  readonly price?: 'none' | undefined;
  readonly opensForm?: boolean | undefined;
  readonly handles?: readonly Handle[] | undefined;
  readonly inputs: D;
  pointsAt?(drawing: ToDraw<D, N, M>): ForPoints<N, M, Px>;
  shapes(drawing: ToDraw<D, N, M>): readonly Shape[];
}
export interface DrawingsApi<T extends AnyTool = AnyTool> {
  readonly now: DrawingsNow<T>;
  readonly list: {
    readonly isOpen: boolean;
    open(): void;
    close(): void;
  };
  watch(listener: () => void): () => void;
  use(tool: T['id'] | null): void;
  finish(): void;
  select(drawing: DrawingRef | null): void;
  goTo(drawing: DrawingRef): Promise<boolean>;
  add(drawing: NewDrawing<T>): StoredDrawing;
  change(drawing: DrawingRef, changes: DrawingChanges<NewPoint>): void;
  keepPrices(drawing: DrawingRef): void;
  useAsDefault(drawing: DrawingRef): void;
  copy(drawing: DrawingRef): StoredDrawing;
  toFront(drawing: DrawingRef): void;
  toBack(drawing: DrawingRef): void;
  remove(drawing: DrawingRef): void;
  removeAll(): void;
  lockAll(isOn: boolean): void;
  hideAll(isOn: boolean): void;
  edit(drawing: DrawingRef | null): void;
  undo(): void;
  redo(): void;
  update(options: Partial<DrawingsLiveOptions<T>>): void;
}
export interface DrawingsLiveOptions<T extends AnyTool = AnyTool> {
  available: readonly T[];
  controls?: boolean | undefined;
  place?: ControlPlace | 'left' | undefined;
  magnet?: boolean | undefined;
  keyboard?: boolean | undefined;
}
export interface DrawingsNow<T extends AnyTool = AnyTool> {
  readonly tool: T['id'] | null;
  readonly points: number;
  readonly selected: string | null;
  readonly drawings: readonly ShownDrawing[];
  readonly canUndo: boolean;
  readonly canRedo: boolean;
  readonly allHidden: boolean;
}
export type DrawingsOptions<T extends AnyTool = AnyTool> = DrawingsLiveOptions<T>;
export interface FillShape {
  readonly fill: readonly [Px, Px, Px, ...Px[]];
  readonly color: string;
  readonly opacity?: number | undefined;
  readonly outline?: boolean | undefined;
}
export type ForPoints<N extends number, M extends number | undefined, T> = [M] extends [number] ? readonly [...Several<N, T>, ...T[]] : Several<N, T>;
export type Handle = readonly [time: number, price: number];
export interface LineShape {
  readonly line: readonly [Px, Px];
  readonly extend?: 'left' | 'right' | 'both' | undefined;
  readonly color: string;
  readonly width?: number | undefined;
  readonly dashed?: boolean | undefined;
}
export type NewDrawing<T extends AnyTool = AnyTool> = T extends DrawingTool<infer Id, infer D, infer N, infer M> ? {
  readonly tool: Id;
  readonly points: ForPoints<N, M, NewPoint>;
  readonly inputs?: Partial<DrawingInputValuesOf<D>> | undefined;
} : never;
export type NewPoint = Omit<DrawingPoint, 'interval'> & Partial<Pick<DrawingPoint, 'interval'>>;
export type Px = readonly [x: number, y: number];
export type Several<N extends number, T, L extends readonly T[] = readonly []> = number extends N ? readonly T[] : L['length'] extends N ? L : Several<N, T, readonly [...L, T]>;
export type Shape = LineShape | FillShape | TextShape;
export interface ShownDrawing {
  readonly drawing: StoredDrawing;
  readonly name: string;
  readonly prices: 'same' | 'changed' | 'unknown';
}
export interface StoredDrawing {
  readonly key: string;
  readonly symbolId: string;
  readonly tool: string;
  readonly points: readonly DrawingPoint[];
  readonly inputs: DrawingInputValues;
  readonly locked?: boolean | undefined;
  readonly hidden?: boolean | undefined;
  readonly from?: Interval | undefined;
  readonly upTo?: Interval | undefined;
  readonly lastBar?: LastBar | undefined;
}
export interface TextShape {
  readonly text: string;
  readonly at: Px;
  readonly color: string;
  readonly align?: 'left' | 'center' | 'right' | undefined;
  readonly size?: number | undefined;
}
export interface ToDraw<D extends DrawingInputs, N extends number, M extends number | undefined = undefined> {
  readonly points: ForPoints<N, M, Px>;
  readonly prices: ForPoints<N, M, number>;
  readonly bars: ForPoints<N, M, number | null>;
  barAt(number: number): {
    readonly open: number;
    readonly high: number;
    readonly low: number;
    readonly close: number;
  } | undefined;
  readonly inputs: DrawingInputValuesOf<D>;
  readonly width: number;
  readonly height: number;
  y(price: number): number;
  format(price: number): string;
  text(english: string, values?: Record<string, string | number>): string;
  percent(change: number): string;
  number(value: number, decimals?: number): string;
}
export const arrow: DrawingTool<"arrow", {
  readonly text: {
    readonly type: 'text';
    readonly label: 'Text';
    readonly default: '';
  };
  readonly color: {
    readonly type: 'color';
    readonly label: 'Color';
    readonly default: '#8b5cf6';
  };
  readonly width: {
    readonly type: 'integer';
    readonly label: 'Line width';
    readonly default: 2;
    readonly min: 1;
    readonly max: 10;
    readonly unit: 'px';
  };
  readonly style: {
    readonly type: 'choice';
    readonly label: 'Line style';
    readonly options: readonly ['solid', 'dashed'];
    readonly labels: {
      readonly solid: 'Solid';
      readonly dashed: 'Dashed';
    };
    readonly icons: {
      readonly solid: 'M3 12h18';
      readonly dashed: 'M3 12h4M10 12h4M17 12h4';
    };
    readonly default: 'solid';
  };
}, 2, undefined>;
export const arrowDown: DrawingTool<"arrow-down", {
  readonly text: {
    readonly type: 'text';
    readonly label: 'Text';
    readonly default: '';
  };
  readonly color: {
    readonly type: 'color';
    readonly label: 'Color';
    readonly default: '#8b5cf6';
  };
}, 1, undefined>;
export const arrowUp: DrawingTool<"arrow-up", {
  readonly text: {
    readonly type: 'text';
    readonly label: 'Text';
    readonly default: '';
  };
  readonly color: {
    readonly type: 'color';
    readonly label: 'Color';
    readonly default: '#8b5cf6';
  };
}, 1, undefined>;
export const brush: DrawingTool<"brush", {
  readonly color: {
    readonly type: 'color';
    readonly label: 'Color';
    readonly default: '#8b5cf6';
  };
  readonly width: {
    readonly type: 'integer';
    readonly label: 'Line width';
    readonly default: 2;
    readonly min: 1;
    readonly max: 10;
    readonly unit: 'px';
  };
  readonly style: {
    readonly type: 'choice';
    readonly label: 'Line style';
    readonly options: readonly ['solid', 'dashed'];
    readonly labels: {
      readonly solid: 'Solid';
      readonly dashed: 'Dashed';
    };
    readonly icons: {
      readonly solid: 'M3 12h18';
      readonly dashed: 'M3 12h4M10 12h4M17 12h4';
    };
    readonly default: 'solid';
  };
}, 2, 200>;
export const callout: DrawingTool<"callout", {
  readonly text: {
    readonly type: 'text';
    readonly label: 'Text';
    readonly default: '';
  };
  readonly color: {
    readonly type: 'color';
    readonly label: 'Color';
    readonly default: '#8b5cf6';
  };
  readonly size: {
    readonly type: 'choice';
    readonly label: 'Size';
    readonly options: readonly ['12', '14', '18', '24', '32'];
    readonly default: '14';
  };
}, 2, undefined>;
export const channel: DrawingTool<"channel", {
  readonly color: {
    readonly type: 'color';
    readonly label: 'Color';
    readonly default: '#8b5cf6';
  };
  readonly width: {
    readonly type: 'integer';
    readonly label: 'Line width';
    readonly default: 2;
    readonly min: 1;
    readonly max: 10;
    readonly unit: 'px';
  };
  readonly style: {
    readonly type: 'choice';
    readonly label: 'Line style';
    readonly options: readonly ['solid', 'dashed'];
    readonly labels: {
      readonly solid: 'Solid';
      readonly dashed: 'Dashed';
    };
    readonly icons: {
      readonly solid: 'M3 12h18';
      readonly dashed: 'M3 12h4M10 12h4M17 12h4';
    };
    readonly default: 'solid';
  };
  readonly extend: {
    readonly type: 'choice';
    readonly label: 'Extend';
    readonly options: readonly ['none', 'right', 'both'];
    readonly labels: {
      readonly none: 'Not extended';
      readonly right: 'Right';
      readonly both: 'Both sides';
    };
    readonly icons: {
      readonly none: 'M6.5 12h11M2.5 12a2 2 0 1 0 4 0 2 2 0 1 0-4 0M17.5 12a2 2 0 1 0 4 0 2 2 0 1 0-4 0';
      readonly right: 'M6.5 12H21M17 8l4 4-4 4M2.5 12a2 2 0 1 0 4 0 2 2 0 1 0-4 0';
      readonly both: 'M3 12h18M17 8l4 4-4 4M7 8l-4 4 4 4';
    };
    readonly default: 'none';
  };
}, 3, undefined>;
export const curve: DrawingTool<"curve", {
  readonly color: {
    readonly type: 'color';
    readonly label: 'Color';
    readonly default: '#8b5cf6';
  };
  readonly width: {
    readonly type: 'integer';
    readonly label: 'Line width';
    readonly default: 2;
    readonly min: 1;
    readonly max: 10;
    readonly unit: 'px';
  };
  readonly style: {
    readonly type: 'choice';
    readonly label: 'Line style';
    readonly options: readonly ['solid', 'dashed'];
    readonly labels: {
      readonly solid: 'Solid';
      readonly dashed: 'Dashed';
    };
    readonly icons: {
      readonly solid: 'M3 12h18';
      readonly dashed: 'M3 12h4M10 12h4M17 12h4';
    };
    readonly default: 'solid';
  };
}, 3, undefined>;
export const cyclicLines: DrawingTool<"cyclic-lines", {
  readonly color: {
    readonly type: 'color';
    readonly label: 'Color';
    readonly default: '#8b5cf6';
  };
  readonly width: {
    readonly type: 'integer';
    readonly label: 'Line width';
    readonly default: 2;
    readonly min: 1;
    readonly max: 10;
    readonly unit: 'px';
  };
  readonly style: {
    readonly type: 'choice';
    readonly label: 'Line style';
    readonly options: readonly ['solid', 'dashed'];
    readonly labels: {
      readonly solid: 'Solid';
      readonly dashed: 'Dashed';
    };
    readonly icons: {
      readonly solid: 'M3 12h18';
      readonly dashed: 'M3 12h4M10 12h4M17 12h4';
    };
    readonly default: 'solid';
  };
}, 2, undefined>;
export function defineDrawing<const Id extends string, const D extends DrawingInputs, const N extends 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8 | 9 | 10, const M extends number | undefined = undefined>(tool: DrawingTool<Id, D, N, M>): DrawingTool<Id, D, N, M>;
export function drawings<const T extends AnyTool>(options: DrawingsOptions<T>): ChartModule<'drawings', DrawingsApi<T>, DrawingSettings>;
export const elliottCorrection: DrawingTool<"elliott-correction", {
  color: {
    readonly type: 'color';
    readonly label: 'Color';
    readonly default: '#8b5cf6';
  };
  width: {
    readonly type: 'integer';
    readonly label: 'Line width';
    readonly default: 2;
    readonly min: 1;
    readonly max: 10;
    readonly unit: 'px';
  };
  style: {
    readonly type: 'choice';
    readonly label: 'Line style';
    readonly options: readonly ['solid', 'dashed'];
    readonly labels: {
      readonly solid: 'Solid';
      readonly dashed: 'Dashed';
    };
    readonly icons: {
      readonly solid: 'M3 12h18';
      readonly dashed: 'M3 12h4M10 12h4M17 12h4';
    };
    readonly default: 'solid';
  };
}, 4, undefined>;
export const elliottImpulse: DrawingTool<"elliott-impulse", {
  color: {
    readonly type: 'color';
    readonly label: 'Color';
    readonly default: '#8b5cf6';
  };
  width: {
    readonly type: 'integer';
    readonly label: 'Line width';
    readonly default: 2;
    readonly min: 1;
    readonly max: 10;
    readonly unit: 'px';
  };
  style: {
    readonly type: 'choice';
    readonly label: 'Line style';
    readonly options: readonly ['solid', 'dashed'];
    readonly labels: {
      readonly solid: 'Solid';
      readonly dashed: 'Dashed';
    };
    readonly icons: {
      readonly solid: 'M3 12h18';
      readonly dashed: 'M3 12h4M10 12h4M17 12h4';
    };
    readonly default: 'solid';
  };
}, 6, undefined>;
export const ellipse: DrawingTool<"ellipse", {
  readonly color: {
    readonly type: 'color';
    readonly label: 'Color';
    readonly default: '#8b5cf6';
  };
}, 2, undefined>;
export const fibonacci: DrawingTool<"fibonacci", {
  readonly color: {
    readonly type: 'color';
    readonly label: 'Color';
    readonly default: '#8b5cf6';
  };
  readonly extend: {
    readonly type: 'choice';
    readonly label: 'Extend';
    readonly options: readonly ['none', 'right', 'both'];
    readonly labels: {
      readonly none: 'Not extended';
      readonly right: 'Right';
      readonly both: 'Both sides';
    };
    readonly icons: {
      readonly none: 'M6.5 12h11M2.5 12a2 2 0 1 0 4 0 2 2 0 1 0-4 0M17.5 12a2 2 0 1 0 4 0 2 2 0 1 0-4 0';
      readonly right: 'M6.5 12H21M17 8l4 4-4 4M2.5 12a2 2 0 1 0 4 0 2 2 0 1 0-4 0';
      readonly both: 'M3 12h18M17 8l4 4-4 4M7 8l-4 4 4 4';
    };
    readonly default: 'none';
  };
  readonly levels: {
    readonly type: "numbers";
    readonly label: "Levels";
    readonly default: "0 0.236 0.382 0.5 0.618 0.786 1";
  };
}, 2, undefined>;
export const fibonacciChannel: DrawingTool<"fibonacci-channel", {
  readonly color: {
    readonly type: 'color';
    readonly label: 'Color';
    readonly default: '#8b5cf6';
  };
  readonly extend: {
    readonly type: 'choice';
    readonly label: 'Extend';
    readonly options: readonly ['none', 'right', 'both'];
    readonly labels: {
      readonly none: 'Not extended';
      readonly right: 'Right';
      readonly both: 'Both sides';
    };
    readonly icons: {
      readonly none: 'M6.5 12h11M2.5 12a2 2 0 1 0 4 0 2 2 0 1 0-4 0M17.5 12a2 2 0 1 0 4 0 2 2 0 1 0-4 0';
      readonly right: 'M6.5 12H21M17 8l4 4-4 4M2.5 12a2 2 0 1 0 4 0 2 2 0 1 0-4 0';
      readonly both: 'M3 12h18M17 8l4 4-4 4M7 8l-4 4 4 4';
    };
    readonly default: 'none';
  };
  readonly levels: {
    readonly type: "numbers";
    readonly label: "Levels";
    readonly default: "0 0.236 0.382 0.5 0.618 0.786 1 1.618";
  };
}, 3, undefined>;
export const fibonacciExtension: DrawingTool<"fibonacci-extension", {
  readonly color: {
    readonly type: 'color';
    readonly label: 'Color';
    readonly default: '#8b5cf6';
  };
  readonly extend: {
    readonly type: 'choice';
    readonly label: 'Extend';
    readonly options: readonly ['none', 'right', 'both'];
    readonly labels: {
      readonly none: 'Not extended';
      readonly right: 'Right';
      readonly both: 'Both sides';
    };
    readonly icons: {
      readonly none: 'M6.5 12h11M2.5 12a2 2 0 1 0 4 0 2 2 0 1 0-4 0M17.5 12a2 2 0 1 0 4 0 2 2 0 1 0-4 0';
      readonly right: 'M6.5 12H21M17 8l4 4-4 4M2.5 12a2 2 0 1 0 4 0 2 2 0 1 0-4 0';
      readonly both: 'M3 12h18M17 8l4 4-4 4M7 8l-4 4 4 4';
    };
    readonly default: "right";
  };
  readonly levels: {
    readonly type: "numbers";
    readonly label: "Levels";
    readonly default: "0 0.618 1 1.272 1.618 2.618";
  };
}, 3, undefined>;
export const fibonacciFan: DrawingTool<"fibonacci-fan", {
  readonly color: {
    readonly type: 'color';
    readonly label: 'Color';
    readonly default: '#8b5cf6';
  };
  readonly levels: {
    readonly type: "numbers";
    readonly label: "Levels";
    readonly default: "0.236 0.382 0.5 0.618 0.786";
  };
}, 2, undefined>;
export const fibonacciTimeZones: DrawingTool<"fibonacci-time-zones", {
  readonly color: {
    readonly type: 'color';
    readonly label: 'Color';
    readonly default: '#8b5cf6';
  };
  readonly levels: {
    readonly type: "numbers";
    readonly label: "Levels";
    readonly default: "0 1 2 3 5 8 13 21 34 55 89 144";
  };
}, 2, undefined>;
export const headAndShoulders: DrawingTool<"head-and-shoulders", {
  color: {
    readonly type: 'color';
    readonly label: 'Color';
    readonly default: '#8b5cf6';
  };
  width: {
    readonly type: 'integer';
    readonly label: 'Line width';
    readonly default: 2;
    readonly min: 1;
    readonly max: 10;
    readonly unit: 'px';
  };
  style: {
    readonly type: 'choice';
    readonly label: 'Line style';
    readonly options: readonly ['solid', 'dashed'];
    readonly labels: {
      readonly solid: 'Solid';
      readonly dashed: 'Dashed';
    };
    readonly icons: {
      readonly solid: 'M3 12h18';
      readonly dashed: 'M3 12h4M10 12h4M17 12h4';
    };
    readonly default: 'solid';
  };
}, 7, undefined>;
export const horizontalLine: DrawingTool<"horizontal-line", {
  readonly text: {
    readonly type: 'text';
    readonly label: 'Text';
    readonly default: '';
  };
  readonly color: {
    readonly type: 'color';
    readonly label: 'Color';
    readonly default: '#8b5cf6';
  };
  readonly width: {
    readonly type: 'integer';
    readonly label: 'Line width';
    readonly default: 2;
    readonly min: 1;
    readonly max: 10;
    readonly unit: 'px';
  };
  readonly style: {
    readonly type: 'choice';
    readonly label: 'Line style';
    readonly options: readonly ['solid', 'dashed'];
    readonly labels: {
      readonly solid: 'Solid';
      readonly dashed: 'Dashed';
    };
    readonly icons: {
      readonly solid: 'M3 12h18';
      readonly dashed: 'M3 12h4M10 12h4M17 12h4';
    };
    readonly default: 'solid';
  };
}, 1, undefined>;
export const horizontalRay: DrawingTool<"horizontal-ray", {
  readonly text: {
    readonly type: 'text';
    readonly label: 'Text';
    readonly default: '';
  };
  readonly color: {
    readonly type: 'color';
    readonly label: 'Color';
    readonly default: '#8b5cf6';
  };
  readonly width: {
    readonly type: 'integer';
    readonly label: 'Line width';
    readonly default: 2;
    readonly min: 1;
    readonly max: 10;
    readonly unit: 'px';
  };
  readonly style: {
    readonly type: 'choice';
    readonly label: 'Line style';
    readonly options: readonly ['solid', 'dashed'];
    readonly labels: {
      readonly solid: 'Solid';
      readonly dashed: 'Dashed';
    };
    readonly icons: {
      readonly solid: 'M3 12h18';
      readonly dashed: 'M3 12h4M10 12h4M17 12h4';
    };
    readonly default: 'solid';
  };
}, 1, undefined>;
export const longPosition: DrawingTool<"long-position", {
  readonly target: {
    readonly type: 'color';
    readonly label: 'Target';
    readonly default: '#14915f';
  };
  readonly stop: {
    readonly type: 'color';
    readonly label: 'Stop';
    readonly default: '#dd4254';
  };
}, 3, undefined>;
export const measure: DrawingTool<"measure", {
  readonly color: {
    readonly type: 'color';
    readonly label: 'Color';
    readonly default: '#8b5cf6';
  };
}, 2, undefined>;
export function numbersIn(text: string): readonly number[] | null;
export const path: DrawingTool<"path", {
  readonly color: {
    readonly type: 'color';
    readonly label: 'Color';
    readonly default: '#8b5cf6';
  };
  readonly width: {
    readonly type: 'integer';
    readonly label: 'Line width';
    readonly default: 2;
    readonly min: 1;
    readonly max: 10;
    readonly unit: 'px';
  };
  readonly style: {
    readonly type: 'choice';
    readonly label: 'Line style';
    readonly options: readonly ['solid', 'dashed'];
    readonly labels: {
      readonly solid: 'Solid';
      readonly dashed: 'Dashed';
    };
    readonly icons: {
      readonly solid: 'M3 12h18';
      readonly dashed: 'M3 12h4M10 12h4M17 12h4';
    };
    readonly default: 'solid';
  };
}, 2, 100>;
export const pitchfork: DrawingTool<"pitchfork", {
  readonly color: {
    readonly type: 'color';
    readonly label: 'Color';
    readonly default: '#8b5cf6';
  };
  readonly width: {
    readonly type: 'integer';
    readonly label: 'Line width';
    readonly default: 2;
    readonly min: 1;
    readonly max: 10;
    readonly unit: 'px';
  };
  readonly style: {
    readonly type: 'choice';
    readonly label: 'Line style';
    readonly options: readonly ['solid', 'dashed'];
    readonly labels: {
      readonly solid: 'Solid';
      readonly dashed: 'Dashed';
    };
    readonly icons: {
      readonly solid: 'M3 12h18';
      readonly dashed: 'M3 12h4M10 12h4M17 12h4';
    };
    readonly default: 'solid';
  };
}, 3, undefined>;
export const priceLabel: DrawingTool<"price-label", {
  readonly text: {
    readonly type: 'text';
    readonly label: 'Text';
    readonly default: '';
  };
  readonly color: {
    readonly type: 'color';
    readonly label: 'Color';
    readonly default: '#8b5cf6';
  };
  readonly size: {
    readonly type: 'choice';
    readonly label: 'Size';
    readonly options: readonly ['12', '14', '18', '24', '32'];
    readonly default: '14';
  };
}, 1, undefined>;
export const ray: DrawingTool<"ray", {
  readonly text: {
    readonly type: 'text';
    readonly label: 'Text';
    readonly default: '';
  };
  readonly color: {
    readonly type: 'color';
    readonly label: 'Color';
    readonly default: '#8b5cf6';
  };
  readonly width: {
    readonly type: 'integer';
    readonly label: 'Line width';
    readonly default: 2;
    readonly min: 1;
    readonly max: 10;
    readonly unit: 'px';
  };
  readonly style: {
    readonly type: 'choice';
    readonly label: 'Line style';
    readonly options: readonly ['solid', 'dashed'];
    readonly labels: {
      readonly solid: 'Solid';
      readonly dashed: 'Dashed';
    };
    readonly icons: {
      readonly solid: 'M3 12h18';
      readonly dashed: 'M3 12h4M10 12h4M17 12h4';
    };
    readonly default: 'solid';
  };
  readonly extend: {
    readonly type: 'choice';
    readonly label: 'Extend';
    readonly options: readonly ['none', 'right', 'both'];
    readonly labels: {
      readonly none: 'Not extended';
      readonly right: 'Right';
      readonly both: 'Both sides';
    };
    readonly icons: {
      readonly none: 'M6.5 12h11M2.5 12a2 2 0 1 0 4 0 2 2 0 1 0-4 0M17.5 12a2 2 0 1 0 4 0 2 2 0 1 0-4 0';
      readonly right: 'M6.5 12H21M17 8l4 4-4 4M2.5 12a2 2 0 1 0 4 0 2 2 0 1 0-4 0';
      readonly both: 'M3 12h18M17 8l4 4-4 4M7 8l-4 4 4 4';
    };
    readonly default: "right";
  };
}, 2, undefined>;
export const rectangle: DrawingTool<"rectangle", {
  readonly text: {
    readonly type: 'text';
    readonly label: 'Text';
    readonly default: '';
  };
  readonly color: {
    readonly type: 'color';
    readonly label: 'Color';
    readonly default: '#8b5cf6';
  };
  readonly extend: {
    readonly type: 'choice';
    readonly label: 'Extend';
    readonly options: readonly ['none', 'right', 'both'];
    readonly labels: {
      readonly none: 'Not extended';
      readonly right: 'Right';
      readonly both: 'Both sides';
    };
    readonly icons: {
      readonly none: 'M6.5 12h11M2.5 12a2 2 0 1 0 4 0 2 2 0 1 0-4 0M17.5 12a2 2 0 1 0 4 0 2 2 0 1 0-4 0';
      readonly right: 'M6.5 12H21M17 8l4 4-4 4M2.5 12a2 2 0 1 0 4 0 2 2 0 1 0-4 0';
      readonly both: 'M3 12h18M17 8l4 4-4 4M7 8l-4 4 4 4';
    };
    readonly default: 'none';
  };
  readonly middle: {
    readonly type: "choice";
    readonly label: "Middle line";
    readonly options: readonly ["none", "solid", "dashed"];
    readonly labels: {
      readonly none: "None";
      readonly solid: "Solid";
      readonly dashed: "Dashed";
    };
    readonly icons: {
      readonly none: "M4 6h16v12H4z";
      readonly solid: "M4 6h16v12H4zM4 12h16";
      readonly dashed: "M4 6h16v12H4zM4 12h3M10.5 12h3M17 12h3";
    };
    readonly default: "none";
  };
}, 2, undefined>;
export const regressionChannel: DrawingTool<"regression-channel", {
  readonly color: {
    readonly type: 'color';
    readonly label: 'Color';
    readonly default: '#8b5cf6';
  };
  readonly width: {
    readonly type: 'integer';
    readonly label: 'Line width';
    readonly default: 2;
    readonly min: 1;
    readonly max: 10;
    readonly unit: 'px';
  };
  readonly style: {
    readonly type: 'choice';
    readonly label: 'Line style';
    readonly options: readonly ['solid', 'dashed'];
    readonly labels: {
      readonly solid: 'Solid';
      readonly dashed: 'Dashed';
    };
    readonly icons: {
      readonly solid: 'M3 12h18';
      readonly dashed: 'M3 12h4M10 12h4M17 12h4';
    };
    readonly default: 'solid';
  };
  readonly extend: {
    readonly type: 'choice';
    readonly label: 'Extend';
    readonly labels: {
      readonly none: 'Not extended';
      readonly right: 'Right';
      readonly both: 'Both sides';
    };
    readonly icons: {
      readonly none: 'M6.5 12h11M2.5 12a2 2 0 1 0 4 0 2 2 0 1 0-4 0M17.5 12a2 2 0 1 0 4 0 2 2 0 1 0-4 0';
      readonly right: 'M6.5 12H21M17 8l4 4-4 4M2.5 12a2 2 0 1 0 4 0 2 2 0 1 0-4 0';
      readonly both: 'M3 12h18M17 8l4 4-4 4M7 8l-4 4 4 4';
    };
    readonly default: 'none';
    readonly options: readonly ['none', 'right'];
  };
  readonly deviations: {
    readonly type: 'numbers';
    readonly label: 'Standard deviations';
    readonly default: '2';
    readonly max: 1;
  };
}, 2, undefined>;
export const shortPosition: DrawingTool<"short-position", {
  readonly target: {
    readonly type: 'color';
    readonly label: 'Target';
    readonly default: '#14915f';
  };
  readonly stop: {
    readonly type: 'color';
    readonly label: 'Stop';
    readonly default: '#dd4254';
  };
}, 3, undefined>;
export const text: DrawingTool<"text", {
  readonly text: {
    readonly type: 'text';
    readonly label: 'Text';
    readonly default: '';
  };
  readonly color: {
    readonly type: 'color';
    readonly label: 'Color';
    readonly default: '#8b5cf6';
  };
  readonly size: {
    readonly type: 'choice';
    readonly label: 'Size';
    readonly options: readonly ['12', '14', '18', '24', '32'];
    readonly default: '14';
  };
}, 1, undefined>;
export const timeRange: DrawingTool<"time-range", {
  readonly text: {
    readonly type: 'text';
    readonly label: 'Text';
    readonly default: '';
  };
  readonly color: {
    readonly type: 'color';
    readonly label: 'Color';
    readonly default: '#8b5cf6';
  };
}, 2, undefined>;
export const trendLine: DrawingTool<"trend-line", {
  text: {
    readonly type: 'text';
    readonly label: 'Text';
    readonly default: '';
  };
  color: {
    readonly type: 'color';
    readonly label: 'Color';
    readonly default: '#8b5cf6';
  };
  width: {
    readonly type: 'integer';
    readonly label: 'Line width';
    readonly default: 2;
    readonly min: 1;
    readonly max: 10;
    readonly unit: 'px';
  };
  style: {
    readonly type: 'choice';
    readonly label: 'Line style';
    readonly options: readonly ['solid', 'dashed'];
    readonly labels: {
      readonly solid: 'Solid';
      readonly dashed: 'Dashed';
    };
    readonly icons: {
      readonly solid: 'M3 12h18';
      readonly dashed: 'M3 12h4M10 12h4M17 12h4';
    };
    readonly default: 'solid';
  };
  extend: {
    readonly type: 'choice';
    readonly label: 'Extend';
    readonly options: readonly ['none', 'right', 'both'];
    readonly labels: {
      readonly none: 'Not extended';
      readonly right: 'Right';
      readonly both: 'Both sides';
    };
    readonly icons: {
      readonly none: 'M6.5 12h11M2.5 12a2 2 0 1 0 4 0 2 2 0 1 0-4 0M17.5 12a2 2 0 1 0 4 0 2 2 0 1 0-4 0';
      readonly right: 'M6.5 12H21M17 8l4 4-4 4M2.5 12a2 2 0 1 0 4 0 2 2 0 1 0-4 0';
      readonly both: 'M3 12h18M17 8l4 4-4 4M7 8l-4 4 4 4';
    };
    readonly default: 'none';
  };
}, 2, undefined>;
export const triangle: DrawingTool<"triangle", {
  readonly color: {
    readonly type: 'color';
    readonly label: 'Color';
    readonly default: '#8b5cf6';
  };
}, 3, undefined>;
export const verticalLine: DrawingTool<"vertical-line", {
  readonly text: {
    readonly type: 'text';
    readonly label: 'Text';
    readonly default: '';
  };
  readonly color: {
    readonly type: 'color';
    readonly label: 'Color';
    readonly default: '#8b5cf6';
  };
  readonly width: {
    readonly type: 'integer';
    readonly label: 'Line width';
    readonly default: 2;
    readonly min: 1;
    readonly max: 10;
    readonly unit: 'px';
  };
  readonly style: {
    readonly type: 'choice';
    readonly label: 'Line style';
    readonly options: readonly ['solid', 'dashed'];
    readonly labels: {
      readonly solid: 'Solid';
      readonly dashed: 'Dashed';
    };
    readonly icons: {
      readonly solid: 'M3 12h18';
      readonly dashed: 'M3 12h4M10 12h4M17 12h4';
    };
    readonly default: 'solid';
  };
}, 1, undefined>;
export const xabcd: DrawingTool<"xabcd", {
  color: {
    readonly type: 'color';
    readonly label: 'Color';
    readonly default: '#8b5cf6';
  };
  width: {
    readonly type: 'integer';
    readonly label: 'Line width';
    readonly default: 2;
    readonly min: 1;
    readonly max: 10;
    readonly unit: 'px';
  };
  style: {
    readonly type: 'choice';
    readonly label: 'Line style';
    readonly options: readonly ['solid', 'dashed'];
    readonly labels: {
      readonly solid: 'Solid';
      readonly dashed: 'Dashed';
    };
    readonly icons: {
      readonly solid: 'M3 12h18';
      readonly dashed: 'M3 12h4M10 12h4M17 12h4';
    };
    readonly default: 'solid';
  };
}, 5, undefined>;
// Not exported by @candlespan/drawings, but part of the types above:
interface LastBar {
  readonly time: number;
  readonly interval: Interval;
  readonly open: number;
}
type ControlPlace = 'top' | 'end' | HTMLElement;
type ValueOf<I extends DrawingInput> = I extends {
  type: 'integer';
} ? number : I extends {
  type: 'choice';
  options: readonly (infer Option)[];
} ? Option : string;
```
