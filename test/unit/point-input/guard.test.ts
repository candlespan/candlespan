import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { pointInput, type PointInput } from '../../../src/point-input.ts';
import { DOWN, fakeModule, pointChart, takenChart } from '../../helpers/point-chart.ts';
import { takenInput } from '../../helpers/taken-input.ts';

const log = vi.spyOn(console, 'error');
beforeEach(() => void log.mockReset().mockImplementation(() => {}));
afterEach(() => expect(log).not.toHaveBeenCalled());

const boom = new Error('boom');
const fail = (): never => {
  throw boom;
};

const FUNCTIONS: Record<string, Partial<PointInput>> = {
  press: { press: fail },
  move: { move: fail },
  drag: { drag: fail },
  'move of the hold': { drag: () => ({ move: fail, release() {}, cancel() {} }) },
  'release of the hold': { drag: () => ({ move() {}, release: fail, cancel() {} }) },
};

for (const [name, changes] of Object.entries(FUNCTIONS)) {
  test(`a throw in ${name}: a failure of the module once, and it is off`, () => {
    const { chart, inputs, pointer, heard, failures } = takenChart({}, changes);
    for (let i = 0; i < 2; i++) {
      inputs.gesture?.over(DOWN);
      pointer.press();
      if (name !== 'press') {
        pointer.drag();
      }
      pointer.move(DOWN);
      pointer.release();
      pointer.click();
    }
    const ends = heard.filter((each) => !each.startsWith('move'));
    expect([failures, inputs.gesture, chart.held.at(-1) ?? false, ends]).toEqual([
      [boom],
      null,
      false,
      ['cancel module', 'cleaned'],
    ]);
  });
}

test('a throw in cancel is a failure too, and it is not told again', () => {
  const cancel = vi.fn(fail);
  const { inputs, failures } = takenChart({}, { cancel });
  inputs.drop('escape');
  expect([failures, cancel.mock.calls]).toEqual([[boom], [['escape']]]);
});

test('a promise that rejects is a failure', async () => {
  const { failures, inputs, pointer } = takenChart({}, { press: (async () => fail()) as PointInput['press'] });
  pointer.click();
  await vi.waitFor(() => expect(failures).toEqual([boom]));
  expect(inputs.gesture).toBeNull();
});

test('null out of drag is null, anything else but a hold fails the module', () => {
  for (const nothing of [null, undefined]) {
    const { module, pointer } = takenChart({}, { drag: () => nothing as null });
    pointer.press();
    expect([pointer.drag(), module.left, module.open.size]).toEqual([false, false, 1]);
  }
  const { failures, pointer } = takenChart({}, { drag: (() => ({ move() {} })) as unknown as PointInput['drag'] });
  pointer.press();
  pointer.drag();
  expect(failures).toEqual([new TypeError('What drag returns has to have the functions move, release and cancel')]);
});

test('the module leaves: hold, input, cleanup', () => {
  const { chart, inputs, pointer, heard, module } = takenChart();
  pointer.press();
  pointer.drag();
  module.leave();
  expect(heard).toEqual(['drag 50 122', 'hold cancel module', 'cancel module', 'cleaned']);
  expect([inputs.gesture, chart.held.at(-1), module.open.size]).toEqual([null, false, 0]);
});

test('what has ended leaves nothing behind in its module', () => {
  const { heard, module, taken } = takenChart();
  taken.end();
  module.leave();
  expect([module.open.size, heard]).toEqual([0, ['cleaned']]);
  const other = takenChart();
  other.inputs.drop('symbol');
  expect([other.module.open.size, other.heard]).toEqual([0, ['cancel symbol']]);
});

test('the module leaves because of the new input: it is off', () => {
  const { chart, inputs } = pointChart();
  const input = takenInput();
  const { module } = fakeModule(input.heard);
  chart.clear = () => module.leave();
  inputs.take(pointInput(input), module);
  expect([inputs.gesture, input.heard]).toEqual([null, ['cancel module', 'cleaned']]);
});

test('what is no input throws, and is read only once', () => {
  for (const wrong of [
    undefined,
    {},
    { press() {} },
    { cancel() {} },
    { ...takenInput(), move: 5 },
    { ...takenInput(), drag: 'x' },
  ]) {
    expect(() => pointInput(wrong as unknown as PointInput)).toThrow(
      new TypeError('pointInput needs press and cancel'),
    );
  }
  const { inputs, pointer } = pointChart();
  const input = { ...takenInput(), cursor: 'copy' };
  inputs.take(pointInput(input), fakeModule().module);
  Object.assign(input, { cursor: 'move', press: fail });
  pointer.click();
  expect([inputs.gesture!.cursorAt(DOWN), input.heard]).toEqual(['copy', ['press 50 122']]);
});
