import { expect, test } from 'vitest';
import { percentOf } from '../../../src/scale/relative.ts';
import type { Other } from '../../../src/scale/others.ts';
import { percent, scaleWith } from '../../../src/scale/percent.ts';
import { scaleInUse } from '../../../src/scale/scale-in-use.ts';
import { bar } from '../../helpers/bars.ts';
import { numbers } from '../../helpers/numbers.ts';
import { other } from '../../helpers/other-prices.ts';

function market(seed: number) {
  const random = numbers(seed);
  const price = () => random(1, 100_000) / 100;
  const length = random(2, 30);
  const from = random(0, length - 2);
  const others = Array.from({ length: random(0, 5) }, (_, i) => {
    const [begins, ends] = [random(-10, length - 1), random(1, length + 10)];
    const prices = Array.from({ length }, (_, at) => (at < begins || at > ends || random(0, 9) === 0 ? null : price()));
    return other(`S${i}`, prices, random(0, 1) === 0);
  });
  const bars = Array.from({ length }, (_, i) => bar(i, price()));
  return { bars, visible: { from, to: random(from, length - 1) }, others };
}
type Market = ReturnType<typeof market>;
const markets = Array.from({ length: 2000 }, (_, i) => market(i + 1));

const scaleOf = ({ others, ...market }: Market) =>
  scaleInUse({
    chosen: scaleWith({ labels: percent }, others),
    symbolName: 'MAIN',
    tickSize: 0.01,
    picked: null,
    held: null,
    ...market,
  });
const counting = ({ others }: Market, { factors }: ReturnType<typeof scaleOf>) =>
  others.filter(({ key }) => factors.has(key));

/** The seeds that break a rule. */
const broken = (rule: (market: Market, scale: ReturnType<typeof scaleOf>) => boolean) =>
  markets.flatMap((market, i) => (rule(market, scaleOf(market)) ? [] : i + 1));

test('at the base every symbol that counts is at 0 %', () => {
  const at0 = (market: Market, scale: ReturnType<typeof scaleOf>) => {
    const { time, close } = scale.base!;
    return counting(market, scale).every(
      (each) => Math.abs(percentOf(each.price(time)! * scale.factors.get(each.key)!, close)) < 1e-9,
    );
  };
  expect(broken(at0)).toEqual([]);
  expect(markets.filter((market) => scaleOf(market).factors.size > 1).length).toBeGreaterThan(200);
});

test('no earlier visible bar has a price of all that count', () => {
  const first = (market: Market, scale: ReturnType<typeof scaleOf>) => {
    const own = counting(market, scale);
    for (let i = market.visible.from; i < scale.base!.time; i++) {
      if (own.every((each) => each.price(i) !== null)) {
        return false;
      }
    }
    return true;
  };
  expect(broken(first)).toEqual([]);
});

test('one that does not count changes nothing', () => {
  const same = (market: Market, scale: ReturnType<typeof scaleOf>) => {
    const without = (gone: Other) => scaleOf({ ...market, others: market.others.filter((each) => each !== gone) });
    const idle = market.others.filter(({ key }) => !scale.factors.has(key));
    return idle.every((gone) => {
      const { base, factors } = without(gone);
      return base!.time === scale.base!.time && String([...factors.values()]) === String([...scale.factors.values()]);
    });
  };
  expect(broken(same)).toEqual([]);
});

test('a new last price moves no base', () => {
  const still = (market: Market, { base }: ReturnType<typeof scaleOf>) => {
    const last = market.bars.length - 1;
    if (base!.time === last) {
      return true;
    }
    const bars = [...market.bars.slice(0, last), bar(last, 77.7)];
    const next = scaleOf({ ...market, bars }).base!;
    return next.time === base!.time && next.close === base!.close;
  };
  expect(broken(still)).toEqual([]);
});
