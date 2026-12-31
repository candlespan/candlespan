import { describe, expect, test } from 'vitest';
import { exportScripts, readScripts } from '../../../src/scripts/files.ts';
import type { ScriptsState } from '../../../src/scripts/types.ts';
import { stored } from '../../helpers/scripts/stored.ts';

const named = (name: string) => `export default script({ name: '${name}' })`;
const stateOf = (state: Partial<ScriptsState>) => ({
  state: { status: 'ready', scripts: [], unsaved: {}, ...state } as unknown as ScriptsState,
});
const json = (scripts: unknown, more = {}) => ({
  name: 'scripts.json',
  text: JSON.stringify({ type: 'candlespan scripts', version: 1, scripts, ...more }),
});

const trend = stored({ id: 'script:a', source: named('Trend') });

describe('export', () => {
  test('one script: its newest text, named after it, and nothing else', () => {
    const scripts = stateOf({
      scripts: [trend],
      unsaved: { 'script:a': { source: named('Świece 2/3'), basedOn: 'v3' } },
    });
    expect(exportScripts(scripts, 'script:a')).toEqual([{ name: 'świece-2-3.ts', text: named('Świece 2/3') }]);
  });

  test('all: the newest text, and beside it what is saved and what worked last. No program, and nothing of the broker', () => {
    const broken = stored({ id: 'script:b', source: 'const a = {', runningSource: named('Slope') });
    const theirs = stored({ id: 'script:c', author: 'ACME Broker' });
    const scripts = stateOf({
      scripts: [trend, broken, theirs],
      unsaved: {
        'script:a': { source: named('Pace'), basedOn: 'v3' },
        'script:new': { source: named('New'), basedOn: null },
      },
    });
    const [file, ...others] = exportScripts(scripts);
    expect([file!.name, others]).toEqual(['scripts.json', []]);
    expect(JSON.parse(file!.text)).toEqual({
      type: 'candlespan scripts',
      version: 1,
      scripts: [
        { name: 'Pace', source: named('Pace'), saved: named('Trend') },
        { name: 'New script', source: 'const a = {', worked: named('Slope') },
        { name: 'New', source: named('New') },
      ],
    });
  });

  test('what is too much for one file goes into the next one, and all of it can be read again', () => {
    const many = Array.from({ length: 10_001 }, (_, i) => stored({ id: `script:${i}`, source: named(`S${i}`) }));
    const files = exportScripts(stateOf({ scripts: many }));
    expect(files.map(({ name }) => name)).toEqual(['scripts.json', 'scripts-2.json']);
    expect(files.flatMap((file) => readScripts(file).scripts).map(({ source }) => source)).toEqual(
      many.map(({ source }) => source),
    );
  });

  test('comments in Chinese: no file has more bytes than the import takes, and all of it can be read again', () => {
    const source = `${named('平')}// ${'平'.repeat(199_000)}`;
    const files = exportScripts(
      stateOf({ scripts: Array.from({ length: 40 }, (_, i) => stored({ id: `script:${i}`, source })) }),
    );
    // `LARGEST` in page-files.ts.
    for (const { text } of files) {
      expect(Buffer.byteLength(text)).toBeLessThanOrEqual(20_000_000);
    }
    expect(files.flatMap((file) => readScripts(file).scripts)).toHaveLength(40);
  });

  test('half a list is no copy of all: it throws', () => {
    expect(() => exportScripts(stateOf({ status: 'failed' }))).toThrow('the list of scripts is not there');
    expect(() => exportScripts(stateOf({ scripts: [trend], problem: { text: 'a part' } }))).toThrow(
      'the list of scripts is not there',
    );
    expect(() => exportScripts(stateOf({}), 'script:x')).toThrow('there is no text of "script:x"');
  });
});

describe('import', () => {
  test('a .ts is one script, by the name in its text', () => {
    expect(readScripts({ name: 'x.ts', text: `\ufeff${named('Trend')}\r\n` })).toEqual({
      scripts: [{ name: 'Trend', source: `${named('Trend')}\n` }],
      left: [],
    });
  });

  test('a .json: only the sources. A program, an id and an author in it are nothing', () => {
    const file = json([
      { ...stored({ author: 'ACME Broker' }), source: named('Trend'), name: 'Harmless', saved: named('Old') },
    ]);
    expect(readScripts(file)).toEqual({
      scripts: [
        { name: 'Trend', source: named('Trend') },
        { name: 'Old', source: named('Old'), is: 'saved' },
      ],
      left: [],
    });
  });

  test('what cannot be read is left out with its reason, and the others come', () => {
    const { scripts, left } = readScripts(
      json([
        null,
        { name: 'Empty', source: ' ' },
        { name: 'Large', source: 'x'.repeat(200_001) },
        { source: named('Trend') },
      ]),
    );
    expect(scripts).toHaveLength(1);
    expect(left).toEqual([
      { name: '1', problem: { text: 'it cannot be read' } },
      { name: 'Empty', problem: { text: 'it cannot be read' } },
      { name: 'Large', problem: { text: 'larger than {size}', values: { size: '200 kB' } } },
    ]);
  });

  test.each([
    ['an empty text', { name: 'a.ts', text: ' ' }, 'There are no scripts in this file'],
    ['no JSON', { name: 'a.json', text: '{' }, 'There are no scripts in this file'],
    ['other JSON', { name: 'a.json', text: '[1]' }, 'There are no scripts in this file'],
    ['null', { name: 'a.json', text: 'null' }, 'There are no scripts in this file'],
    ['an empty list', json([]), 'There are no scripts in this file'],
    ['a newer format', json([{ source: 'a' }], { version: 2 }), 'needs a newer version of this page'],
    ['more than we take', json(Array(10_001).fill({ source: 'a' })), 'more than {count} scripts'],
  ])('%s: a reason and no script', (_, file, text) => {
    expect(readScripts(file)).toMatchObject({ scripts: [], left: [{ name: file.name, problem: { text } }] });
  });
});
