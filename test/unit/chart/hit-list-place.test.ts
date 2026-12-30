import { expect, test } from 'vitest';
import { HitListPlace } from '../../../src/chart/hit-list-place.ts';
import type { Found } from '../../../src/chart/hits.ts';
import type { PaneSource } from '../../../src/chart/panes.ts';
import type { Hit, HitList, HitQuestion, PointerAt } from '../../../src/module-types.ts';
import { element } from '../../helpers/fake-module.ts';

const foundAt = (y: number, hit: Partial<Hit>) => ({ hit: { distance: 0, ...hit }, at: { y } as PointerAt }) as Found;
const own = {};
const PANES: readonly PaneSource[] = [{ layers: [] }, { key: own, layers: [] }];

function setup() {
  const heard: string[] = [];
  const lists: HitQuestion[] = [];
  const place = new HitListPlace({
    changed: () => heard.push('changed'),
    text: (english) => `${english}!`,
    focus: () => heard.push('focus'),
    ask: ({ hit, at }) => !!hit.menu?.(at),
  });
  const list: HitList = {
    open(question) {
      lists.push(question);
      return {
        element: element('list'),
        place: () => null,
        refresh: () => void heard.push('refresh'),
        close: () => question.closed(true),
      };
    },
  };
  const things = [
    foundAt(1, {
      title: 'Stop',
      press: ({ y }) => heard.push(`press ${y}`),
      menu: ({ y }) => (heard.push(`menu ${y}`), false),
    }),
    foundAt(2, {
      title: 'Line',
      press: ({ y }) => heard.push(`press ${y}`),
      menu: ({ y }) => (heard.push(`menu ${y}`), true),
    }),
  ];
  return { heard, list, lists, place, things };
}

const elementsIn = (panes: readonly PaneSource[]) => panes.map(({ elements = [] }) => elements.length);

test('it stands in its pane, until it closes', () => {
  const { heard, list, lists, place, things } = setup();
  expect(place.withList(PANES)).toBe(PANES);
  place.show(list, things, own, 'press');
  expect(elementsIn(place.withList(PANES))).toEqual([0, 1]);
  place.show(list, things, undefined, 'press');
  expect(elementsIn(place.withList(PANES))).toEqual([1, 0]);
  expect([lists.length, lists[0]!.text('a'), lists[0]!.at]).toEqual([2, 'a!', things[0]!.at]);
  place.refresh();
  place.close();
  place.close();
  place.refresh();
  expect(place.withList(PANES)).toBe(PANES);
  expect(heard).toEqual(['changed', 'changed', 'focus', 'changed', 'refresh', 'changed', 'focus']);
});

test('it closes when its pane has gone', () => {
  const { heard, list, place, things } = setup();
  place.show(list, things, own, 'press');
  heard.length = 0;
  expect(elementsIn(place.withList(PANES.slice(0, 1)))).toEqual([0]);
  expect(heard).toEqual(['changed', 'focus']);
});

test('a pick: from a press it is pressed, from a menu it is asked for that first. Each with its own place', () => {
  const picked = (asked: 'press' | 'menu') => {
    const { heard, list, lists, place, things } = setup();
    place.show(list, things, undefined, asked);
    lists[0]!.pick(0);
    lists[0]!.pick(1);
    return heard.slice(1);
  };
  expect(picked('press')).toEqual(['press 1', 'press 2']);
  expect(picked('menu')).toEqual(['menu 1', 'press 1', 'menu 2']);
});

test('what has gone is not pressed, and a list that does not open leaves nothing', () => {
  const { heard, lists, list, place, things } = setup();
  Object.assign(things[0]!.hit, { title: undefined });
  place.show(list, things, undefined, 'menu');
  lists[0]!.pick(0);
  expect(heard).toEqual(['changed']);
  place.close();
  place.show({ open: () => null }, things, undefined, 'menu');
  expect(place.withList(PANES)).toBe(PANES);
});
