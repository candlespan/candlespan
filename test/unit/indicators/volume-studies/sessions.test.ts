import { expect, test, vi } from 'vitest';
import { volumeStudies, type Profile } from '../../../../src/indicators/volume-studies.ts';
import type { Bar } from '../../../../src/types.ts';
import { numbers } from '../../../helpers/numbers.ts';
import { slowRows } from '../../../helpers/slow-profile.ts';
import { at, StudiesChart } from '../../../helpers/studies-chart.ts';

const HOUR = 3_600_000;
const DAY = 24 * HOUR;
const [MONDAY, TUESDAY, WEDNESDAY] = [5, 6, 7].map((day) => Date.UTC(2026, 0, day)) as [number, number, number];

const sessions = () => new StudiesChart(volumeStudies({ controls: false, initial: [{ id: 'sessions' }] }));
const profilesOf = (chart: StudiesChart, place = 0) => chart.profiles(place);
const days = (chart: StudiesChart) => profilesOf(chart).map(({ from, to, total }) => [from, to, total]);

const sixHours = [MONDAY, TUESDAY, WEDNESDAY].flatMap((day, i) =>
  [0, 1, 2, 3].map((part) => at(day + part * 6 * HOUR, 10, 12, i + 1)),
);

test('each trading day that touches the view has a profile of all its bars', () => {
  const chart = sessions();
  chart.frame(sixHours, { from: 2, to: 5, interval: '6h' });
  expect(days(chart)).toEqual([
    [MONDAY, MONDAY + 18 * HOUR, 4],
    [TUESDAY, TUESDAY + 18 * HOUR, 8],
  ]);
  expect(profilesOf(chart).map(({ open }) => open)).toEqual([false, false]);
});

test('the evening before belongs to the day of the exchange, and a holiday has none', () => {
  const chart = sessions();
  const hours = {
    week: { mon: ['18:00-17:00'], tue: ['18:00-17:00'], wed: ['18:00-17:00'] },
    exceptions: { '2026-01-06': [] },
  } as const;
  const sunday = MONDAY - 6 * HOUR;
  const bars = [
    at(sunday, 1, 1, 1),
    at(MONDAY + 10 * HOUR, 1, 1, 2),
    at(TUESDAY + 18 * HOUR, 1, 1, 4),
    at(WEDNESDAY + 9 * HOUR, 1, 1, 8),
  ];
  chart.frame(bars, { interval: '1h', symbol: { hours: hours as never } });
  expect(days(chart)).toEqual([
    [sunday, MONDAY + 10 * HOUR, 3],
    [TUESDAY + 18 * HOUR, WEDNESDAY + 9 * HOUR, 12],
  ]);
});

test('a day whose start is not loaded is left out until it is, and the start of all history counts as one', () => {
  const chart = sessions();
  const part = sixHours.slice(2);
  const [shown] = chart.frame(part, { interval: '6h', complete: false });
  expect(days(chart).map(([from]) => from)).toEqual([TUESDAY, WEDNESDAY]);
  expect(shown!.history).toBeGreaterThanOrEqual(4);
  chart.frame(part, { interval: '6h', complete: true });
  expect(days(chart)[0]).toEqual([MONDAY + 12 * HOUR, MONDAY + 18 * HOUR, 2]);
  chart.frame(sixHours, { interval: '6h', from: 3, complete: false });
  expect(days(chart)[0]).toEqual([MONDAY, MONDAY + 18 * HOUR, 4]);
});

test('the rows stay within their day, and the legend has the day under the crosshair', () => {
  const chart = sessions();
  const bars = [...sixHours.slice(0, 4), ...sixHours.slice(4, 8).map((bar) => ({ ...bar, high: 20, low: 20 }))];
  const [shown] = chart.frame(bars, { interval: '6h' });
  // Four bars of 10 pixels each.
  const [first, second] = [
    shown!.boxes.filter(({ x, width }) => x + width <= 40),
    shown!.boxes.filter(({ x }) => x >= 40),
  ];
  expect([first.length + second.length, Math.min(...second.map(({ x }) => x))]).toEqual([shown!.boxes.length, 40]);
  expect(shown!.texts?.[0]).toBe('POC $20');
  const layer = chart.fake.host.panes[0]!.layers[0]!;
  expect(layer.legend!(1)?.values[0]?.text).toBe('POC $11');
});

test('from a day on there are none, and the row says why', () => {
  const chart = sessions();
  expect(chart.frame([at(MONDAY, 1, 2, 3)], { interval: '1D' })[0]).toMatchObject({
    boxes: [],
    note: 'for intervals below a day',
    history: 0,
  });
  expect(profilesOf(chart)).toEqual([]);
});

test('100,000 bars: another last one and a corrected one count, and a picture of the same bars counts nothing', () => {
  const chart = new StudiesChart(volumeStudies({ controls: false }));
  const bars = Array.from({ length: 100_000 }, (_, i) => at(i * 60_000, 10, 10, 1));
  const total = (given: readonly Bar[]) => {
    chart.frame(given);
    return profilesOf(chart)[0]!.total;
  };
  const last = [...bars.slice(0, -1), { ...bars.at(-1)!, volume: 3 }];
  expect([total(bars), total(last)]).toEqual([100_000, 100_002]);
  const before = profilesOf(chart)[0];
  expect([total([...last]), profilesOf(chart)[0] === before]).toEqual([100_002, true]);
  expect(total(last.map((bar, i) => (i === 50 ? { ...bar, volume: 2 } : bar)))).toBe(100_003);
});

test('by chance: whatever happens to the bars, each profile is that of a slow count', () => {
  const next = numbers(17);
  const whole = (most: number) => next(0, most - 1);
  const chart = new StudiesChart(volumeStudies({ controls: false, initial: [{ id: 'visible' }, { id: 'sessions' }] }));
  const STEP = HOUR;
  const barAt = (time: number) => {
    const low = 100 + whole(200);
    return at(time, low, low + (whole(4) ? whole(40) : 0), whole(9) ? whole(1000) : undefined);
  };
  // Every fifth hour is missing or so, and once a whole day.
  const between = (from: number, to: number) => {
    const bars: Bar[] = [];
    for (let time = from; time < to; time += STEP) {
      if (whole(5) && Math.floor(time / DAY) % 6) {
        bars.push(barAt(time));
      }
    }
    return bars;
  };
  const start = MONDAY + 7 * HOUR;
  let bars: readonly Bar[] = between(start, start + 9 * DAY);
  const check = ({ from, to, rows, total, covered, bars: count }: Profile) => {
    const own = bars.filter(({ time }) => time >= from && time <= to);
    const slow = slowRows(own, 1, 48);
    expect(rows).toHaveLength(slow.length);
    rows.forEach(({ volume }, i) => expect(volume).toBeCloseTo(slow[i]!, 6));
    expect([count, covered]).toEqual([own.length, own.filter(({ volume }) => volume !== undefined).length]);
    expect(total).toBeCloseTo(
      own.reduce((sum, { volume = 0 }) => sum + volume, 0),
      6,
    );
  };
  for (let run = 0; run < 250; run++) {
    const last = bars.at(-1)!;
    const what = whole(5);
    if (what === 0) {
      bars = [...bars.slice(0, -1), barAt(last.time)];
    }
    if (what === 1) {
      bars = [...bars, barAt(last.time + STEP * (1 + whole(3)))];
    }
    if (what === 2) {
      bars = [...between(bars[0]!.time - whole(30) * STEP, bars[0]!.time), ...bars];
    }
    if (what === 3) {
      bars = bars.map((bar, i) => (i === (run * 7) % bars.length ? barAt(bar.time) : bar));
    }
    const from = whole(bars.length);
    const to = from + whole(Math.min(80, bars.length - from));
    chart.frame(bars, { from, to, interval: '1h' });
    const [visible, byDay] = [profilesOf(chart), profilesOf(chart, 1)];
    expect(visible.map((each) => [each.from, each.to])).toEqual([[bars[from]!.time, bars[to]!.time]]);
    const dayOf = (time: number) => Math.floor(time / DAY);
    const wanted = [...new Set(bars.slice(from, to + 1).map(({ time }) => dayOf(time)))];
    expect(byDay.map((each) => dayOf(each.from))).toEqual(wanted);
    for (const each of [...visible, ...byDay]) {
      check(each);
    }
    for (const each of byDay) {
      expect(each.bars).toBe(bars.filter(({ time }) => dayOf(time) === dayOf(each.from)).length);
    }
  }
});

test('a picture of the same bars is no news for the page', async () => {
  const chart = sessions();
  const heard = vi.fn<() => void>();
  chart.api.watchValues(chart.api.active[0]!, heard);
  const tell = () => new Promise((resolve) => setTimeout(resolve, 5));
  chart.frame(sixHours, { interval: '6h', from: 1 });
  await tell();
  chart.frame(sixHours, { interval: '6h', from: 2 });
  await tell();
  expect(heard).toHaveBeenCalledTimes(2);
});
