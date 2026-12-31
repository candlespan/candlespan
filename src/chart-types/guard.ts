import { legendRows } from '../legend-rows.ts';
import type { Layer, LegendRow, ModuleChart } from '../module-types.ts';
import { because, isObject } from '../tell-page.ts';
import type { ChartTypeDefinition, TypeSettings } from './define.ts';

/**
 * The layer of a type, so that a failure costs only this type and not the module. `failed` is called once, with the first
 * thing that it threw. From then on its functions do nothing. Null if `type.layer` itself threw. Not for a type with
 * `layer: null`.
 * What the type returns is read in here, because it can have getters: later it would be the module that fails.
 */
export function guardType(
  type: ChartTypeDefinition,
  settings: TypeSettings,
  text: ModuleChart['text'],
  failed: (error: Error) => void,
): Layer | null {
  let broken = false;
  const fail = (cause: unknown) => {
    if (broken) {
      return;
    }
    broken = true;
    failed(because(`Chart type "${type.id}" failed`, cause));
  };
  const call = <T>(run: () => T): T | undefined => {
    if (broken) {
      return undefined;
    }
    try {
      return run();
    } catch (cause) {
      fail(cause);
    }
  };
  /** An async function fails after it has returned. Its promise stays in here: the chart would blame the module. */
  const follow = (result: unknown) => void Promise.resolve(result).catch(fail);

  const translated = ({ key, always, label, values, note, actions }: LegendRow): LegendRow => ({
    key: key === undefined ? undefined : String(key),
    always,
    label: text(label),
    values: values.map(({ text, color, late }) => ({ text: String(text), color: String(color), late })),
    note: note && { text: text(note.text), kind: note.kind },
    actions: actions?.map((action) => ({
      icon: String(action.icon) as typeof action.icon,
      label: String(action.label),
      run: (button) => call(() => follow(action.run(button))),
    })),
  });

  const layer = call(() => {
    const made = type.layer!(Object.freeze({ ...settings }));
    if (isObject(made) && typeof made.draw === 'function') {
      return made;
    }
    follow(made);
    throw new TypeError('layer() has to return an object with a function draw');
  });
  if (!layer) {
    return null;
  }
  // Without its `order`: a type stands where the candles stand.
  return {
    get history() {
      return call(() => Number(layer.history ?? 0)) ?? 0;
    },
    needsBefore: (time) => call(() => Boolean(layer.needsBefore?.(time))) ?? false,
    update: (data) => call(() => follow(layer.update?.(data))),
    range: (from, to) =>
      call(() => {
        const range = layer.range?.(from, to);
        return range && { min: range.min, max: range.max };
      }) ?? null,
    draw: (painter, frame) => call(() => follow(layer.draw(painter, frame))),
    legend: legendRows((index) =>
      call(() => {
        const row = layer.legend?.(index);
        return row && translated(row);
      }),
    ),
  };
}
