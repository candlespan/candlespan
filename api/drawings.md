# @candlespan/drawings

## @candlespan/drawings

```ts
export type AnyTool = DrawingTool<any, any, any>;
export { ChartModule } from '@candlespan/core'
export interface DrawingChanges<Point = DrawingPoint> {
  readonly points?: readonly Point[] | undefined;
  readonly inputs?: DrawingInputValues | undefined;
  readonly locked?: boolean | undefined;
  readonly hidden?: boolean | undefined;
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
}
export type DrawingRef = string | Pick<StoredDrawing, 'key'>;
export interface DrawingSettings {
  all: readonly StoredDrawing[];
  starts: DrawingStarts;
  magnet: boolean;
  keep: boolean;
  folded: boolean;
}
export type DrawingStart = Pick<StoredDrawing, 'inputs' | 'upTo'>;
export type DrawingStarts = Readonly<Record<string, DrawingStart>>;
export interface DrawingTool<Id extends string = string, D extends DrawingInputs = DrawingInputs, N extends number = number> {
  readonly id: Id;
  readonly name: string;
  readonly group?: string | undefined;
  readonly icon?: string | undefined;
  readonly key?: string | undefined;
  readonly points: N;
  readonly time?: 'slope' | 'ends' | 'none' | undefined;
  readonly endless?: boolean | undefined;
  readonly timeFrom?: Readonly<Record<number, number>> | undefined;
  readonly pointNames?: Several<N, string> | undefined;
  readonly price?: 'none' | undefined;
  readonly opensForm?: boolean | undefined;
  readonly handles?: readonly Handle[] | undefined;
  readonly inputs: D;
  pointsAt?(drawing: ToDraw<D, N>): Several<N, Px>;
  shapes(drawing: ToDraw<D, N>): readonly Shape[];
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
  readonly fill: readonly [Px, Px, Px] | readonly [Px, Px, Px, Px];
  readonly color: string;
  readonly opacity?: number | undefined;
  readonly outline?: boolean | undefined;
}
export type Handle = readonly [time: number, price: number];
export interface LineShape {
  readonly line: readonly [Px, Px];
  readonly extend?: 'left' | 'right' | 'both' | undefined;
  readonly color: string;
  readonly width?: number | undefined;
  readonly dashed?: boolean | undefined;
}
export type NewDrawing<T extends AnyTool = AnyTool> = T extends DrawingTool<infer Id, infer D, infer N> ? {
  readonly tool: Id;
  readonly points: Several<N, NewPoint>;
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
export interface ToDraw<D extends DrawingInputs, N extends number> {
  readonly points: Several<N, Px>;
  readonly prices: Several<N, number>;
  readonly bars: Several<N, number | null>;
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
}, 2>;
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
}, 2>;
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
}, 3>;
export function defineDrawing<const Id extends string, const D extends DrawingInputs, const N extends 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8 | 9 | 10>(tool: DrawingTool<Id, D, N>): DrawingTool<Id, D, N>;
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
}, 4>;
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
}, 6>;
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
}, 2>;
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
}, 3>;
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
}, 7>;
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
}, 1>;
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
}, 1>;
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
}, 3>;
export const measure: DrawingTool<"measure", {
  readonly color: {
    readonly type: 'color';
    readonly label: 'Color';
    readonly default: '#8b5cf6';
  };
}, 2>;
export function numbersIn(text: string): readonly number[] | null;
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
}, 3>;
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
}, 2>;
export const rectangle: DrawingTool<"rectangle", {
  readonly color: {
    readonly type: 'color';
    readonly label: 'Color';
    readonly default: '#8b5cf6';
  };
}, 2>;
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
}, 2>;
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
}, 3>;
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
}, 1>;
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
}, 2>;
export const triangle: DrawingTool<"triangle", {
  readonly color: {
    readonly type: 'color';
    readonly label: 'Color';
    readonly default: '#8b5cf6';
  };
}, 3>;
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
}, 1>;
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
}, 5>;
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
