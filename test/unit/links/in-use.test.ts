import { expect, test } from 'vitest';
import { Group, type Member } from '../../../src/linked/group.ts';
import { watchUse } from '../../../src/links/in-use.ts';
import type { ChartState } from '../../../src/types.ts';

/** Two linked charts. The keys of the first one do something. */
function twoCharts() {
  const group = new Group();
  const chart = (symbol: string) => {
    const member: Member = {
      ...{
        state: () => ({ symbol, interval: '1D' }) as Partial<ChartState> as ChartState,
        links: () => ({ symbol: false, interval: false, crosshair: false }),
      },
      ...{ update() {}, isTelling: () => false, hold: (run) => run(), tell() {}, show() {} },
    };
    const part = new EventTarget();
    group.join(member);
    watchUse([part as HTMLElement], () => group.beginUse(member));
    return { part, use: () => group.use(member) };
  };
  const [first, second] = [chart('first'), chart('second')];
  first.part.addEventListener('keydown', (event) => event.preventDefault());
  return { first, second, active: () => group.active?.state().symbol };
}
const key = () => new Event('keydown', { cancelable: true });
const timers = () => new Promise((resolve) => setTimeout(resolve));

test('a key that a chart has taken makes it the active one, and one that only passes does not', async () => {
  const { first, second, active } = twoCharts();
  second.use();
  first.part.dispatchEvent(key());
  await timers();
  expect(active()).toBe('first');
  second.part.dispatchEvent(key());
  await timers();
  expect(active()).toBe('first');
});

test('a press in another chart after the key counts, also on a busy page, and so does the choice of a page', async () => {
  for (const choose of [
    ({ part }: { part: EventTarget }) => part.dispatchEvent(new Event('pointerdown')),
    ({ use }: { use(): void }) => use(),
  ]) {
    const { first, second, active } = twoCharts();
    first.part.dispatchEvent(key());
    choose(second);
    await timers();
    expect(active()).toBe('second');
  }
});

test('a press in a chart that is not linked with it changes nothing', async () => {
  const [ours, others] = [twoCharts(), twoCharts()];
  ours.second.use();
  ours.first.part.dispatchEvent(key());
  others.second.part.dispatchEvent(new Event('pointerdown'));
  await timers();
  expect([ours.active(), others.active()]).toEqual(['first', 'second']);
});
