import { describe, expect, test } from 'vitest';
import { Lateness, type Look } from '../../../src/indicators/lateness.ts';
import { numbers } from '../../helpers/numbers.ts';

/** Every price is there at 0. */
function inTime(lag = 1000): Lateness {
  const lateness = new Lateness(lag);
  lateness.behind(null, 0, true);
  return lateness;
}

const looks = (lateness: Lateness, times: number[]) => times.map((now) => lateness.look(now));

/** A price at each of these times, answered `after` milliseconds later. */
function answered(lateness: Lateness, since: number[], after: number): void {
  for (const price of since) {
    lateness.behind(price, price, false);
    lateness.behind(null, price + after, true);
  }
}

describe('by age', () => {
  test('full below 250 ms, then late, and a dash from lag on', () => {
    const lateness = inTime();
    lateness.behind(0, 0, false);
    expect(looks(lateness, [0, 249, 250, 999, 1000])).toEqual(['full', 'full', 'late', 'late', 'none']);
    expect([0, 250, 1000].map((now) => lateness.next(now))).toEqual([250, 750, null]);
  });

  test('a lag of 100, of 250 and of 0: never late by age', () => {
    for (const lag of [100, 250]) {
      const lateness = inTime(lag);
      lateness.behind(0, 0, false);
      expect(looks(lateness, [lag - 1, lag])).toEqual(['full', 'none']);
      expect(lateness.next(0)).toBe(lag);
    }
    const never = inTime(0);
    expect(never.look(0)).toBe('full');
    never.behind(0, 0, false);
    expect(never.look(0)).toBe('none');
  });
});

describe('it does not flicker', () => {
  test('late once: it stays so for 2 s after the answer', () => {
    const lateness = inTime();
    answered(lateness, [0], 400);
    expect(looks(lateness, [400, 2399, 2400])).toEqual(['late', 'late', 'full']);
    expect(lateness.next(400)).toBe(2000);
    // This answer comes in the moment in which it would be late.
    answered(lateness, [3000], 250);
    expect(lateness.look(3250)).toBe('late');
  });

  test('... also while prices go on and each is answered within 100 ms', () => {
    const lateness = inTime();
    answered(lateness, [0], 400);
    for (let price = 500; price < 2300; price += 200) {
      answered(lateness, [price], 100);
      expect(lateness.look(price + 100)).toBe('late');
    }
    lateness.behind(2300, 2300, false);
    expect(looks(lateness, [2399, 2400])).toEqual(['late', 'full']);
  });

  test('... and late again at 2300 starts the 2 s anew', () => {
    const lateness = inTime();
    answered(lateness, [0], 400);
    answered(lateness, [2050], 300);
    expect(looks(lateness, [2400, 4349, 4350])).toEqual(['late', 'late', 'full']);
  });

  test('a lag of 100: a dash is not in time, so the 2 s begin after it', () => {
    const lateness = inTime(100);
    answered(lateness, [0], 200);
    answered(lateness, [2050], 200);
    expect(looks(lateness, [2250, 4249, 4250])).toEqual(['late', 'late', 'full']);
  });

  test('the old price again: full, unless it was late in the last 2 s', () => {
    const lateness = inTime();
    lateness.behind(0, 0, false);
    lateness.behind(null, 200, false);
    expect(lateness.look(200)).toBe('full');
    lateness.behind(300, 300, false);
    lateness.behind(null, 600, false);
    expect(looks(lateness, [600, 2599, 2600])).toEqual(['late', 'late', 'full']);
  });
});

describe('a dash that stays', () => {
  test('three dashes within 10 s: the third stays', () => {
    const lateness = inTime();
    lateness.behind(0, 0, false);
    expect(lateness.look(1000)).toBe('none');
    lateness.behind(null, 1100, true);
    lateness.behind(2000, 2000, false);
    expect(lateness.look(3000)).toBe('none');
    lateness.behind(null, 3100, true);
    lateness.behind(4000, 4000, false);
    expect(looks(lateness, [4999, 5000])).toEqual(['late', 'too slow']);
    lateness.behind(null, 5100, true);
    expect(looks(lateness, [5100, 7099, 7100])).toEqual(['too slow', 'too slow', 'full']);
  });

  test('... and once it was in time for 2 s, a price is late by its age again', () => {
    const lateness = inTime();
    answered(lateness, [0, 2000, 4000], 1100);
    lateness.behind(6850, 6850, false);
    expect(looks(lateness, [7099, 7100])).toEqual(['too slow', 'late']);
    lateness.behind(null, 7200, true);
    expect(lateness.look(7200)).toBe('late');
  });

  test('... also if each answer comes in the moment of its dash', () => {
    const lateness = inTime();
    answered(lateness, [0, 2000, 4000], 1000);
    expect(lateness.look(5000)).toBe('too slow');
  });

  test('the third 10.6 s after the first does not', () => {
    const lateness = inTime();
    answered(lateness, [0, 2000], 1100);
    lateness.behind(10600, 10600, false);
    expect(lateness.look(11600)).toBe('none');
    // Only the last 10 s count, however many there were before.
    lateness.behind(null, 11700, true);
    lateness.behind(12600, 12600, false);
    expect(lateness.look(13600)).toBe('none');
    lateness.behind(null, 13700, true);
    lateness.behind(20600, 20600, false);
    expect(lateness.look(21600)).toBe('too slow');
  });

  test('a price that is asked about twice makes one dash', () => {
    const lateness = inTime();
    for (const now of [0, 500, 1100, 1200, 1300]) {
      lateness.behind(0, now, false);
    }
    expect(lateness.look(1300)).toBe('none');
  });

  test('a study that takes 5 s', () => {
    const lateness = inTime();
    lateness.behind(0, 0, false);
    lateness.behind(100, 5000, true);
    expect(lateness.look(5000)).toBe('none');
    lateness.behind(5100, 10000, true);
    expect(lateness.look(10000)).toBe('too slow');
  });

  test('a study that takes 8 s: never three in 10 s, and still too slow', () => {
    const lateness = inTime();
    lateness.behind(0, 0, false);
    lateness.behind(100, 8000, true);
    expect(lateness.look(8000)).toBe('none');
    lateness.behind(8100, 16000, true);
    expect(lateness.look(16000)).toBe('too slow');
    lateness.behind(null, 16300, true);
    expect(looks(lateness, [18299, 18300])).toEqual(['too slow', 'full']);
  });

  test('... and too slow as long as it is not in time for 2 s', () => {
    const lateness = inTime();
    lateness.behind(0, 0, false);
    lateness.behind(100, 8000, true);
    lateness.behind(8100, 16000, true);
    lateness.behind(null, 16300, true);
    lateness.behind(17500, 17500, false);
    expect(looks(lateness, [17750, 18300, 18500])).toEqual(['too slow', 'too slow', 'too slow']);
    lateness.behind(null, 18600, true);
    expect(looks(lateness, [20599, 20600])).toEqual(['too slow', 'full']);
  });

  test('... unless an answer in between was shown: then the 10 s begin anew', () => {
    const lateness = inTime();
    lateness.behind(0, 0, false);
    lateness.behind(7500, 8000, true);
    expect(lateness.look(8000)).toBe('late');
    lateness.behind(8100, 16000, true);
    expect(lateness.look(16000)).toBe('none');
  });

  test('one that never answers: a dash, for an hour', () => {
    const lateness = inTime();
    lateness.behind(0, 0, false);
    expect(looks(lateness, [1000, 11000, 3_600_000])).toEqual(['none', 'none', 'none']);
    expect(lateness.next(1000)).toBeNull();
    lateness.behind(500, 20000, false);
    expect(lateness.look(20000)).toBe('none');
  });
});

describe('nothing of before', () => {
  test('after a minute without frames: a dash in the first frame, and the next answer in full at once', () => {
    const lateness = inTime();
    answered(lateness, [0, 2000, 4000], 1100);
    lateness.restart();
    lateness.behind(0, 60000, false);
    expect(lateness.look(60000)).toBe('none');
    lateness.behind(null, 60300, true);
    expect(lateness.look(60300)).toBe('full');
    // That answer ended it: from now on a late one is remembered again.
    answered(lateness, [61000], 400);
    expect(lateness.look(61400)).toBe('late');
  });

  test('... also when that price came before the restart and nobody names it again', () => {
    const lateness = inTime();
    lateness.behind(100, 100, false);
    lateness.restart();
    expect(looks(lateness, [349, 350, 1100, 60000])).toEqual(['full', 'late', 'none', 'none']);
    expect(lateness.next(100)).toBe(250);
    lateness.behind(100, 60000, false);
    expect(lateness.look(60000)).toBe('none');
    lateness.behind(null, 60300, true);
    expect(lateness.look(60300)).toBe('full');
  });

  test('another symbol while the value is late or a dash: the next answer counts alone', () => {
    const slow = inTime();
    answered(slow, [0, 2000, 4000], 1100);
    slow.restart();
    expect(slow.look(5200)).toBe('full');
    slow.behind(null, 5300, true);
    expect(slow.look(5300)).toBe('full');

    const silent = inTime();
    silent.behind(0, 0, false);
    silent.restart();
    silent.behind(10000, 12000, true);
    expect(silent.look(12000)).toBe('none');
    silent.behind(12100, 13500, true);
    expect(silent.look(13500)).toBe('none');
  });

  test('until the first answer the look goes by age alone', () => {
    const lateness = new Lateness(1000);
    for (const since of [0, 2000, 4000]) {
      lateness.behind(since, since, false);
      expect(looks(lateness, [since, since + 250, since + 1000])).toEqual(['full', 'late', 'none']);
      lateness.behind(null, since + 1100, false);
      expect(lateness.look(since + 1100)).toBe('full');
    }
  });

  test('the first answer of all is in full, also after 3 s', () => {
    const lateness = new Lateness(1000);
    lateness.behind(null, 3000, true);
    expect(lateness.look(3000)).toBe('full');
    expect(lateness.next(3000)).toBeNull();
  });

  test('the first answer that lacks a price for 1.2 s is a dash', () => {
    const lateness = new Lateness(1000);
    lateness.behind(1800, 3000, true);
    expect(lateness.look(3000)).toBe('none');
    lateness.behind(null, 3100, true);
    expect(looks(lateness, [3100, 5100])).toEqual(['late', 'full']);
  });

  test('... and too slow if an answer 10 s later is one again', () => {
    const lateness = new Lateness(1000);
    lateness.behind(1800, 3000, true);
    lateness.behind(3100, 13000, true);
    expect(lateness.look(13000)).toBe('too slow');
  });
});

test('next never lies', () => {
  const seen = new Set<Look>();
  for (let seed = 1; seed <= 300; seed++) {
    const random = numbers(seed);
    const lateness = new Lateness([0, 100, 250, 1000, 3000][seed % 5]!);
    let now = 0;
    for (let step = 1; step <= 40; step++) {
      now += random(0, 4) ? random(0, 400) : random(0, 6000);
      if (!random(0, 30)) {
        lateness.restart();
      }
      lateness.behind(random(0, 2) ? now - random(0, 300) : null, now, random(0, 1) === 1);
      const look = lateness.look(now);
      const next = lateness.next(now);
      seen.add(look);
      const at = `seed ${seed}, step ${step}, ${look}, next ${next}`;
      if (next === null) {
        expect(lateness.look(now + 3_600_000), at).toBe(look);
      } else {
        expect(next, at).toBeGreaterThan(0);
        expect(lateness.look(now + next - 1), at).toBe(look);
        expect(lateness.look(now + next), at).not.toBe(look);
      }
    }
  }
  expect(seen).toEqual(new Set(['full', 'late', 'none', 'too slow']));
});
