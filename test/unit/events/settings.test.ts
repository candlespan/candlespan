import { expect, test, vi } from 'vitest';
import { visibility } from '../../../src/events/settings.ts';
import type { ModuleSettings } from '../../../src/module-types.ts';
import type { EventSettings } from '../../../src/events/types.ts';

type Settings = ModuleSettings<EventSettings<string>>;

function stored(hidden: readonly string[]) {
  const listeners: (() => void)[] = [];
  const settings = {
    now: { hidden },
    from: { hidden: 'layout' },
    fixed: [],
    opened: 0,
    watch: (listener: () => void) => (listeners.push(listener), listener()),
    set: vi.fn((changes: Partial<EventSettings<string>>) => {
      settings.now = { hidden: changes.hidden ?? [] };
      listeners.forEach((each) => each());
    }),
    setDefaults: vi.fn(),
  };
  return settings;
}

test('a kind that the page does not have now stays stored, and counts again with it', () => {
  const settings = stored(['news', 'rating']);
  const shown = visibility(settings as unknown as Settings, ['trade', 'news']);
  const listener = vi.fn();
  shown.watch(listener);
  expect(shown.now.hidden).toEqual(['news']);
  const { now } = shown;
  shown.setAvailable(['news', 'trade']);
  expect(shown.now).toBe(now);
  expect(listener).toHaveBeenCalledTimes(1);
  shown.set({ hidden: ['trade'] });
  expect(settings.now.hidden).toEqual(['trade', 'rating']);
  expect(shown.now.hidden).toEqual(['trade']);
  expect(listener).toHaveBeenCalledTimes(2);
  shown.setAvailable(['trade', 'rating']);
  expect(shown.now.hidden).toEqual(['trade', 'rating']);
  expect(listener).toHaveBeenCalledTimes(3);
  shown.set({ hidden: undefined }, 'person');
  expect(settings.set).toHaveBeenLastCalledWith({ hidden: undefined }, 'person');
});

test('a list that is none is refused before anything changes', () => {
  const settings = stored([]);
  expect(() => visibility(settings as unknown as Settings, ['trade']).set({ hidden: ['trade', 'trade'] })).toThrow(
    '"hidden" has a kind twice',
  );
  expect(settings.set).not.toHaveBeenCalled();
});
