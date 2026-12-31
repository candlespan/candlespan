import type { ModuleChart } from '../module-types.ts';

/** The prices of a bar that a field can offer. */
export type PriceName = 'open' | 'high' | 'low' | 'close' | 'median' | 'typical' | 'mean';

/** A choice that knows its words, so that a wrong one does not compile. */
export interface ChoiceField<Option extends string> {
  readonly type: 'choice';
  readonly label: string;
  /** They are stored, so they never change. */
  readonly options: readonly Option[];
  readonly default: Option;
  /** What a form shows for an option, in English. Without it the option itself. */
  readonly labels?: { readonly [Each in Option]?: string | undefined } | undefined;
}

/** One type for the fields of indicators and of every module. Labels are English, the chart translates them. */
export type Field =
  | {
      readonly type: 'integer' | 'number';
      readonly label: string;
      readonly default: number;
      readonly min?: number | undefined;
      readonly max?: number | undefined;
    }
  | {
      /** A share of something: a form shows 0.2 as 20%, and takes it like that. What is stored, and the limits, stay shares. */
      readonly type: 'percent';
      readonly label: string;
      readonly default: number;
      readonly min?: number | undefined;
      readonly max?: number | undefined;
    }
  | {
      readonly type: 'color';
      readonly label: string;
      /** Written as '#rrggbb'. */
      readonly default: string;
    }
  | { readonly type: 'switch'; readonly label: string; readonly default: boolean }
  | ChoiceField<string>
  | {
      readonly type: 'text';
      readonly label: string;
      readonly default: string;
      /** Characters. Default 200. */
      readonly max?: number | undefined;
    }
  | { readonly type: 'source'; readonly label: string; readonly default: PriceName };

/** With what a form shows for each. Not 'Close' alone, which is the name of a button. */
export const PRICES: Readonly<Record<PriceName, string>> = {
  open: 'Open price',
  high: 'Highest price',
  low: 'Lowest price',
  close: 'Close price',
  median: 'Median price',
  typical: 'Typical price',
  mean: 'Average price',
};

const oneOf = (options: readonly unknown[], value: unknown) =>
  options.includes(value) ? null : `Not one of ${options.join(', ')}`;

/**
 * Why a value does not fit into a field, or null. What a trader can type goes through `text`, the rest is English for
 * the developer.
 */
export function reasonAgainst(field: Field, value: unknown, text: ModuleChart['text']): string | null {
  switch (field.type) {
    case 'color':
      return typeof value === 'string' && /^#[\da-f]{6}$/i.test(value) ? null : text('Not a color like #e0a030');
    case 'switch':
      return typeof value === 'boolean' ? null : 'Not true or false';
    case 'choice':
      return oneOf(field.options, value);
    case 'source':
      return oneOf(Object.keys(PRICES), value);
    case 'text': {
      const { max = 200 } = field;
      if (typeof value !== 'string') {
        return 'Not a text';
      }
      return value.length <= max ? null : `Longer than ${max} characters`;
    }
    case 'integer':
    case 'number':
    case 'percent': {
      const { type, min, max } = field;
      if (typeof value !== 'number' || !Number.isFinite(value)) {
        return text('Not a number');
      }
      if (type === 'integer' && !Number.isInteger(value)) {
        return text('Whole numbers only');
      }
      // Written so that a limit that is NaN fails too.
      if (min !== undefined && !(value >= min)) {
        return text('At least {min}', { min });
      }
      if (max !== undefined && !(value <= max)) {
        return text('At most {max}', { max });
      }
      return null;
    }
    default:
      return `"${(field as { type?: unknown }).type}" is no type of a field`;
  }
}

/** 20 for 0.2, and 7 for 0.07, which times 100 is a little more. */
export const inPercent = (share: number): number => Number((share * 100).toPrecision(12));

/** As `reasonAgainst`, with the limits as the form shows them. */
export function reasonInForm(field: Field, value: unknown, text: ModuleChart['text']): string | null {
  if (field.type !== 'percent') {
    return reasonAgainst(field, value, text);
  }
  return reasonAgainst(field, value, (english, values = {}) =>
    text(
      english,
      Object.fromEntries(Object.entries(values).map(([name, limit]) => [name, `${inPercent(limit as number)}%`])),
    ),
  );
}
