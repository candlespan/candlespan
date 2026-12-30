import { expect, test } from 'vitest';
import { captionOf, fileName } from '../../../src/picture/words.ts';
import { dashOf, shadowsOf, withoutControls } from '../../../src/picture/what-is-seen.ts';
import type { SymbolInfo } from '../../../src/types.ts';

const NOW = Date.UTC(2026, 11, 27, 13, 3);
const state = {
  symbol: 'X:ACME',
  interval: '1h',
  timezone: 'Europe/Warsaw',
  language: { locale: 'en-US' },
  info: { name: 'ACME' } as SymbolInfo,
} as const;

test('the caption has the moment of the picture in the time zone of the chart, and a day alone would not do for prices', () => {
  expect(captionOf(state, NOW)).toMatch(/^ACME · 1h · .*2026.*, 14:03 (GMT\+1|CET)$/);
  expect(captionOf({ ...state, info: null, interval: '1D', timezone: 'UTC' }, NOW)).toMatch(
    /^X:ACME · 1D · .*13:03 UTC$/,
  );
});

test('the name of the file has no sign that a file system does not take', () => {
  expect(fileName(state, NOW)).toBe('ACME-1h-2026-12-27-1403.png');
  expect(fileName({ ...state, info: null, symbol: '../X:EUR/USD?' }, NOW)).toBe('X-EUR-USD-1h-2026-12-27-1403.png');
  expect(fileName({ ...state, info: null, symbol: 'Żabka S.A.' }, Date.UTC(2026, 0, 1, 23, 5))).toBe(
    'Żabka-S.A.-1h-2026-01-02-0005.png',
  );
  expect(fileName({ ...state, info: null, symbol: '???' }, NOW)).toBe('1h-2026-12-27-1403.png');
});

test('the line in front of a value, and the soft edges of a text, as a browser tells them', () => {
  expect(dashOf('linear-gradient(rgb(1, 2, 3), rgb(1, 2, 3))', '12px 2px')).toEqual({
    color: 'rgb(1, 2, 3)',
    width: 12,
    height: 2,
  });
  expect(dashOf('none', 'auto')).toBeNull();
  expect(shadowsOf('rgb(0, 0, 0) 0px 0px 3px, rgba(1, 1, 1, 0.5) 0px 0px 6px')).toEqual([
    { color: 'rgb(0, 0, 0)', blur: 3 },
    { color: 'rgba(1, 1, 1, 0.5)', blur: 6 },
  ]);
  expect(shadowsOf('none')).toEqual([]);
});

test('a label ends behind its text where its buttons were, and keeps its edge', () => {
  const box = (left: number, top: number, right: number, bottom: number) => ({ left, top, right, bottom });
  const label = box(100, 50, 300, 80);
  // One at the right, one at the left, and a row of them below.
  expect(withoutControls(label, box(106, 57, 220, 73), [box(270, 55, 294, 75)])).toEqual(box(100, 50, 226, 80));
  expect(withoutControls(label, box(150, 57, 294, 73), [box(106, 55, 130, 75)])).toEqual(box(144, 50, 300, 80));
  expect(withoutControls(box(100, 50, 300, 120), box(106, 57, 294, 73), [box(106, 85, 200, 110)])).toEqual(
    box(100, 50, 300, 79),
  );
  // Between two texts nothing moves.
  expect(withoutControls(label, box(106, 57, 294, 73), [box(150, 55, 170, 75)])).toEqual(label);
});
