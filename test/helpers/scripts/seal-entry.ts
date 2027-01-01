import { realmOf, seal, STEPS } from '../../../src/run/seal.ts';
import type { RealmOptions } from './realm.ts';

type Rule = (bar: { readonly close: number }) => Record<string, unknown> | null | undefined;
interface Exports {
  default?: { plots: object; start(): Rule };
}
type Program = (exports: Exports, require: () => object) => void;

// Our part for the tests of the sealing. It seals, but for the steps in `without`, and walks over the closes in the plainest way.
const global = globalThis as { without?: RealmOptions['without']; candlespan?: unknown };
const { without } = global;
delete global.without;

global.candlespan = (program: Program) => {
  delete global.candlespan;
  if (!without) {
    seal(global);
  } else if (without !== 'all') {
    const realm = realmOf(global);
    for (const [name, step] of STEPS) {
      if (!without.includes(name)) {
        step(realm);
      }
    }
  }
  return (closes: readonly number[]) => {
    const exports: Exports = {};
    // Made anew for each run, as ours will be.
    const library = Object.freeze({ ema: Object.freeze(() => () => NaN) });
    program(
      exports,
      Object.freeze(() => library),
    );
    const { plots, start } = exports.default!;
    const rule = start();
    const values: Record<string, number[]> = Object.fromEntries(Object.keys(plots).map((name) => [name, []]));
    for (const close of closes) {
      const row = rule(Object.freeze({ close }));
      for (const [name, list] of Object.entries(values)) {
        const value = row?.[name];
        list.push(typeof value === 'number' ? value : NaN);
      }
    }
    return values;
  };
};
