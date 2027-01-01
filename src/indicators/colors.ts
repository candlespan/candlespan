// A color per bar. Beside the values of a plot lies a second list of numbers, so that whatever moves or cuts the one does the same
// with the other: the place of the color among the color inputs, NaN for the color of the plot.
import type { IndicatorDefinition, InputValues, Values } from './define.ts';
import type { PlotValues } from './later.ts';

/** The name of that list. No plot that somebody writes has a line break in its name. */
export const colorsOf = (plot: string) => `${plot}\ncolors`;

const namesOf = ({ inputs }: Pick<IndicatorDefinition, 'inputs'>) =>
  Object.keys(inputs).filter((name) => inputs[name]!.type === 'color');

/** Both forms that a plot can have. Reads each member once: it is foreign and can have getters. */
export function partsOf(list: unknown): { readonly values: unknown; readonly colors: unknown } {
  if (typeof list !== 'object' || list === null || !('colors' in list) || Array.isArray(list)) {
    return { values: list, colors: undefined };
  }
  const { values, colors } = list as Extract<PlotValues, { colors: unknown }>;
  return { values, colors };
}

/** `refuse` throws, and gets what is wrong. `bar` is the bar of the first one. */
export function placesOf(
  colors: unknown,
  indicator: Pick<IndicatorDefinition, 'inputs'>,
  count: number,
  bar: number,
  refuse: (what: string) => never,
): Float64Array {
  if (!Array.isArray(colors)) {
    return refuse('has colors that are no list');
  }
  if (colors.length !== count) {
    refuse(`has ${colors.length} colors for ${count} values`);
  }
  const names = namesOf(indicator);
  const places = new Float64Array(count).fill(NaN);
  for (let i = 0; i < count; i++) {
    const name: unknown = colors[i];
    if (name === null || name === undefined) {
      continue;
    }
    const place = names.indexOf(name as string);
    if (place < 0) {
      refuse(`has the color ${JSON.stringify(name)} for bar ${bar + i}, and no color input has this name`);
    }
    places[i] = place;
  }
  return places;
}

/** The color of a plot at each bar that has one of its own, else undefined. */
export function colorReader(
  indicator: Pick<IndicatorDefinition, 'inputs'>,
  plot: string,
  values: Values,
  inputs: InputValues,
): (at: number) => string | undefined {
  const places = values[colorsOf(plot)];
  if (!places) {
    return () => undefined;
  }
  const colors = namesOf(indicator).map((name) => inputs[name] as string);
  return (at) => colors[places[at] ?? NaN];
}
