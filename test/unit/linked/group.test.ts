import { expect, test } from 'vitest';
import { PageReports } from '../../../src/chart/page-reports.ts';
import { Group, type LinkedSettings, type Member } from '../../../src/linked/group.ts';
import type { ChartState, Interval } from '../../../src/types.ts';
import { numbers } from '../../helpers/numbers.ts';

interface Chart {
  at: Pick<ChartState, 'symbol' | 'interval'>;
  own: { links: LinkedSettings; framed: boolean; active: boolean };
  member: Member;
}

/** Charts whose pages write down what the state of all of them is when they hear of a change. */
function setup() {
  const reports = new PageReports();
  const group = new Group();
  const charts: Chart[] = [];
  const heard: string[] = [];
  const answers = new Map<string, () => void>();
  const now = () => charts.map(({ at }) => `${at.symbol} ${at.interval}`).join(', ');
  const tell = () => void heard.push(`active ${group.active?.state().symbol}`);
  function add(name: string, symbol: string, interval: Interval, links: Partial<LinkedSettings> = {}): Chart {
    const at = { symbol, interval };
    const own = { links: { symbol: true, interval: false, crosshair: true, ...links }, framed: false, active: false };
    const member: Member = {
      state: () => ({ ...at }) as ChartState,
      links: () => own.links,
      update(changes) {
        const before = JSON.stringify(at);
        Object.assign(at, changes);
        if (JSON.stringify(at) === before) {
          return;
        }
        reports.hold(() => {
          group.changed(member);
          reports.tell(member, () => {
            heard.push(`${name}: ${now()}`);
            answers.get(name)?.();
          });
        });
      },
      isTelling: () => reports.isTelling,
      hold: (run) => reports.hold(run),
      tell: () => reports.tell(tell, tell),
      show: (isActive, framed) => void Object.assign(own, { active: isActive, framed }),
    };
    const chart = { at, own, member };
    charts.push(chart);
    group.changed(member);
    group.join(member);
    return chart;
  }
  return { group, add, charts, heard, now, answers };
}

test('a new symbol goes to all linked charts, and every page hears only of the end', () => {
  const { group, add, heard, now } = setup();
  const [a] = [add('a', 'ACME', '1m'), add('b', 'ACME', '1h'), add('c', 'OTHER', '1D', { symbol: false })];
  heard.length = 0;
  a!.member.update({ symbol: 'NEW', interval: '5m' });
  expect(now()).toBe('NEW 5m, NEW 1h, OTHER 1D');
  expect(heard).toEqual(
    ['active NEW', `a: ${now()}`, `b: ${now()}`].sort((x, y) => heard.indexOf(x) - heard.indexOf(y)),
  );
  expect(heard).toHaveLength(3);
  group.set({ symbol: 'LIST' });
  expect(now()).toBe('LIST 5m, LIST 1h, OTHER 1D');
});

test('two pages that put back a name of their own do not answer each other for ever', () => {
  const { add, answers, heard } = setup();
  const [a, b] = [add('a', 'ACME', '1m'), add('b', 'ACME', '1h')];
  answers.set('a', () => a.member.update({ symbol: 'A' }));
  answers.set('b', () => b.member.update({ symbol: 'B' }));
  heard.length = 0;
  a.member.update({ symbol: 'NEW' });
  expect(heard.length).toBeLessThan(20);
});

test('one that comes in takes the symbol of the others, also after they are gone', () => {
  const { group, add, now } = setup();
  const a = add('a', 'ACME', '1m');
  a.member.update({ symbol: 'NEW' });
  group.leave(a.member);
  expect(group.active).toBe(null);
  const b = add('b', 'ACME', '1h');
  expect(now()).toBe('NEW 1m, NEW 1h');
  expect(group.active).toBe(b.member);
  // What it has taken is no change of its own that it would tell.
  add('c', 'ACME', '1D');
  b.member.update({ interval: '4h' });
  expect(now()).toBe('NEW 1m, NEW 4h, NEW 1D');
});

test('a link that is turned on follows, and one that is turned off keeps what it has', () => {
  const { group, add, now } = setup();
  const [a, b] = [add('a', 'ACME', '1m', { interval: true }), add('b', 'OTHER', '1h', { symbol: false })];
  b.own.links = { ...b.own.links, symbol: true, interval: true };
  group.follow(b.member);
  expect(now()).toBe('ACME 1m, ACME 1m');
  a.own.links = { ...a.own.links, symbol: false };
  group.follow(a.member);
  b.member.update({ symbol: 'NEW', interval: '5m' });
  expect(now()).toBe('ACME 5m, NEW 5m');
});

test('the active chart: the first one, the one in use, and the next one when it goes. A frame only among several', () => {
  const { group, add, charts } = setup();
  const shown = () => charts.map(({ own }) => `${own.active}/${own.framed}`);
  const a = add('a', 'ACME', '1m');
  expect(shown()).toEqual(['true/false']);
  const b = add('b', 'ACME', '1h');
  expect(shown()).toEqual(['true/true', 'false/false']);
  group.use(b.member);
  expect(shown()).toEqual(['false/false', 'true/true']);
  group.leave(b.member);
  expect(group.active).toBe(a.member);
  expect(shown()[0]).toBe('true/false');
});

test('of keys, presses and choices of a page in any order the last one that was a use counts, however late it is known', () => {
  for (let seed = 1; seed <= 200; seed++) {
    const random = numbers(seed * 7_919);
    const { group, add } = setup();
    const members = ['A', 'B', 'C'].map((name) => add(name, name, '1D', { symbol: false }).member);
    let last = members[0]!;
    let late: (() => void)[] = [];
    for (let i = 0; i < 12; i++) {
      const member = members[random(0, 2)]!;
      const what = random(0, 3);
      // Three of four are a use, and a key says so only later.
      if (what) {
        last = member;
      }
      if (what === 1) {
        group.use(member);
      } else if (what === 2) {
        group.beginUse(member)();
      } else {
        const use = group.beginUse(member);
        if (what) {
          late.push(use);
        }
      }
      if (random(0, 3)) {
        continue;
      }
      for (const use of late) {
        use();
      }
      late = [];
      expect(group.active?.state().symbol, `seed ${seed}, step ${i}`).toBe(last.state().symbol);
    }
  }
});
