import { expect, test } from 'vitest';
import { ActiveList } from '../../../src/indicators/active-list.ts';
import { defineIndicator, ema, macd, rsi, sma, type ActiveIndicator } from '../../../src/indicators.ts';
import { readActive, type KeyedIndicator } from '../../../src/indicators/stored-list.ts';
import { createUndo } from '../../../src/undo.ts';
import { showIndicatorsUndo } from '../../../src/indicators/undo-row.ts';
import { language } from '../../../src/i18n.ts';
import { pl } from '../../helpers/pl.ts';
import type { Layer, ModuleChart } from '../../../src/module-types.ts';
import { FakeClock } from '../../helpers/fake-clock.ts';
import { element } from '../../helpers/fake-module.ts';
import { IndicatorChart } from '../../helpers/indicator-chart.ts';

const INITIAL = [{ id: 'sma' }, { id: 'rsi' }, { id: 'vwap' }].map((entry, i) => ({ ...entry, key: String(i) }));

function rowOf(initial: ActiveIndicator[] = INITIAL) {
  const page = readActive(initial) as readonly KeyedIndicator[];
  let own: readonly KeyedIndicator[] | undefined;
  const store = {
    get now() {
      return own ?? page;
    },
    get from() {
      return own ? ('layout' as const) : ('page' as const);
    },
    opened: 0,
    set: (active?: readonly KeyedIndicator[]) => void (own = active),
  };
  const list = new ActiveList([sma, ema, rsi, macd], store);
  list.show();
  const undo = createUndo(list, store);
  const on = { is: true, undone: 0 };
  const clock = new FakeClock();
  let refresh = () => {};
  let end = () => {};
  const row = {
    name: 'row',
    attach(chart: ModuleChart) {
      ({ show: refresh, end } = showIndicatorsUndo(
        chart,
        list,
        undo,
        { isOn: () => on.is, undo: () => void on.undone++ },
        clock,
      ));
    },
  };
  const { host } = new IndicatorChart(row).fake;
  const layers = (): readonly Layer[] => host.panes[0]!.layers;
  return {
    list,
    undo,
    on,
    host,
    row,
    layers,
    clock,
    refresh: () => refresh(),
    end: () => end(),
    shown: () => layers().map((layer) => layer.legend!(0)!),
  };
}

test('the row, and who has it', () => {
  const { undo, on, refresh, shown } = rowOf();
  expect(shown()).toEqual([]);
  undo.remove('1');
  expect(shown()).toMatchObject([
    { label: 'RSI 14 removed', always: true, values: [], actions: [{ icon: 'undo', label: 'Undo' }] },
  ]);
  shown()[0]!.actions![0]!.run(element('button'));
  expect(on.undone).toBe(1);
  on.is = false;
  refresh();
  expect(shown()).toEqual([]);
  on.is = true;
  refresh();
  expect(shown()).toHaveLength(1);
  undo.undo();
  expect(shown()).toEqual([]);
});

test('it goes after 10 seconds, and nothing but another removal brings it back', () => {
  const { list, undo, on, clock, refresh, shown, end } = rowOf();
  undo.remove('0');
  clock.advance(9_000);
  undo.remove('1');
  // The time of the one before does not count for this one.
  clock.advance(9_999);
  expect(shown()).toMatchObject([{ label: 'RSI 14 removed' }]);
  clock.advance(1);
  expect([shown(), clock.waiting]).toEqual([[], 0]);
  list.setAvailable([sma]);
  on.is = false;
  refresh();
  on.is = true;
  refresh();
  expect(shown()).toEqual([]);
  // For the button of a page.
  expect(undo.last).toMatchObject({ is: 'removed' });
  undo.remove('2');
  expect(shown()).toHaveLength(1);
  end();
  expect(clock.waiting).toBe(0);
});

test('while the mouse or the focus is on it, it stays', () => {
  const { undo, clock, shown } = rowOf();
  undo.remove('0');
  shown()[0]!.onHeld!(true);
  clock.advance(60_000);
  expect(shown()).toHaveLength(1);
  shown()[0]!.onHeld!(false);
  clock.advance(2000);
  expect([shown(), clock.waiting]).toEqual([[], 0]);
});

test('held, and what can be shown changes: it is still held', () => {
  const { list, undo, clock, on, refresh, shown } = rowOf();
  undo.remove('0');
  shown()[0]!.onHeld!(true);
  list.setAvailable([sma]);
  refresh();
  clock.advance(60_000);
  expect(shown()).toHaveLength(1);
  on.is = false;
  refresh();
  clock.advance(2000);
  expect(clock.waiting).toBe(0);
});

test('taken back or changed: no timer is left', () => {
  const { undo, clock } = rowOf();
  undo.remove('1');
  undo.undo();
  expect(clock.waiting).toBe(0);
});

test('in Polish, also when the language changes meanwhile', () => {
  const { undo, host, row, shown } = rowOf();
  undo.remove('1');
  host.set([language(pl), row]);
  expect(shown()).toMatchObject([{ label: 'Usunięto RSI 14', actions: [{ label: 'Cofnij' }] }]);
});

test('a second removal is another layer, and a change of what can be shown is not', () => {
  const { list, undo, layers } = rowOf();
  undo.remove('0');
  const [first] = layers();
  list.setAvailable([sma]);
  expect(layers()).toEqual([first]);
  undo.remove('1');
  expect(layers()).toHaveLength(1);
  expect(layers()[0]).not.toBe(first);
});

test('`validate` changes what can be added while another one is added: the removal before cannot be taken back over it', () => {
  const { list, undo, shown } = rowOf();
  let calls = 0; // when it is defined, when it is added, and while the list is read
  const checked: typeof ema = defineIndicator({
    ...ema,
    validate() {
      if (++calls === 3) {
        list.setAvailable([sma, rsi, checked]);
      }
      return null;
    },
  });
  list.setAvailable([sma, rsi, checked]);
  undo.remove('0');
  list.add('ema');
  expect([undo.last, shown()]).toEqual([null, []]);
});

test('the name of one that waited, and a reset', () => {
  const { undo, shown } = rowOf([...INITIAL, { id: 'sma', key: 'x', inputs: { length: 0 } }]);
  undo.remove('2');
  expect(shown()[0]!.label).toBe('vwap removed');
  undo.remove('x');
  expect(shown()[0]!.label).toBe('SMA removed');
  undo.reset();
  expect(shown()[0]!.label).toBe('Indicators are the default ones');
});
