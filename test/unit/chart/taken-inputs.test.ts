import { expect, test, vi } from 'vitest';
import type { InputChart, InputGesture } from '../../../src/module-types.ts';
import { DOWN, fakeModule, pointChart } from '../../helpers/point-chart.ts';

const boom = new Error('boom');

/** Rules of a module that writes its own ones, and that have mistakes. */
function ownRules(changes: Partial<InputGesture> = {}) {
  const end = vi.fn();
  const rules = (chart: InputChart): InputGesture => ({
    grabs: () => true,
    takes: () => false,
    cursorAt: () => undefined,
    over() {},
    press: () => chart.hold(true),
    drag: () => true,
    move() {},
    release: () => true,
    cancel: () => false,
    end,
    leaves: () => false,
    cross() {},
    crossOn: () => undefined,
    ...changes,
  });
  return { rules, end };
}

for (const name of [
  'press',
  'drag',
  'move',
  'release',
  'cancel',
  'grabs',
  'takes',
  'over',
  'cursorAt',
  'crossOn',
] as const) {
  test(`a throw in ${name} ends the input, and lets the scale go`, () => {
    const { chart, inputs, pointer } = pointChart();
    const fail = (): never => {
      throw boom;
    };
    const { rules, end } = ownRules({ [name]: fail });
    const { module, failures } = fakeModule();
    inputs.take(rules, module);
    const gesture = inputs.gesture!;
    pointer.press();
    gesture.cursorAt(DOWN);
    gesture.over(DOWN);
    expect(gesture.crossOn(chart.frame)).toBeUndefined();
    gesture.takes();
    pointer.move(DOWN);
    // The pointer that is still down does nothing in the chart.
    expect([pointer.grabs(), pointer.drag(), pointer.release()]).toEqual([true, true, true]);
    gesture.cancel('pointer');
    expect([failures, inputs.gesture, chart.held.at(-1), end.mock.calls]).toEqual([
      [boom],
      null,
      false,
      [['module', true]],
    ]);
    expect(pointer.press()).toBe(false);
  });
}

test('the rules cannot be made: a failure, and nothing has changed', () => {
  const { chart, inputs } = pointChart();
  const { rules, end } = ownRules();
  inputs.take(rules, fakeModule().module);
  const { module, failures } = fakeModule();
  const taken = inputs.take(() => {
    throw boom;
  }, module);
  taken.cross({ index: 0, value: 1 });
  taken.end();
  expect([failures, end.mock.calls, chart.changed, module.open.size]).toEqual([[boom], [], 1, 0]);
});

test('a throw in `end`: the input is over all the same', () => {
  const { chart, inputs } = pointChart();
  const { rules } = ownRules({
    end() {
      throw boom;
    },
  });
  const { module, failures } = fakeModule();
  inputs.take(rules, module).end();
  expect([failures, inputs.gesture, chart.changed]).toEqual([[boom], null, 2]);
});

test('after the module has left nothing is made', () => {
  const { inputs } = pointChart();
  const { module } = fakeModule();
  module.leave();
  const rules = vi.fn();
  const { end, cross } = inputs.take(rules, module);
  end();
  cross({ index: 1, value: 1 });
  expect([rules.mock.calls, inputs.gesture]).toEqual([[], null]);
});

test('ended inside of a press, also after a call of `cross` in there: the second click is for nobody', () => {
  const { inputs, pointer } = pointChart();
  const taken = inputs.take(
    ownRules({
      release() {
        taken.cross(null);
        taken.end();
        return true;
      },
    }).rules,
    fakeModule().module,
  );
  pointer.click();
  expect([inputs.gesture, inputs.isSecond(DOWN)]).toEqual([null, true]);
});
