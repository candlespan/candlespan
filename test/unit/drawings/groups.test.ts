import { expect, test } from 'vitest';
import { fibonacci, horizontalLine, measure, rectangle, text, trendLine, type AnyTool } from '../../../src/drawings.ts';
import * as ours from '../../../src/drawings.ts';
import { groupsOf } from '../../../src/drawings/groups.ts';

const own = { ...rectangle, id: 'acme/zone', group: undefined };
const named = (tools: readonly AnyTool[]) =>
  groupsOf(tools).map((group) => [group.name, group.tools.map(({ id }) => id).join(' ')]);

test('a group stands where its first tool stands, and has the order of the page', () => {
  const zone: AnyTool = { ...own, id: 'acme/shape', group: 'Shapes' };
  expect(named([zone, horizontalLine, own, trendLine, rectangle])).toEqual([
    ['Shapes', 'acme/shape rectangle'],
    ['Lines', 'horizontal-line trend-line'],
    [null, 'acme/zone'],
  ]);
});

test('a tool that is the only one of its group, or that has none, stands alone', () => {
  expect(named([fibonacci, own, { ...own, id: 'acme/other' }, measure])).toEqual([
    [null, 'fibonacci'],
    [null, 'acme/zone'],
    [null, 'acme/other'],
    [null, 'measure'],
  ]);
  expect(named([])).toEqual([]);
});

test('each of our tools is in a group', () => {
  const tools = Object.values(ours).flatMap((each) => ('shapes' in each ? [each as AnyTool] : []));
  expect(
    named(tools)
      .map(([name, ids]) => `${name}: ${ids!.split(' ').sort().join(' ')}`)
      .sort(),
  ).toEqual([
    'Fibonacci: fibonacci fibonacci-channel fibonacci-extension fibonacci-fan fibonacci-time-zones pitchfork',
    'Lines: arrow channel cyclic-lines horizontal-line horizontal-ray ray regression-channel trend-line vertical-line',
    'Notes: arrow-down arrow-up callout price-label text',
    'Patterns: elliott-correction elliott-impulse head-and-shoulders xabcd',
    'Positions and measure: long-position measure short-position',
    'Shapes: brush curve ellipse path rectangle time-range triangle',
  ]);
  expect(tools).toContain(text);
});
