// What no table knows survives whatever a trader does, and junk never becomes a value.
import { expect, test } from 'vitest';
import { readSaved } from '../../../src/chart/saved-text.ts';
import { KeptSettings, partOf, type Saved } from '../../../src/host/kept-settings.ts';
import { plain, sameJson } from '../../../src/json.ts';
import { isKeyed } from '../../../src/keyed.ts';
import { together } from '../../../src/keeping/together.ts';
import { numbers } from '../../helpers/numbers.ts';
import { randomJunk, randomText } from '../../helpers/random-saved.ts';

const next = numbers(7);
const volumeTable = (max = 2.5) => ({ height: { type: 'number', label: 'Height', default: 1, min: 1, max } });
const TABLES = {
  volume: volumeTable(),
  // Only entries whose first number is below 3 can be shown.
  indicators: {
    active: {
      default: [],
      read(value: unknown) {
        if (!isKeyed(value)) {
          throw new Error('needs a list with keys');
        }
        return value.filter((entry) => ((entry as { inputs?: { fast?: number } }).inputs?.fast ?? 0) < 3);
      },
    },
  },
};

function open(saved: unknown, tables: object = TABLES) {
  const reports: string[] = [];
  const kept = new KeptSettings(readSaved(saved, (error) => reports.push(error.message)));
  const settings = Object.entries(tables).map(([name, table]) =>
    kept.open(name, table, ({ message }) => reports.push(message)),
  );
  return { kept, settings, reports, volume: settings[0]!, indicators: settings[1]! };
}

/** All that no table of this page knows. */
function unknownIn(text: object): unknown {
  return Object.fromEntries(
    Object.entries(text).map(([home, modules]: [string, unknown]) => {
      if (home !== 'layout' && home !== 'person') {
        return [home, modules];
      }
      const others = Object.entries(modules as object).flatMap(([name, values]: [string, object]) => {
        const left =
          name === 'volume'
            ? { ...values, height: undefined }
            : name === 'indicators'
              ? { ...values, active: undefined }
              : values;
        return Object.values(left).some((value) => value !== undefined) ? [[name, left]] : [];
      });
      return [home, others.length ? Object.fromEntries(others) : undefined];
    }),
  );
}
const unread = (text: Saved) =>
  (['layout', 'person'] as const).flatMap((home) => {
    const { active } = partOf(partOf(text, home), 'indicators');
    return isKeyed(active)
      ? active.filter((entry) => (entry as unknown as { inputs: { fast: number } }).inputs.fast >= 3)
      : [];
  });

test('2,000 random texts, ten changes each, then together with another tab: what no table knows is there to the letter', () => {
  for (let run = 0; run < 2000; run++) {
    const start = randomText(next);
    const { kept, volume, indicators } = open(start);
    for (let change = 0; change < 10; change++) {
      const home = next(0, 1) ? 'layout' : 'person';
      if (next(0, 1)) {
        volume.set({ height: next(0, 3) ? next(1, 2) : undefined }, home);
      } else {
        indicators.set({ active: (indicators.store.current.now.active as unknown[]).slice(next(0, 1)) });
      }
    }
    expect(sameJson(unknownIn(kept.saved), unknownIn(start))).toBe(true);
    // An entry that cannot be shown stays with all that it has, wherever its list went.
    for (const entry of unread(start as Saved)) {
      expect(unread(kept.saved).some((each) => sameJson(each, entry))).toBe(true);
    }
    const other = open(start);
    other.volume.set({ height: 2 }, 'layout');
    const both = together(start, kept.saved, other.kept.saved);
    expect(sameJson(unknownIn(both), unknownIn(start))).toBe(true);
  }
});

test('20,000 times junk: every value that counts fits, and what does not is named once', () => {
  for (let run = 0; run < 20_000; run++) {
    const values = () => ({
      volume: next(0, 2) ? { height: randomJunk(next, 1) } : randomJunk(next, 2),
      indicators: { active: randomJunk(next, 3) },
    });
    const saved = next(0, 5)
      ? { layout: next(0, 5) ? values() : randomJunk(next), person: values() }
      : randomJunk(next);
    const { reports, volume, indicators } = open(saved);
    const { height } = volume.store.current.now;
    expect(typeof height === 'number' && height >= 1 && height <= 2.5).toBe(true);
    expect(isKeyed(indicators.store.current.now.active)).toBe(true);
    volume.set({ height: 2 }, 'layout');
    // One for each home at most.
    expect(reports.filter((text) => text.includes('"height"')).length).toBeLessThanOrEqual(2);
  }
});

test('limits that the page has narrowed: the default counts, the value stays, and counts again later', () => {
  const saved = { layout: { volume: { height: 12 } } };
  const { kept, volume, reports } = open(saved);
  expect([volume.store.current.now.height, kept.saved, reports]).toEqual([
    1,
    saved,
    ['The stored "height" is not used: At most 2.5'],
  ]);
  expect(open(plain(kept.saved), { volume: volumeTable(15) }).volume.store.current.now.height).toBe(12);
});
