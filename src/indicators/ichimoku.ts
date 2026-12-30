import { defineLive } from './define-live.ts';
import { BLUE, colorOf, lengthOf, opacityOf, ORANGE, PINK, PURPLE, TEAL, TREND, widthOf } from './parts.ts';
import { middleOf } from './windows.ts';

/** Hosoda's chart at a glance: the middles of three ranges, two of them drawn ahead as a cloud, and the close drawn back. */
export const ichimoku = /* @__PURE__ */ defineLive(
  {
    id: 'ichimoku',
    name: 'Ichimoku',
    description: 'Ichimoku cloud',
    keywords: ['kumo', 'tenkan', 'kijun', 'senkou', 'chikou'],
    group: TREND,
    inputs: {
      conversion: lengthOf('Conversion length', 9),
      base: lengthOf('Base length', 26),
      span: lengthOf('Leading span B length', 52),
      shift: lengthOf('Shift', 26),
      conversionColor: colorOf('Conversion color', BLUE),
      baseColor: colorOf('Base color', ORANGE),
      laggingColor: colorOf('Lagging span color', PURPLE),
      upColor: colorOf('Leading span A color', TEAL),
      downColor: colorOf('Leading span B color', PINK),
      opacity: opacityOf('Fill opacity, %'),
      width: widthOf('Line width', 1),
    },
    warmup: ({ conversion, base, span }) => Math.max(conversion, base, span) - 1,
    pane: 'main',
    plots: {
      conversion: { type: 'line', color: 'conversionColor', width: 'width' },
      base: { type: 'line', color: 'baseColor', width: 'width' },
      leadingA: { type: 'line', color: 'upColor', width: 'width', ahead: 'shift' },
      leadingB: { type: 'line', color: 'downColor', width: 'width', ahead: 'shift' },
      lagging: { type: 'line', color: 'laggingColor', width: 'width', back: 'shift' },
    },
    fills: [{ between: ['leadingA', 'leadingB'], color: 'upColor', below: 'downColor', opacity: 'opacity' }],
    calculate(bars, { conversion: quick, base: calm, span }) {
      const [conversion, base] = [middleOf(bars, quick), middleOf(bars, calm)];
      return {
        conversion,
        base,
        leadingA: conversion.map((value, i) => (value + base[i]!) / 2),
        leadingB: middleOf(bars, span),
        lagging: bars.map(({ close }) => close),
      };
    },
  },
  ({ conversion, base, span }) => ({ before: Math.max(conversion, base, span) - 1 }),
);
