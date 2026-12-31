// scripts() on a chart without a browser: prices, a trader, a broker and a sandbox with faults, in any order.
import { beforeAll, expect, test } from 'vitest';
import { LayerData } from '../../../src/chart/layer-data.ts';
import { ActiveList } from '../../../src/indicators/active-list.ts';
import { Catalog } from '../../../src/indicators/catalog.ts';
import { showIndicators } from '../../../src/indicators/show.ts';
import type { KeyedIndicator } from '../../../src/indicators/stored-list.ts';
import { calendarOf } from '../../../src/run/calendar.ts';
import { scriptBar } from '../../../src/run/script-bar.ts';
import { walk, type RunnableProgram, type Walked } from '../../../src/run/walk.ts';
import { Series } from '../../../src/sandbox/series.ts';
import { createScripts } from '../../../src/scripts/create-scripts.ts';
import type { ScriptId, StoredScript } from '../../../src/scripts/types.ts';
import type { Bar, Interval, SymbolInfo } from '../../../src/types.ts';
import { bar } from '../../helpers/bars.ts';
import { element, fakeModule } from '../../helpers/fake-module.ts';
import { IndicatorChart } from '../../helpers/indicator-chart.ts';
import { numbers } from '../../helpers/numbers.ts';
import { BrowserTabs } from '../../helpers/scripts/browser-tabs.ts';
import { FakeFrames, type FakeFrame } from '../../helpers/scripts/fake-frame.ts';
import { fakeChannel } from '../../helpers/scripts/fake-port.ts';
import { compile, lineOf } from '../../helpers/scripts/program.ts';
import { stored } from '../../helpers/scripts/stored.ts';
import { FakeClock } from '../../helpers/fake-clock.ts';

const SEEDS = 100;
const STEPS = 150;
const LAG = 1000;
const FIRST_LINE = 1_000_000;

/** Its value has all bars up to now in it, and all else that a run is about. So a wrong one of these is another number. */
const codeOf = (name: string, version: number) => `const { script } = require('@candlespan/scripts/sdk')
exports.default = script({ plots: { value: { type: 'line' } }, start({ length }, { symbol, interval }) {
  let sum = ${version * 7 + name.charCodeAt(0)} + (symbol + interval).length * 1000
  return ({ close, volume, closed }) => ({ value: sum = sum * 0.9 + close * length + volume / 1000 + (closed ? 0.5 : 0) })
} })`;

const scriptOf = (name: string, version: number): StoredScript => ({
  ...stored({ source: null }),
  id: `script:${name}`,
  version,
  versionId: `${name}${version}`,
  name: `${name}${version}`,
  program: {
    format: 1,
    version,
    code: codeOf(name, version),
    definition: {
      inputs: {
        length: { type: 'integer', label: 'Length', default: 3, min: 1, max: 500 },
        color: { type: 'color', label: 'Color', default: '#3b82f6' },
      },
      pane: 'main',
      plots: { value: { type: 'line', color: 'color' } },
      history: 'all',
    },
  },
});

interface Market {
  readonly symbol: SymbolInfo;
  readonly interval: Interval;
  bars: readonly Bar[];
  complete: boolean;
}

const programs = new Map<string, RunnableProgram>();
/** A run of this program over bars of the Worker. */
function runOf(code: string, bars: Parameters<typeof walk>[1], start: Parameters<typeof walk>[2]): Walked {
  if (!programs.has(code)) {
    programs.set(code, compile(code));
  }
  return walk(programs.get(code)!, bars, start, FIRST_LINE);
}

const known = new WeakMap<readonly Bar[], Map<string, Float64Array>>();
/** What a run that knows nothing of any other one gives over these bars. */
function fresh(code: string, length: number, bars: readonly Bar[], { symbol, interval }: Market): Float64Array {
  const byRun = known.get(bars) ?? new Map<string, Float64Array>();
  known.set(bars, byRun);
  const key = `${length} ${code}`;
  const before = byRun.get(key);
  if (before) {
    return before;
  }
  const calendar = calendarOf(symbol.timezone, interval);
  const own = bars.map(({ time, open, high, low, close, volume, closed }, i) =>
    scriptBar(
      time,
      open,
      high,
      low,
      close,
      volume!,
      i < bars.length - 1 || closed === true,
      calendar(time, bars[i - 1]?.time ?? NaN),
    ),
  );
  const market = { symbol: symbol.name, tickSize: symbol.tickSize, timezone: symbol.timezone, interval };
  const walked = runOf(code, own, { inputs: { length }, market });
  if ('problem' in walked) {
    throw new Error(walked.problem.text);
  }
  const line = lineOf(walked);
  byRun.set(key, line);
  return line;
}

/** A Worker with our part and the program in it. It takes one step when the test says so. */
class Machine {
  isSilent = false;
  isEnded = false;
  /** The bars of the run that has begun, 0 for none. */
  running = 0;
  /** How many orders the test has looked at. */
  seen = 0;
  private isReady = false;
  private taken = 0;
  private readonly all = new Map<string, Series>();
  private answer = () => {};

  constructor(
    readonly number: number,
    readonly code: string,
    readonly says: FakeFrame['started'][number]['says'],
  ) {}

  /** False if it has nothing to do. */
  goOn(): boolean {
    const { says } = this;
    if (this.isSilent || this.isEnded) {
      return false;
    }
    if (!this.isReady) {
      this.isReady = true;
      says.ready();
      return true;
    }
    if (this.running) {
      this.running = 0;
      this.taken++;
      this.answer();
      return true;
    }
    const order = says.orders[this.taken];
    if (!order) {
      return false;
    }
    for (const name of order.gone) {
      this.all.delete(name);
    }
    const series = this.all.get(order.series) ?? new Series();
    if (series.length < order.from) {
      throw new Error('the Worker does not have these bars');
    }
    this.all.set(order.series, series);
    const bars = series.take(order);
    this.running = bars.length;
    says.begins(order.run);
    const walked = runOf(this.code, bars, order);
    if ('problem' in walked) {
      throw new Error(walked.problem.text);
    }
    this.answer = () => says.values(order.run, { value: lineOf(walked).slice(order.known) }, bars.length);
    return true;
  }

  throwError(): boolean {
    if (this.isSilent || this.isEnded || !this.running) {
      return false;
    }
    this.running = 0;
    this.says.problem(this.says.orders[this.taken++]!.run, {
      text: '{problem}',
      values: { problem: 'x is not defined' },
      line: 3,
    });
    return true;
  }
}

const found = { wrong: [] as string[], lost: [] as string[], forbidden: [] as string[], left: [] as string[] };
/** How often each kind of step was there, and what was looked at. */
const counts: Record<string, number> = {};
const count = (name: string) => (counts[name] = (counts[name] ?? 0) + 1);

/** All that waits only for promises has happened. Without a task of Node: 50,000 of them take seconds on a busy machine. */
async function settled(): Promise<void> {
  for (let i = 0; i < 25; i++) {
    await null;
  }
}

async function play(seed: number): Promise<void> {
  const pick = numbers(seed);
  const oneOf = <T>(list: readonly T[]) => list[pick(0, list.length - 1)]!;
  const clock = new FakeClock();
  const runs = seed % 4 ? 'price' : 'close';
  let pace = pick(2, 4);
  let step = 0;
  const note = (list: string[], what: string) => void list.push(`seed ${seed}, step ${step}: ${what}`);

  // The sandbox.
  const frames = new FakeFrames();
  const greeted = new Set<FakeFrame>();
  const dead = new Set<FakeFrame>();
  const machines = new Map<FakeFrame, Machine[]>();
  /** By code, over how many bars it was too slow. */
  const stopped = new Map<string, number>();
  const pressed = new Set<string>();
  const frame = () => frames.opened.find(({ there }) => there);
  const alive = () => {
    const now = frame();
    return now && !dead.has(now) ? machines.get(now)!.filter(({ isEnded }) => !isEnded) : [];
  };

  // The page.
  const versions: Record<string, number> = { A: 1, B: 1 };
  let [isHidden, blocked] = [false, [] as ScriptId[]];
  const scripts = createScripts(
    {
      sandbox: '/sandbox.html',
      runs,
      limits: { lag: LAG },
      onError() {},
      storage: { load: async () => Object.entries(versions).map(([name, version]) => scriptOf(name, version)) },
    },
    {
      time: () => 0,
      clock,
      page: { visible: () => !isHidden, onLeave: () => () => {} },
      openFrame: frames.open,
      channel: fakeChannel,
      openTab: new BrowserTabs().open,
    },
  );
  let entries: readonly KeyedIndicator[] = [];
  let list!: ActiveList;
  const chart = new IndicatorChart();
  chart.data = new LayerData(() => clock.now());
  const module = fakeModule('scripts', (host) => {
    const catalog = new Catalog(() => list?.refresh(), host.reportError);
    catalog.set([scripts]);
    const store = {
      get now() {
        return entries;
      },
      from: 'page' as const,
      opened: 0,
      set: (next: typeof entries = []) => void (entries = next),
    };
    list = new ActiveList([], store, undefined, catalog);
    const look = { isShown: () => true, actions: () => undefined, canRemove: () => true, remove() {}, reload() {} };
    const { end } = showIndicators(host, list, look, { clock, random: () => pick(0, 1000) / 1000 });
    return () => {
      catalog.destroy();
      end();
    };
  });

  // The market. `past`: the bars before each change, and when that came.
  const newBar = (time: number): Bar => ({ ...bar(time, pick(10, 99)), volume: pick(0, 900) });
  const markets = ['ACME', 'Banana'].flatMap((name) =>
    (['1m', '15m'] as const).map((interval): Market => ({
      symbol: { id: name, name, tickSize: 0.01, timezone: 'UTC', intervals: [] },
      interval,
      complete: pick(0, 3) > 0,
      bars: Array.from({ length: pick(2, 20) }, (_, i) => newBar(1000 + i)),
    })),
  );
  let market = markets[0]!;
  /** Of a run over these bars. */
  const newestOf = (bars: readonly Bar[]) => bars.length - (runs === 'price' || bars.at(-1)!.closed ? 1 : 2);
  let past: { readonly bars: readonly Bar[]; readonly until: number }[] = [];

  type Layers = ReturnType<IndicatorChart['frame']>[number]['layers'];
  let picture: Layers = [];
  let redraws = 0;
  const draw = () => {
    if (isHidden) {
      return;
    }
    redraws = chart.fake.redraws;
    picture = chart.frame(market).flatMap(({ layers }) => layers);
  };
  const change = (next: Partial<Pick<Market, 'bars' | 'complete'>>) => {
    past = [...past.filter(({ until }) => clock.now() - until < LAG), { bars: market.bars, until: clock.now() }];
    Object.assign(market, next);
    chart.data.changed();
    draw();
  };
  const go = (to: Market) => {
    market = to;
    past = [];
    chart.fake.update({ symbol: to.symbol.name, interval: to.interval });
    // The chart loads them again.
    change({ bars: [...to.bars] });
  };

  /** What stands on the screen now, also without a new frame. */
  const checkPicture = () => {
    const { bars, complete } = market;
    const last = bars.length - 1;
    for (const { lines, row } of picture) {
      const [, name, version, length] = /^([AB])(\d+) (\d+) · script$/.exec(row!.label) ?? [];
      if (!name) {
        return note(found.wrong, `the row says "${row!.label}"`);
      }
      const [values = []] = lines.map((line) => line.values);
      const isShown = values.some((value) => !Number.isNaN(value));
      if (isShown && blocked.includes(`script:${name}`)) {
        note(found.forbidden, `${name} is blocked and has values`);
      }
      if (isShown && !complete) {
        note(found.wrong, 'a value without all of history');
      }
      const code = codeOf(name, Number(version));
      const right = fresh(code, Number(length), bars, market);
      values.forEach((value, i) => {
        if (Number.isNaN(value) || value === right[i]) {
          return void (Number.isNaN(value) || count('values'));
        }
        // Only that of the newest bar of its run may be an older one, not for long, and with the same bars before it.
        const isOf = (old: ArrayLike<number>) => old[i] === value && old[i - 1] === right[i - 1];
        const was = past
          .filter((each) => i === newestOf(each.bars) && isOf(fresh(code, Number(length), each.bars, market)))
          .at(-1);
        const age = was ? clock.now() - was.until : Infinity;
        if (age >= LAG || (age >= 250 && i === last && !row!.values[0]!.late)) {
          note(found.wrong, `${value} and not ${right[i]} at bar ${i} of ${last}, ${age} ms old`);
        } else {
          count('late values');
        }
      });
      if (runs === 'close' && !bars[last]!.closed && !Number.isNaN(values[last] ?? NaN)) {
        note(found.wrong, 'a value at the open bar');
      }
      const text = row!.values[0]!.text;
      const at = values.map(Number.isNaN).lastIndexOf(false);
      const until = past.filter((each) => newestOf(each.bars) === at).at(-1)?.until ?? -Infinity;
      const isNow = at === newestOf(bars) || (runs === 'close' && clock.now() - until < LAG);
      if (text !== '–' && !(isNow && text === `$${values[at]}`)) {
        note(found.wrong, `the row says ${text}, and the line has ${values[at]} at bar ${at} of ${last}`);
      }
    }
  };

  const isBlocked = (code: string) => blocked.some((id) => code === codeOf(id.slice(-1), versions[id.slice(-1)]!));
  /** What the page has sent to its iframe. `byClock`: since a time has passed and nothing else was done. */
  const checkSandbox = (byClock = false) => {
    if (frames.opened.filter(({ there }) => there).length > 1) {
      note(found.forbidden, 'two iframes');
    }
    for (const each of frames.opened) {
      const its = machines.get(each) ?? [];
      machines.set(each, its);
      for (const { worker, code, says } of each.started.slice(its.length)) {
        its.push(new Machine(worker, code, says));
      }
      if (!each.there) {
        continue;
      }
      const running = its.filter(({ number }) => !each.ended.includes(number)).map(({ code }) => code);
      if (running.some(isBlocked)) {
        note(found.forbidden, 'the Worker of a blocked one goes on');
      }
      if (new Set(running).size < running.length) {
        note(found.forbidden, 'two Workers for one version');
      }
      for (const machine of its) {
        for (const { from, columns } of machine.says.orders.slice(machine.seen)) {
          count('runs');
          const { code } = machine;
          const bars = from + columns[0]!.length;
          if (pressed.delete(code)) {
            stopped.delete(code);
          }
          if (bars >= (stopped.get(code) ?? Infinity)) {
            note(found.forbidden, `it was too slow over ${stopped.get(code)} bars, and runs over ${bars}`);
          }
          if (isBlocked(code)) {
            note(found.forbidden, 'a blocked one runs');
          }
        }
        machine.seen = machine.says.orders.length;
        if (machine.isEnded || !each.ended.includes(machine.number)) {
          continue;
        }
        machine.isEnded = true;
        // Else it was not needed any more, and that is no fault of its.
        if (!byClock) {
          machine.running = 0;
        }
      }
    }
  };

  /** One thing that happens in the sandbox, or none. */
  const sandboxGoesOn = () => {
    const now = frame();
    if (!now || dead.has(now)) {
      return;
    }
    if (!greeted.has(now)) {
      if (pick(0, 2)) {
        return;
      }
      greeted.add(now);
      return now.hello();
    }
    for (const machine of machines.get(now) ?? []) {
      if (pick(1, 4) > pace) {
        continue;
      }
      if (!machine.isEnded) {
        machine.goOn();
      } else if (now.ended.includes(machine.number) && !confirmed.has(machine)) {
        confirmed.add(machine);
        if (machine.running) {
          stopped.set(machine.code, Math.min(machine.running, stopped.get(machine.code) ?? Infinity));
        }
        now.confirm(machine.number);
      }
    }
  };
  const confirmed = new Set<Machine>();

  const look = async () => {
    checkSandbox();
    await settled();
    if (chart.fake.redraws > redraws) {
      draw();
    }
    checkSandbox();
    if (!isHidden) {
      checkPicture();
    }
  };
  const pass = async (milliseconds: number, most = 250) => {
    for (let left = milliseconds; left > 0;) {
      const part = Math.min(left, pick(1, most));
      left -= part;
      clock.advance(part);
      checkSandbox(true);
      sandboxGoesOn();
      await look();
    }
  };

  /** False: there was nothing to do it with. */
  const steps: Record<string, () => unknown> = {
    'a price': () => {
      const last = market.bars.at(-1)!;
      if (last.closed) {
        return false;
      }
      const next = { ...last, close: pick(10, 99), volume: pick(0, 900), ...(!pick(0, 7) && { closed: true }) };
      change({ bars: [...market.bars.slice(0, -1), next] });
    },
    'a new bar': () => change({ bars: [...market.bars, newBar(market.bars.at(-1)!.time + 1)] }),
    'a corrected bar': () => {
      const at = pick(0, market.bars.length - 2);
      change({ bars: market.bars.map((each, i) => (i === at ? { ...each, close: pick(10, 99) } : each)) });
    },
    'older bars': () => {
      const { complete, bars } = market;
      // As after a reload of the chart.
      if (complete) {
        return (pick(0, 7) || change({ complete: false }), false);
      }
      const length = pick(1, 6);
      change({
        bars: [...Array.from({ length }, (_, i) => newBar(bars[0]!.time - length + i)), ...bars],
        complete: pick(0, 3) > 0,
      });
    },
    'another symbol or interval': () => go(oneOf(markets.filter((each) => each !== market))),
    'another input': () => {
      const item = oneOf(list.items);
      list.change(item.key, { length: (item.inputs.length as number) + pick(1, 3) });
    },
    'one more row': () =>
      list.entries.length < 4 && void list.add(`script:${oneOf(['A', 'B'])}`, { length: pick(1, 5) }),
    'one row less': () => list.entries.length > 1 && list.remove(oneOf(list.entries).key),
    'a Worker answers': () => alive().some((each) => each.goOn()),
    'a Worker throws': () => alive().some((each) => each.throwError()),
    'a Worker says nothing any more': () => {
      const machine = alive().find(({ isSilent }) => !isSilent);
      return machine && pick(0, 1) ? void (machine.isSilent = true) : false;
    },
    'the iframe dies': () => {
      const now = frame();
      if (!now || dead.has(now) || pick(0, 1)) {
        return false;
      }
      if (!greeted.has(now) || !pick(0, 3)) {
        dead.add(now);
      } else {
        now.remove();
      }
    },
    'blocked or not': () => {
      if (!blocked.length && pick(0, 5)) {
        return false;
      }
      const id: ScriptId = `script:${oneOf(['A', 'B'])}`;
      blocked = blocked.includes(id) ? blocked.filter((each) => each !== id) : [...blocked, id];
      scripts.update({ blocked });
    },
    'another limit': () => scripts.update({ limits: { lag: LAG, run: oneOf([300, 1000, 3000]) } }),
    'the same list again': () => scripts.reload(),
    'a new version': () => {
      versions[oneOf(['A', 'B'])]!++;
      scripts.reload();
    },
    'a press': () => {
      const rows = picture.map(({ row }) => row!).filter(({ actions }) => actions?.length);
      if (isHidden || !rows.length) {
        return false;
      }
      const row = oneOf(rows);
      const [, name, version] = /^([AB])(\d+)/.exec(row.label)!;
      const code = codeOf(name!, Number(version));
      pressed.add(code);
      stopped.delete(code);
      for (const each of [...machines.values()].flat()) {
        if (each.code === code && each.isEnded) {
          each.running = 0;
        }
      }
      row.actions![0]!.run(element('button'));
    },
    'hidden or seen': () => {
      if (!isHidden && pick(0, 2)) {
        return false;
      }
      isHidden = !isHidden;
      draw();
    },
  };
  const often = {
    'a price': 8,
    'a press': 8,
    'a new bar': 2,
    'a Worker answers': 2,
    'a Worker throws': 3,
    'older bars': 2,
    'blocked or not': 2,
  };
  const names = [
    ...Object.keys(steps),
    ...Object.entries(often).flatMap(([name, times]) => Array<string>(times).fill(name)),
  ];

  chart.fake.host.set([module]);
  list.add('script:A');
  await settled();
  go(market);
  for (step = 1; step <= STEPS; step++) {
    if (!pick(0, 3)) {
      count('time');
      await pass(pick(0, 1500));
      continue;
    }
    const name = oneOf(names);
    if (steps[name]!() !== false) {
      count(name);
    }
    await look();
    // Without the sandbox: what is on its way there waits for one of the steps.
    clock.advance(pick(0, 20));
    checkSandbox(true);
    await look();
  }

  isHidden = false;
  pace = 4;
  draw();
  await pass(20_000, 1000);
  for (const { row } of picture) {
    const says = row!.note?.text;
    const isExpected =
      says === undefined || says === 'at the last close'
        ? row!.values[0]!.text !== '–'
        : says !== 'calculating' && (says !== 'loading older bars' || !market.complete);
    if (!isExpected) {
      note(found.lost, `${row!.label}: ${row!.values[0]!.text} ${says}`);
    }
    if (!row!.label.startsWith(`${row!.label[0]}${versions[row!.label[0]!]} `)) {
      note(found.lost, `an old version: ${row!.label}`);
    }
  }
  if (picture.length !== list.entries.length) {
    note(found.lost, 'a row');
  }

  if (seed % 2) {
    chart.fake.host.set([]);
    // Longer than a Worker rests and then the iframe.
    for (let second = 0; second < 90; second++) {
      clock.advance(1000);
      checkSandbox(true);
      sandboxGoesOn();
      await settled();
    }
    // One that never said hello stays, because it still can.
    if (scripts.state.sandbox !== 'unavailable' && (frame() || clock.waiting)) {
      note(found.left, `without a chart: ${clock.waiting} timers, ${scripts.state.sandbox}`);
    }
  } else {
    // In the middle of a run, or while another iframe starts.
    if (seed % 4 === 0) {
      frame()?.remove();
    }
    steps['a new bar']!();
    clock.advance(5);
    chart.fake.host.set([]);
  }
  scripts.destroy();
  if (frame() || clock.waiting) {
    note(found.left, `destroyed: ${clock.waiting} timers`);
  }
}

beforeAll(async () => {
  for (let seed = 1; seed <= SEEDS; seed++) {
    await play(seed);
  }
});

test('every value at a closed bar is that of a fresh run of this script over the bars of now, and one at the open bar less than 1 s old', () => {
  expect(found.wrong.slice(0, 5)).toEqual([]);
  expect(counts.values).toBeGreaterThan(200_000);
  expect(counts['late values']).toBeGreaterThan(2000);
});

test('no run is lost: 20 s after the last step every row has values, a problem or a dash that says why', () => {
  expect(found.lost.slice(0, 5)).toEqual([]);
});

test('a stopped script runs only after a press. A blocked one never runs, and has no value. One iframe, one Worker for each version', () => {
  expect(found.forbidden.slice(0, 5)).toEqual([]);
  expect(counts.runs).toBeGreaterThan(1500);
});

test('without a chart the iframe goes after a while, and at the end there is no timer', () => {
  expect(found.left.slice(0, 5)).toEqual([]);
});

test('each kind of step was there 50 times', () => {
  expect(Object.entries(counts).filter(([, times]) => times < 50)).toEqual([]);
});
