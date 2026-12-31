import { describe, expect, test } from 'vitest';
import { controlValues, glassValues, schemeOf } from '../../../src/controls/values.ts';
import * as ledger from '../../../src/theme.ts';
import type { Theme } from '../../../src/types.ts';
import { FakeChart, fakeModule, themeOf } from '../../helpers/fake-module.ts';
import { readColor as read } from '../../helpers/read-color.ts';

/** Themes that give nothing for the controls, so that everything follows from their colors. */
const fontFamily = 'system-ui, sans-serif';
const dark: Theme = {
  background: '#14171f',
  grid: '#242936',
  text: '#c9ced9',
  up: '#2fbf8f',
  down: '#ef5b6b',
  crosshair: '#9aa3b5',
  fontFamily,
};
const light: Theme = {
  background: '#ffffff',
  grid: '#e8ebf0',
  text: '#2a2f3a',
  up: '#087a59',
  down: '#d23546',
  crosshair: '#5c6475',
  fontFamily,
};

const valuesOf = (theme: Theme, controls?: object) => controlValues({ ...theme, controls: { ...controls } }, read);

/** The channels of a color on what is under it. */
const on = (css: string, under: number[]) => {
  const rgba = read(css);
  const alpha = (rgba >>> 24) / 255;
  return under.map((channel, i) => ((rgba >>> (8 * i)) & 255) * alpha + channel * (1 - alpha));
};

function luminance(channels: number[]): number {
  const [r, g, b] = channels.map((each) =>
    each / 255 <= 0.04045 ? each / 255 / 12.92 : ((each / 255 + 0.055) / 1.055) ** 2.4,
  );
  return 0.2126 * r! + 0.7152 * g! + 0.0722 * b!;
}

function contrast(a: number[], b: number[]): number {
  const [low, high] = [luminance(a), luminance(b)].sort((x, y) => x - y);
  return (high! + 0.05) / (low! + 0.05);
}

test('the defaults of the dark and the light theme', () => {
  expect(controlValues(dark, read)).toEqual({
    text: dark.text,
    // 5 % of the text on the background.
    popover: 'rgba(29, 32, 40, 1)',
    surface: 'rgba(29, 32, 40, 1)',
    'surface-edge': 'rgba(201, 206, 217, 0.14)',
    'surface-filter': 'none',
    'surface-field': 'rgba(201, 206, 217, 0.07)',
    'surface-muted': 'rgba(154, 158, 169, 1)',
    'surface-destructive': dark.down,
    border: 'rgba(201, 206, 217, 0.14)',
    input: 'rgba(201, 206, 217, 0.22)',
    accent: 'rgba(201, 206, 217, 0.1)',
    'accent-foreground': dark.text,
    primary: 'rgba(201, 206, 217, 1)',
    'primary-foreground': 'rgba(20, 23, 31, 1)',
    field: 'rgba(201, 206, 217, 0.07)',
    // 74 % of the text, 26 % of the background.
    'muted-foreground': 'rgba(154, 158, 169, 1)',
    ring: dark.crosshair,
    halo: 'rgba(154, 163, 181, 0.4)',
    destructive: dark.down,
    'destructive-halo': 'rgba(239, 91, 107, 0.4)',
    radius: '16px',
  });
  expect(controlValues(light, read)).toEqual({
    text: light.text,
    popover: 'rgba(255, 255, 255, 1)',
    surface: 'rgba(255, 255, 255, 1)',
    'surface-edge': 'rgba(42, 47, 58, 0.14)',
    'surface-filter': 'none',
    'surface-field': 'rgba(42, 47, 58, 0.05)',
    'surface-muted': 'rgba(97, 101, 109, 1)',
    'surface-destructive': light.down,
    border: 'rgba(42, 47, 58, 0.14)',
    input: 'rgba(42, 47, 58, 0.22)',
    accent: 'rgba(42, 47, 58, 0.1)',
    'accent-foreground': light.text,
    primary: 'rgba(42, 47, 58, 1)',
    'primary-foreground': 'rgba(255, 255, 255, 1)',
    field: 'rgba(42, 47, 58, 0.05)',
    'muted-foreground': 'rgba(97, 101, 109, 1)',
    ring: light.crosshair,
    halo: 'rgba(92, 100, 117, 0.4)',
    destructive: light.down,
    'destructive-halo': 'rgba(210, 53, 70, 0.4)',
    radius: '16px',
  });
});

test('one given field leaves the others at their defaults', () => {
  const defaults = controlValues(dark, read);
  const given = { border: '#111111', input: '#222222', accent: '#333333' };
  // A popup of the chart has them under a name of its own, because one of glass has others.
  const surface: Record<string, string> = { border: 'surface-edge' };
  for (const [name, color] of Object.entries(given)) {
    expect(valuesOf(dark, { [name]: color })).toEqual({
      ...defaults,
      [name]: color,
      ...(surface[name] && { [surface[name]]: color }),
    });
  }
  expect(valuesOf(dark, { mutedForeground: '#444444' })).toEqual({
    ...defaults,
    'muted-foreground': '#444444',
    'surface-muted': '#444444',
  });
  const popover = 'rgba(16, 32, 48, 1)';
  expect(valuesOf(dark, { popover: '#102030' })).toEqual({ ...defaults, popover, surface: popover });
  // What is around a control goes with it.
  expect(valuesOf(dark, { ring: '#ff0000' })).toEqual({ ...defaults, ring: '#ff0000', halo: 'rgba(255, 0, 0, 0.4)' });
  const wrong = {
    destructive: '#ff0000',
    'surface-destructive': '#ff0000',
    'destructive-halo': 'rgba(255, 0, 0, 0.4)',
  };
  expect(valuesOf(dark, { destructive: '#ff0000' })).toEqual({ ...defaults, ...wrong });
  expect(valuesOf(dark, { radius: 0 })).toEqual({ ...defaults, radius: '0px' });
  expect(valuesOf(dark, { radius: 2.5 })).toEqual({ ...defaults, radius: '2.5px' });
  expect(valuesOf(dark, { accent: undefined })).toEqual(defaults);
});

test('a translucent color of the theme: the candles are not seen through a popup, and the texts keep their shares', () => {
  expect(valuesOf(dark, { popover: 'rgba(255, 255, 255, 0.2)' }).popover).toBe('rgba(67, 69, 76, 1)');
  const translucent = { ...dark, background: 'rgba(255, 255, 255, 0.2)', text: 'rgba(255, 255, 255, 0.6)' };
  // The background on black, as the chart paints it, and the text on that.
  expect(controlValues(translucent, read)).toMatchObject({
    popover: 'rgba(57, 57, 57, 1)',
    input: 'rgba(173, 173, 173, 0.22)',
  });
});

test('an invalid color or radius: TypeError with the name controls.accent', () => {
  for (const name of [
    'popover',
    'border',
    'input',
    'accent',
    'accentForeground',
    'primary',
    'primaryForeground',
    'mutedForeground',
    'ring',
    'destructive',
  ]) {
    for (const wrong of ['nope', 5, null]) {
      const act = () => valuesOf(dark, { [name]: wrong });
      expect(act).toThrow(TypeError);
      expect(act).toThrow(`Invalid theme color "controls.${name}": ${wrong}`);
    }
  }
  for (const radius of [-1, NaN, Infinity, '8px', null]) {
    const act = () => valuesOf(dark, { radius });
    expect(act).toThrow(TypeError);
    expect(act).toThrow(`Invalid theme value "controls.radius": ${radius}`);
  }
  // Page tokens have more than this in them. In shadcn/ui `muted` is a background, and would hide a text in its color.
  expect(valuesOf(dark, { chart1: 'nope', muted: '#262626' })).toEqual(controlValues(dark, read));
});

test('glass: a popup is as opaque as the theme says, and nothing on it is faint', () => {
  const glass = { opacity: 0.4, blur: 9 };
  const of = (theme: Theme, controls?: object) => glassValues({ ...theme, controls }, controlValues(theme, read), read);
  expect(of(dark, { glass })).toEqual({
    surface: 'rgba(29, 32, 40, 0.4)',
    'surface-edge':
      'rgba(255, 255, 255, 0.3) rgba(255, 255, 255, 0.12) rgba(255, 255, 255, 0.2) rgba(255, 255, 255, 0.3)',
    'surface-filter': 'blur(9px) saturate(2) brightness(0.65)',
    'surface-field': expect.stringMatching(/, 1\)$/),
    'surface-muted': 'rgba(201, 206, 217, 1)',
    'surface-destructive': 'rgba(201, 206, 217, 1)',
  });
  expect(of(light, { glass })).toMatchObject({
    surface: 'rgba(255, 255, 255, 0.4)',
    'surface-filter': 'blur(9px) saturate(2)',
  });
  for (const none of [undefined, {}, { glass: false }]) {
    expect(of(dark, none)).toBeNull();
  }
  for (const [name, wrong] of [
    ['opacity', 1.1],
    ['opacity', -1],
    ['opacity', NaN],
    ['blur', -1],
    ['blur', 101],
    ['blur', undefined],
  ] as const) {
    const act = () => of(dark, { glass: { ...glass, [name]: wrong } });
    expect(act).toThrow(TypeError);
    expect(act).toThrow(`Invalid theme value "controls.glass.${name}": ${wrong}`);
  }
});

/** What a color of the page is behind a popup of glass, before the fill. Without the blur, as over a whole candle. */
function behind(color: number[], filter: string): number[] {
  const clip = (value: number) => Math.min(255, Math.max(0, value));
  const brightness = Number(/brightness\((.+?)\)/.exec(filter)?.[1] ?? 1);
  // `saturate(2)`, by its definition in Filter Effects.
  const [r, g, b] = color as [number, number, number];
  const gray = 0.213 * r + 0.715 * g + 0.072 * b;
  return [r, g, b].map((value) => clip(clip(2 * value - gray) * brightness));
}

for (const name of ['dark', 'light'] as const) {
  test(`Ledger ${name}: a text on glass over a whole candle has a contrast of 4.5, also under the pointer`, () => {
    const theme = ledger[name];
    const values = controlValues(theme, read);
    const { surface, 'surface-filter': filter, 'surface-muted': text } = glassValues(theme, values, read)!;
    const pairs = [theme, ledger.greenRed[name]];
    for (const css of [theme.background, ...pairs.flatMap(({ up, down }) => [up, down])]) {
      const ground = on(surface, behind(on(css, [0, 0, 0]), filter));
      for (const each of [ground, on(values.accent, ground)]) {
        expect(contrast(on(text, each), each), css).toBeGreaterThanOrEqual(4.5);
      }
    }
  });
}

test('an invalid color in controls as a theme module: module-failed, the old look stays', () => {
  const chart = new FakeChart();
  chart.checkTheme = (theme) => void controlValues(theme, read);
  const themed = (accent: string) => fakeModule(accent, ({ setTheme }) => setTheme({ ...dark, controls: { accent } }));
  chart.host.set([themed('#333333'), themed('nope')]);
  expect(chart.host.failed).toEqual(['nope']);
  expect(chart.host.theme).toEqual({ ...dark, controls: { accent: '#333333' } });
  expect(chart.errors).toMatchObject([
    {
      code: 'module-failed',
      cause: { message: 'Invalid theme color "controls.accent": nope', cause: { message: 'Invalid color: nope' } },
    },
  ]);
});

test('what the page does later with the controls of its theme changes nothing, and only known fields are taken over', () => {
  const controls = { accent: '#333333', radius: 4, glass: { opacity: 0.5, blur: 9 }, chart1: 'nope' };
  const { host } = new FakeChart();
  host.set([fakeModule('own', ({ setTheme }) => setTheme({ ...themeOf('a'), controls }))]);
  controls.accent = 'nope';
  controls.glass.blur = 1;
  expect(host.theme!.controls).toEqual({ accent: '#333333', radius: 4, glass: { opacity: 0.5, blur: 9 } });
  expect(host.theme!.controls).not.toHaveProperty('chart1');
  expect(Object.isFrozen(host.theme!.controls)).toBe(true);
});

test('color-scheme follows from the background', () => {
  expect([dark, light].map(({ background }) => schemeOf(read(background)))).toEqual(['dark', 'light']);
  // By how bright an eye sees it: this blue is dark, this green is not.
  expect(['#0000ff', '#00ff00', '#747474', '#777777'].map((each) => schemeOf(read(each)))).toEqual([
    'dark',
    'light',
    'dark',
    'light',
  ]);
});

describe('a theme with a color that is too faint for the focus or for a text', () => {
  const white = { ...light, background: '#ffffff', text: '#131722' };
  const black = { ...dark, background: '#131722', text: '#d1d4dc' };
  const themes = {
    'a gray crosshair on white': { ...white, crosshair: '#9598a1', down: '#ef5350' },
    'a dark one on dark': { ...black, crosshair: '#434651' },
    'a translucent one': { ...black, crosshair: 'rgba(255, 255, 255, 0.25)' },
    'no crosshair at all': { ...dark, crosshair: 'rgba(0, 0, 0, 0)' },
    'none on white': { ...light, crosshair: 'rgba(0, 0, 0, 0)' },
    'red on gray': { ...dark, background: '#808080', text: '#000000', down: '#aa0000' },
    'a popover of its own': { ...dark, controls: { popover: '#4a5266' } },
  };
  for (const [name, theme] of Object.entries(themes)) {
    test(`${name}: the defaults go toward the color of the text until they can be seen`, () => {
      const { popover, accent, ring, destructive } = controlValues(theme, read);
      const page = on(theme.background, [0, 0, 0]);
      const list = on(popover, page);
      for (const ground of [page, list, on(accent, list)]) {
        expect(contrast(on(ring, ground), ground)).toBeGreaterThanOrEqual(3);
      }
      expect(contrast(on(destructive, list), list)).toBeGreaterThanOrEqual(4.5);
    });
  }

  test('no further than needed, and never a color that was given', () => {
    const { ring, destructive } = controlValues(themes['a gray crosshair on white'], read);
    // 80 % of both, and the rest is text. The crosshair would do with 90 % on white, but not on what is chosen in a list.
    expect([ring, destructive]).toEqual(['rgba(123, 126, 136, 1)', 'rgba(195, 71, 71, 1)']);
    expect(valuesOf(white, { ring: '#eeeeee', destructive: '#ffdddd' })).toMatchObject({
      ring: '#eeeeee',
      destructive: '#ffdddd',
    });
    // Nothing is left to try when the text itself is too faint.
    expect(controlValues({ ...white, text: '#dddddd', crosshair: '#eeeeee' }, read).ring).toBe(
      'rgba(221, 221, 221, 1)',
    );
  });
});

describe('contrast in both themes', () => {
  for (const [name, theme] of Object.entries({
    dark,
    light,
    'Ledger dark': ledger.dark,
    'Ledger light': ledger.light,
  })) {
    const {
      popover,
      accent,
      'accent-foreground': chosen,
      'muted-foreground': muted,
      ring,
      destructive,
    } = controlValues(theme, read);
    const page = on(theme.background, [0, 0, 0]);
    const list = on(popover!, page);
    // What a text or the mark of the focus can stand on.
    const grounds = { page, list, 'accent on the page': on(accent!, page), 'accent in a list': on(accent!, list) };

    // The reason for a wrong value stands on a popup and never on the accent, where the color for falling prices has 3.9.
    test(`${name}: text, muted and destructive on popover, text and muted on accent at least 4.5, ring at least 3`, () => {
      for (const [ground, color] of Object.entries(grounds)) {
        for (const text of [theme.text, muted!]) {
          expect(contrast(on(text, color), color), `${text} on ${ground}`).toBeGreaterThanOrEqual(4.5);
        }
        expect(contrast(on(ring!, color), color), `ring on ${ground}`).toBeGreaterThanOrEqual(3);
        expect(contrast(on(chosen!, color), color), `chosen on ${ground}`).toBeGreaterThanOrEqual(4.5);
      }
      expect(contrast(on(destructive!, list), list)).toBeGreaterThanOrEqual(4.5);
    });
  }
});
