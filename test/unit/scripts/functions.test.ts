import { expect, test } from 'vitest';
import { guard } from '../../../src/run/guard.ts';
import { EXAMPLE } from '../../../src/scripts/editor/example.ts';
import { forAi, FUNCTIONS, importOf, OF_A_BAR } from '../../../src/scripts/editor/functions.ts';

test('every function that the sandbox gives is in the list, as its example calls it and with words', () => {
  expect(FUNCTIONS.map(({ name }) => name).sort()).toEqual(
    Object.keys(guard(0).library)
      .filter((name) => name !== 'script')
      .sort(),
  );
  expect(FUNCTIONS.find(({ name }) => name === 'ema')).toEqual({
    name: 'ema',
    text: 'ema(20)',
    about: 'An average in which newer values count more. It starts with the simple average of its first length values.',
  });
  for (const { name, text, about } of FUNCTIONS) {
    expect([text, about]).toEqual([
      expect.stringMatching(new RegExp(`^${name}\\(.*\\)$`)),
      expect.stringMatching(/\w.*\.$/),
    ]);
  }
});

test('what a bar has', () => {
  expect(OF_A_BAR).toHaveLength(17);
  expect(OF_A_BAR.find(({ text }) => text === 'bar.median')).toEqual({
    text: 'bar.median',
    name: null,
    about: 'The middle of the bar: (high + low) / 2.',
  });
});

test('the import that a function needs', () => {
  const put = (source: string, name: string) => {
    const edit = importOf(source, name);
    return edit && source.slice(0, edit.at) + edit.text + source.slice(edit.at);
  };
  expect(put("import { script, ema } from '@candlespan/scripts/sdk'\n", 'ema')).toBeNull();
  expect(put("import { script, ema } from '@candlespan/scripts/sdk'\n", 'sma')).toBe(
    "import { sma, script, ema } from '@candlespan/scripts/sdk'\n",
  );
  expect(
    put(
      '// Mine\nimport type { ScriptBar } from \'@candlespan/scripts/sdk\'\nimport {\n  script,\n} from "@candlespan/scripts/sdk"\n',
      'sma',
    ),
  ).toBe(
    '// Mine\nimport type { ScriptBar } from \'@candlespan/scripts/sdk\'\nimport { sma,\n  script,\n} from "@candlespan/scripts/sdk"\n',
  );
  const begin = performance.now();
  for (const part of ['\n', ' ', 'import {', '\nimport {', 'import {} from ']) {
    put(part.repeat(20_000), 'sma');
  }
  expect(performance.now() - begin).toBeLessThan(1000);
  expect(put('', 'sma')).toBe("import { sma } from '@candlespan/scripts/sdk'\n");
});

test('a script with the line ends of Windows: the import goes to its place in the field, which has none of them', () => {
  const field = `// Mine\n// An average\n${EXAMPLE}`;
  const { at, text } = importOf(field.replaceAll('\n', '\r\n'), 'wma')!;
  expect(field.slice(0, at) + text + field.slice(at)).toBe(field.replace('import {', 'import { wma,'));
});

test('the text for an AI: rules, types, names and scripts that work, and nothing of a trader', () => {
  const text = forAi();
  for (const part of [
    'call it exactly once for every bar',
    'export function ema(length: number)',
    'Math, ',
    EXAMPLE.trim(),
    "type: 'mark'",
    "pane: 'own'",
  ]) {
    expect(text).toContain(part);
  }
  // An AI and its price go by the length: about four characters are a word.
  expect(text.length).toBeLessThan(45_000);
});
