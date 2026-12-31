// The list of the sets while something else changes them, and while an answer takes long. How it looks is in test/browser/indicator-sets.spec.ts.
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { defineIndicator, ema, sma } from '../../../../src/indicators.ts';
import { indicatorSets, type SetAnswer, type SetStorage } from '../../../../src/indicators/sets.ts';
import type { DomElement } from '../../../helpers/fake-dom.ts';
import { chartWithSets } from '../../../helpers/sets-chart.ts';
import { rowOf, setNamed, setsServer } from '../../../helpers/sets-server.ts';
import { stubPage } from '../../../helpers/stub-page.ts';

let page: ReturnType<typeof stubPage>;
beforeEach(() => {
  vi.useFakeTimers();
  page = stubPage();
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});
const pass = (ms = 0) => vi.advanceTimersByTimeAsync(ms);

function opened(own: ReturnType<typeof chartWithSets>) {
  const root = page.createElement('div');
  const put = () => own.host.elements.over.forEach((each) => root.append(each as unknown as DomElement));
  put();
  own.sets.open();
  put();
  const button = (name: string) =>
    root
      .all('button')
      .find((each) => `${each.getAttribute('aria-label') ?? ''}${each.textContent}`.trim().startsWith(name));
  return {
    /** Long after the step has come, so that it is meant. */
    async press(name: string) {
      await pass(1000);
      expect([name, button(name) !== undefined]).toEqual([name, true]);
      button(name)!.fire('click', { timeStamp: performance.now() + 5000 });
      await pass();
    },
    type: (text: string) => void Object.assign(root.all('input')[0]!, { value: text }),
    text: () => root.textContent,
  };
}

describe('a color that another chart has changed is not to be seen in the list, and it goes on with the new set', () => {
  const red = { id: 'ema', inputs: { length: 12, color: '#ff0000' } };
  const begin = async () => {
    const { on, storage } = setsServer(rowOf(1, [setNamed('Morning', [red])]));
    const own = indicatorSets({ storage });
    const [a, b] = [
      chartWithSets(own),
      chartWithSets(own, { initial: [{ id: 'ema', inputs: { length: 12, color: '#00ff00' } }] }),
    ];
    await pass();
    const change = () => b.sets.replace(b.sets.now.available[0]!);
    return { on, a, change, list: opened(a), names: () => on.row.value.sets.map(({ name }) => name) };
  };

  test('use', async () => {
    const { a, change, list } = await begin();
    await change();
    await list.press('Morning');
    expect([a.api.active.map(({ inputs }) => inputs.color), a.sets.isOpen]).toEqual([['#00ff00'], false]);
  });

  test('rename, also with the name typed before', async () => {
    const { change, list, names } = await begin();
    await list.press('More for Morning');
    await list.press('Rename');
    list.type('Noon');
    await change();
    await list.press('Save');
    expect(names()).toEqual(['Noon']);
  });

  test.each([
    ['Use for new charts', []],
    ['Delete', ['Delete']],
    ['Update from chart', ['Update']],
  ])('%s', async (action, more) => {
    const { on, change, list } = await begin();
    await list.press('More for Morning');
    if (more.length) {
      await list.press(action);
    }
    await change();
    await list.press(more[0] ?? action);
    const { sets, defaultId } = on.row.value;
    expect([on.row.rev, sets.length, defaultId]).toEqual([
      3,
      action === 'Delete' ? 0 : 1,
      more.length ? null : 'mine:Morning',
    ]);
  });
});

describe('a save that is refused after a while', () => {
  const begin = async (sets = rowOf(1, [setNamed('Other')])) => {
    const answers: ((answer: SetAnswer) => void)[] = [];
    const { storage } = setsServer(sets);
    const save: SetStorage['save'] = () => new Promise((resolve) => void answers.push(resolve));
    const own = chartWithSets(indicatorSets({ storage: { ...storage, save } }));
    await pass(3000);
    const list = opened(own);
    await list.press('Save current indicators');
    list.type('Morning');
    await list.press('Save');
    const refuse = async () => {
      answers.shift()!({ refused: { text: 'At most 20 sets' } });
      await pass();
    };
    return { own, list, refuse, answers };
  };

  test('where the trader still waits: below the name, once', async () => {
    const { list, refuse } = await begin();
    await refuse();
    expect(list.text().split('At most 20 sets')).toHaveLength(2);
  });

  test.each([
    ['in the list', []],
    ['in the menu of a set', ['More for Other']],
    ['where another one gets a name', ['More for Other', 'Rename']],
    ['before a deletion', ['More for Other', 'Delete']],
  ])('%s: it is said there, until somebody goes on', async (_, way) => {
    const { list, refuse, own } = await begin();
    await list.press('Back');
    for (const step of way) {
      await list.press(step);
    }
    await refuse();
    expect(list.text().split('At most 20 sets')).toHaveLength(2);
    expect(own.host.notices).toEqual([]);
    if (!way.length) {
      await list.press('More for Other');
    } else {
      await list.press('Back');
    }
    expect(list.text()).not.toContain('At most 20 sets');
  });

  test('after the list was closed: the chart says it, until somebody opens the list', async () => {
    const { list, refuse, own } = await begin();
    await list.press('Close');
    await refuse();
    expect(own.host.notices).toEqual(['Indicator sets: At most 20 sets']);
    own.sets.open();
    expect(own.host.notices).toEqual([]);
  });

  test('also a press in the list itself, such as "Clear"', async () => {
    const { storage } = setsServer(rowOf(1, [setNamed('Other')], 'mine:gone'));
    let refuse = (_: SetAnswer) => {};
    const own = chartWithSets(
      indicatorSets({ storage: { ...storage, save: () => new Promise((resolve) => void (refuse = resolve)) } }),
    );
    await pass(3000);
    const list = opened(own);
    await list.press('Clear');
    await list.press('Close');
    refuse({ refused: { text: 'Not now' } });
    await pass();
    expect(own.host.notices).toEqual(['Indicator sets: Not now']);
  });

  test('and closed and opened again: the list says it', async () => {
    const { list, refuse, own } = await begin();
    await list.press('Close');
    own.sets.open();
    await refuse();
    expect([list.text().includes('At most 20 sets'), own.host.notices]).toEqual([true, []]);
  });

  test('a second change meanwhile waits for it, and is not lost', async () => {
    const { list, refuse, own, answers } = await begin();
    await list.press('Back');
    await list.press('More for Other');
    await list.press('Use for new charts');
    await refuse();
    answers.shift()!({ ...rowOf(2, [setNamed('Other')], 'mine:Other') });
    await pass();
    expect(own.sets.now.defaultId).toBe('mine:Other');
  });
});

test('a page that opens a layout while the set is checked: the trader reads that it has to be tried again', async () => {
  let check = () => {};
  const slow = defineIndicator({ ...ema, validate: () => (check(), null) });
  const own = chartWithSets(indicatorSets({ storage: setsServer(rowOf(1, [setNamed('Morning')])).storage }), {
    available: [sma, slow],
  });
  await pass();
  const list = opened(own);
  await pass();
  check = () => {
    check = () => {};
    own.host.kept.replace({ layout: { indicators: { active: [{ id: 'sma', key: 'a' }] } } })();
  };
  await list.press('Morning');
  expect([list.text().includes('Something has changed meanwhile. Try again'), own.ids(), own.chart.errors]).toEqual([
    true,
    'sma',
    [expect.stringContaining('The chart was changed while the set was checked')],
  ]);
  await list.press('Morning');
  expect([own.sets.isOpen, own.ids()]).toEqual([false, 'ema']);
});
