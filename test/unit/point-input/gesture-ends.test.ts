import { expect, test } from 'vitest';
import type { HitEnd } from '../../../src/chart/hit-gesture.ts';
import { pointInput } from '../../../src/point-input.ts';
import { DOWN, fakeModule, pointChart, takenChart } from '../../helpers/point-chart.ts';
import { takenInput } from '../../helpers/taken-input.ts';

/** What an input of a second module hears. */
function rival() {
  const input = takenInput();
  return { heard: input.heard, rules: pointInput(input), module: fakeModule(input.heard).module };
}

/** With something that is dragged. */
function dragged() {
  const parts = takenChart();
  parts.pointer.press();
  parts.pointer.drag();
  parts.heard.length = 0;
  return parts;
}

test('Escape takes back the innermost thing', () => {
  const { chart, inputs, pointer, heard } = takenChart();
  pointer.press();
  inputs.cancel('escape');
  expect([inputs.gesture, pointer.release(), heard]).toEqual([expect.anything(), true, []]);
  pointer.press();
  pointer.drag();
  inputs.cancel('escape');
  expect([inputs.gesture, pointer.takes(), heard.splice(0)]).toEqual([
    expect.anything(),
    true,
    ['drag 50 122', 'hold cancel escape'],
  ]);
  pointer.move({ x: 90, y: 122 });
  // The pointer is still down: this one is about the input.
  inputs.cancel('escape');
  expect([inputs.gesture, heard, chart.changed, chart.held.at(-1)]).toEqual([null, ['cancel escape'], 2, false]);
  inputs.cancel('escape');
  expect(heard).toEqual(['cancel escape']);
});

test('a second finger ends a press in silence and a hold with "pointer", and the next press counts', () => {
  const { inputs, pointer, heard } = takenChart();
  pointer.press(DOWN, true);
  inputs.cancel('pointer');
  expect([pointer.drag(), pointer.release(), heard]).toEqual([false, false, []]);
  pointer.press(DOWN, true);
  pointer.drag();
  inputs.cancel('pointer');
  inputs.cancel('pointer');
  expect([pointer.drag(), inputs.gesture, heard.splice(0)]).toEqual([
    false,
    expect.anything(),
    ['drag 50 122', 'hold cancel pointer'],
  ]);
  pointer.click();
  expect(heard).toEqual(['press 50 122']);
});

for (const reason of ['pointer', 'hidden', 'covered', 'interval', 'input'] satisfies HitEnd[]) {
  test(`cancel ${reason}: the hold hears it once, a press ends in silence, and the input stays`, () => {
    const { chart, inputs, pointer, heard } = dragged();
    inputs.cancel(reason);
    inputs.cancel(reason);
    expect([heard.splice(0), inputs.gesture, chart.held.at(-1)]).toEqual([
      [`hold cancel ${reason}`],
      expect.anything(),
      false,
    ]);
    // Forgotten after these, else it does nothing until it is up.
    const isGone = reason === 'pointer' || reason === 'input';
    expect([pointer.grabs(), pointer.takes(), pointer.release()]).toEqual([!isGone, !isGone, !isGone]);
    pointer.press();
    inputs.cancel(reason);
    pointer.release({ x: 53, y: 122 });
    expect([heard, chart.held.at(-1)]).toEqual([[], false]);
  });
}

for (const reason of ['symbol', 'input', 'module', 'destroyed'] satisfies HitEnd[]) {
  test(`drop ${reason}: the hold hears it before the input, both once, and it is off`, () => {
    const { chart, inputs, heard } = dragged();
    inputs.drop(reason);
    inputs.drop(reason);
    expect([heard, inputs.gesture, chart.held.at(-1), chart.changed]).toEqual([
      [`hold cancel ${reason}`, `cancel ${reason}`],
      null,
      false,
      2,
    ]);
    const still = takenChart();
    still.inputs.drop(reason);
    expect([still.heard, still.inputs.gesture]).toEqual([[`cancel ${reason}`], null]);
  });
}

test('a module leaves: only its own input ends, and one that is not on any more hears nothing', () => {
  const { inputs, module, heard } = takenChart();
  const next = rival();
  inputs.take(next.rules, next.module);
  module.leave();
  expect([heard, inputs.gesture]).toEqual([['cancel taken', 'cleaned'], expect.anything()]);
  next.module.leave();
  expect([next.heard, inputs.gesture]).toEqual([['cancel module', 'cleaned'], null]);
});

test('without a picture there is no press, and it stays on. When it goes the hold hears "picture" with the next move', () => {
  const { chart, inputs, pointer, heard } = takenChart();
  const { drawn } = chart;
  chart.drawn = null;
  expect([pointer.click(), inputs.gesture!.cursorAt(DOWN), heard]).toEqual([false, undefined, []]);
  chart.drawn = drawn;
  for (const act of [() => pointer.move(DOWN), () => pointer.release()]) {
    pointer.press();
    pointer.drag();
    chart.drawn = null;
    act();
    expect(heard.splice(0)).toEqual(['drag 50 122', 'hold cancel picture']);
    chart.drawn = drawn;
  }
  pointer.press();
  chart.drawn = null;
  expect([pointer.release(), heard, chart.held.at(-1)]).toEqual([true, [], false]);
});

test('the scale fails inside of a move: the hold hears of it once the move has returned', () => {
  const told: string[] = [];
  const { inputs, pointer } = takenChart(
    {},
    {
      drag: () => ({
        move() {
          inputs.cancel('picture');
          told.push('moved');
        },
        release() {},
        cancel: (reason) => void told.push(`hold cancel ${reason}`),
      }),
    },
  );
  pointer.press();
  pointer.drag();
  pointer.move(DOWN);
  expect(told).toEqual(['moved', 'hold cancel picture']);
});

test('it ends inside of `drag`: what that returns hears of it', () => {
  const told: string[] = [];
  const { inputs, pointer } = takenChart(
    {},
    {
      drag() {
        inputs.cancel('hidden');
        return { move() {}, release() {}, cancel: (reason) => void told.push(reason) };
      },
    },
  );
  pointer.press();
  expect([pointer.drag(), pointer.release(), told]).toEqual([true, true, ['hidden']]);
});

test('the newest wins, and the press that the old one had does nothing until it is up', () => {
  const { chart, inputs, pointer, heard } = takenChart();
  pointer.press();
  const next = rival();
  inputs.take(next.rules, next.module);
  expect([heard, pointer.takes(), pointer.drag(), pointer.release(), next.heard]).toEqual([
    ['cancel taken'],
    true,
    true,
    true,
    [],
  ]);
  pointer.click();
  expect([next.heard, heard, chart.changed]).toEqual([['press 50 122'], ['cancel taken'], 3]);
});

test('end() in silence, a hold hears "taken", twice does nothing', () => {
  const { chart, inputs, pointer, heard, taken } = dragged();
  taken.end();
  taken.end();
  expect([heard, inputs.gesture, chart.changed, pointer.release()]).toEqual([['hold cancel taken'], null, 2, true]);
  // It ends no other one.
  const next = rival();
  inputs.take(next.rules, next.module);
  taken.end();
  expect(inputs.gesture).not.toBeNull();
});

test('taken again inside of a cancel: the inner one is on, the outer one hears "taken" after its call has returned', async () => {
  const { inputs } = pointChart();
  const [inner, outer] = [rival(), rival()];
  const first = pointInput({ press() {}, cancel: () => void inputs.take(inner.rules, inner.module) });
  inputs.take(first, fakeModule().module);
  inputs.take(outer.rules, outer.module);
  expect([inner.heard, outer.heard, inputs.gesture]).toEqual([[], [], expect.anything()]);
  await Promise.resolve();
  expect([inner.heard, outer.heard]).toEqual([[], ['cancel taken']]);
});

test('closed: "input" after the call has returned, and nothing if it was ended before that', async () => {
  const { chart, inputs } = pointChart();
  chart.closed = true;
  const [one, other] = [rival(), rival()];
  inputs.take(one.rules, one.module);
  inputs.take(other.rules, other.module).end();
  expect([inputs.gesture, one.heard]).toEqual([null, []]);
  await Promise.resolve();
  expect([one.heard, other.heard, chart.changed]).toEqual([['cancel input'], [], 0]);
  chart.closed = false;
  inputs.take(one.rules, one.module);
  expect(inputs.gesture).not.toBeNull();
});

test('closed by somebody who hears of the new one: it is not on, and the page around it is as before', async () => {
  const { chart, inputs } = pointChart();
  chart.clear = () => (chart.closed = true);
  const { heard, module, rules } = rival();
  inputs.take(rules, module);
  await Promise.resolve();
  expect([inputs.gesture, heard, chart.changed]).toEqual([null, ['cancel input'], 0]);
});

for (const how of ['press', 'release'] as const) {
  test(`it ends in ${how}: the second click of a double click does nothing, for 500 ms and 24 px`, () => {
    const end = (): void => taken.end();
    const { chart, inputs, pointer, heard, taken } = takenChart({ onPress: end, onRelease: end });
    pointer.press();
    if (how === 'release') {
      pointer.drag();
    }
    pointer.release();
    heard.length = 0;
    expect([inputs.gesture, chart.changed, chart.timers]).toEqual([null, 2, 1]);
    chart.pass(400);
    // Not for a new one either.
    const next = rival();
    inputs.take(next.rules, next.module);
    expect([pointer.click({ x: 60, y: 122 }), heard, next.heard]).toEqual([undefined, [], []]);
    expect([inputs.isSecond({ x: 75, y: 122 }), inputs.isSecond({ x: 73, y: 122 })]).toEqual([false, true]);
    chart.pass(100);
    pointer.click({ x: 60, y: 122 });
    expect(next.heard).toEqual(['press 60 122']);
  });
}

test('the time for a second click counts from the newest end, and a chart that is gone has none', () => {
  const { chart, inputs, pointer, taken, input, module } = takenChart({ onPress: () => taken.end() });
  pointer.click();
  chart.pass(300);
  const again = inputs.take(pointInput({ ...input, press: () => again.end() }), module);
  pointer.click({ x: 200, y: 122 });
  chart.pass(300);
  expect([inputs.isSecond({ x: 200, y: 122 }), inputs.isSecond(DOWN), chart.timers]).toEqual([true, false, 1]);
  inputs.drop('destroyed');
  expect(chart.timers).toBe(0);
});

test('ended by a key: nothing rests', () => {
  const { chart, inputs, pointer } = takenChart();
  pointer.click();
  inputs.cancel('escape');
  expect([chart.timers, inputs.isSecond(DOWN)]).toEqual([0, false]);
});

test('two clicks at one place while it stays on are two', () => {
  const { heard, pointer } = takenChart();
  pointer.click();
  pointer.click();
  expect(heard).toEqual(['press 50 122', 'press 50 122']);
});
