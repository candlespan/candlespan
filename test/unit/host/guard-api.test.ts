import { expect, test, vi } from 'vitest';
import { counter, type Counter } from '../../helpers/counter.ts';
import { FakeChart } from '../../helpers/fake-module.ts';

test('an API may be of a class with private fields, frozen, or have properties that change', () => {
  const chart = new FakeChart();
  class Level {
    #price = 1;
    get price() {
      return this.#price;
    }
    set price(price) {
      this.#price = price;
    }
    double() {
      this.#price *= 2;
    }
  }
  const frozen = Object.freeze({ list: Object.freeze([1, 2]), three: () => 3 });
  chart.host.set([
    { name: 'level', attach: () => ({ api: new Level() }) },
    { name: 'frozen', attach: () => ({ api: frozen }) },
  ]);
  const level = chart.host.apis.level as Level;
  const { double } = level;
  double();
  expect(level.price).toBe(2);
  level.price = 5;
  expect(level.price).toBe(5);
  expect(level).toBeInstanceOf(Level);
  const shown = chart.host.apis.frozen as typeof frozen;
  expect([shown.three(), shown.list]).toEqual([3, [1, 2]]);
  expect('three' in shown).toBe(true);
  // What was read stays readable, but nothing can be written any more.
  chart.host.set([]);
  level.price = 7;
  double();
  expect(level.price).toBe(5);
});

test('an API may be a single function, or no object at all', () => {
  const chart = new FakeChart();
  const shot = vi.fn(() => 'png');
  chart.host.set([
    { name: 'screenshot', attach: () => ({ api: shot }) },
    { name: 'version', attach: () => ({ api: 3 }) },
    { name: 'nothing', attach: () => ({ api: null }) },
    { name: 'none', attach: () => ({ api: undefined }) },
  ]);
  expect(chart.host.apis).toMatchObject({ version: 3, nothing: null });
  expect('none' in chart.host.apis).toBe(false);
  const kept = chart.host.apis.screenshot as typeof shot;
  expect(kept()).toBe('png');
  chart.host.set([]);
  expect(kept()).toBeUndefined();
  expect(shot).toHaveBeenCalledTimes(1);
});

for (const [what, prepare] of [
  ['plain', (api: object) => api],
  ['frozen', Object.freeze],
] as const) {
  test(`a ${what} API shows what it has, and a copy of it does nothing either after the module left`, () => {
    const chart = new FakeChart();
    const add = vi.fn((by: number) => by);
    let reads = 0;
    const api = prepare({
      add,
      unit: 'bars',
      get double() {
        return ++reads && 2;
      },
    });
    chart.host.set([{ name: 'shown', attach: () => ({ api }) }]);
    const shown = chart.host.apis.shown as Counter & { unit: string; double: number };
    expect(Object.keys(shown)).toEqual(['add', 'unit', 'double']);
    expect('unit' in shown && !('other' in shown)).toBe(true);
    expect(reads).toBe(0);
    expect(JSON.stringify(shown)).toBe('{"unit":"bars","double":2}');
    expect(Object.getOwnPropertyDescriptor(shown, 'add')).toMatchObject({ value: shown.add, enumerable: true });
    expect(Object.getOwnPropertyDescriptor(shown, 'other')).toBeUndefined();
    expect(Object.getPrototypeOf(shown)).toBe(Object.prototype);
    const copy = { ...shown };
    const clone = Object.defineProperties({}, Object.getOwnPropertyDescriptors(shown)) as typeof shown;
    expect([copy.add(5), clone.add(6), clone.double]).toEqual([5, 6, 2]);
    chart.host.set([]);
    add.mockClear();
    expect([copy.add(5), clone.add(6), { ...shown }.add(7)]).toEqual([undefined, undefined, undefined]);
    expect(add).not.toHaveBeenCalled();
    expect(shown.unit).toBe('bars');
  });
}

test('asking whether an API has an own property runs no getter that it inherits', () => {
  const chart = new FakeChart();
  const price = vi.fn(() => {
    throw new Error('not loaded');
  });
  class Quote {
    unit = 'USD';
    get price(): number {
      return price();
    }
  }
  chart.host.set([{ name: 'quote', attach: () => ({ api: new Quote() }) }]);
  const shown = chart.host.apis.quote as Quote;
  expect([Object.hasOwn(shown, 'price'), Object.hasOwn(shown, 'unit')]).toEqual([false, true]);
  expect(price).not.toHaveBeenCalled();
  expect(() => shown.price).toThrow('not loaded');
});

test('an API that grows shows what is new', () => {
  const chart = new FakeChart();
  const lines: Record<string, () => string> = {};
  chart.host.set([{ name: 'lines', attach: () => ({ api: lines }) }]);
  const shown = chart.host.apis.lines as typeof lines;
  lines.first = () => 'first';
  expect([Object.keys(shown), shown.first!()]).toEqual([['first'], 'first']);
});

test('the page cannot redefine, delete or freeze what an API has or inherits, and is told so', () => {
  const chart = new FakeChart();
  const module = counter();
  chart.host.set([module]);
  const shown = chart.host.apis.counter as Counter;
  expect(() => Object.defineProperty(shown, 'add', { value: () => 0 })).toThrow(TypeError);
  expect(() => delete (shown as Partial<Counter>).add).toThrow(TypeError);
  expect(() => Object.freeze(shown)).toThrow(TypeError);
  expect(() => Object.setPrototypeOf(shown, { other: 1 })).toThrow(TypeError);
  expect([Object.keys(shown), shown.add(1)]).toEqual([['add'], 1]);
});

test('an API that is a function has guarded members too', () => {
  const chart = new FakeChart();
  const calls: string[] = [];
  function shoot(size: number) {
    calls.push(`shoot ${size}`);
    return size;
  }
  const api = Object.assign(shoot, { stop: () => void calls.push('stop') });
  chart.host.set([{ name: 'camera', attach: () => ({ api }) }]);
  const shown = chart.host.apis.camera as typeof api;
  expect(shown(3)).toBe(3);
  shown.stop();
  expect([Object.keys(shown), 'stop' in shown, shown.name, shown.length]).toEqual([['stop'], true, 'shoot', 1]);
  chart.host.set([]);
  expect(shown(4)).toBeUndefined();
  shown.stop();
  expect(calls).toEqual(['shoot 3', 'stop']);
});

test('a function that returns its API, and a property that has it, give the guarded one', () => {
  const chart = new FakeChart();
  const calls: string[] = [];
  class Chain {
    self = this;
    add(name: string) {
      calls.push(name);
      return this;
    }
  }
  chart.host.set([{ name: 'chain', attach: () => ({ api: new Chain() }) }]);
  const shown = chart.host.apis.chain as Chain;
  expect(shown.add('a').add('b')).toBe(shown);
  expect(shown.self).toBe(shown);
  chart.host.set([]);
  expect(shown.add('c')).toBeUndefined();
  expect(calls).toEqual(['a', 'b']);
});
