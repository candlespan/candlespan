// The menu that it shares with the indicators.
import { afterEach, expect, test, vi } from 'vitest';
import { indicators, sma } from '../../../../src/indicators.ts';
import { indicatorSets, type SetsApi } from '../../../../src/indicators/sets.ts';
import { volumeStudies } from '../../../../src/indicators/volume-studies.ts';
import { TIMES } from '../../../helpers/drawings/frames.ts';
import type { DomElement } from '../../../helpers/fake-dom.ts';
import { lazy } from '../../../helpers/fake-module.ts';
import { stubPage } from '../../../helpers/stub-page.ts';
import { StudiesChart } from '../../../helpers/studies-chart.ts';

const fixed = { id: 'fixed', from: TIMES[80]!, to: TIMES[82]!, interval: '1h' } as const;
afterEach(() => void vi.unstubAllGlobals());

test('A broker can add its own indicator named volumeStudies:visible from the menu', () => {
  stubPage();
  const broker = { ...sma, id: 'volumeStudies:visible', name: 'Broker indicator' };
  const c = new StudiesChart(indicators({ available: [broker] }), volumeStudies({ initial: [] }));
  const root = c.fake.host.elements.end[0] as unknown as DomElement;
  Object.assign(root.all('button')[0]!, { offsetParent: root }).fire('click');
  root
    .all('button')
    .find((b) => b.textContent.includes('Broker indicator'))!
    .fire('click');
  expect([c.indicators.active.map((i) => i.id), c.api.active.map((i) => i.id)]).toEqual([[broker.id], []]);
});

test('Load either module late and use an ordinary set without touching volume studies', async () => {
  stubPage();
  for (const guestFirst of [true, false]) {
    const late = lazy();
    const guest = volumeStudies({ initial: [fixed] });
    const host = indicators({
      available: [sma],
      sets: indicatorSets({ storage: null, available: [{ id: 'a', name: 'SMA', active: [{ id: 'sma' }] }] }),
    });
    const c = new StudiesChart(guestFirst ? guest : host, late.entry);
    await late.arrive(guestFirst ? host : guest);
    expect(c.fake.host.elements.end).toHaveLength(1);
    const before = c.api.active;
    const sets = (c.indicators as { sets?: SetsApi }).sets!;
    expect(sets.use(sets.now.available[0]!)).toBeNull();
    expect(c.indicators.active[0]!.id).toBe('sma');
    expect(c.api.active).toEqual(before);
  }
});

test('Standalone indicators and an ordinary broker id still route the menu to the broker', () => {
  stubPage();
  const broker = { ...sma, id: 'visible', name: 'Broker indicator' };
  for (const guests of [[], [volumeStudies({ initial: [] })]]) {
    const c = new StudiesChart(indicators({ available: [broker] }), ...guests);
    const root = c.fake.host.elements.end[0] as unknown as DomElement;
    Object.assign(root.all('button')[0]!, { offsetParent: root }).fire('click');
    root
      .all('button')
      .find((b) => b.textContent.includes('Broker indicator'))!
      .fire('click');
    expect(c.indicators.active.map((i) => i.id)).toEqual([broker.id]);
  }
});
