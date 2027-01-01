import { expect, test } from 'vitest';
import { changingField } from '../../../src/scripts/editor/changing-field.ts';
import type { MonacoEvents } from '../../../src/scripts/editor/monaco-frame.ts';
import type { ShownSource, TextPaneEvents } from '../../../src/scripts/editor/text-pane.ts';
import { FakeClock } from '../../helpers/fake-clock.ts';

/** Notes what it is told. */
function paneOf(name: string, log: unknown[]) {
  const element = { style: {} as CSSStyleDeclaration, selectionStart: 3 } as unknown as HTMLTextAreaElement;
  return {
    element,
    field: element,
    show: ({ text, cursor }: ShownSource) => void log.push([name, text, cursor]),
    mark: () => {},
    goTo: (line: number) => void log.push([name, `line ${line}`]),
    insert: (text: string) => void log.push([name, `insert ${text}`]),
    focus: () => void log.push([name, 'focus']),
    color: () => {},
    close: () => void log.push([name, 'closed']),
  };
}

function setup({ fails = false } = {}) {
  const [clock, log, errors] = [new FakeClock(), [] as unknown[], [] as string[]];
  const changes: string[] = [];
  let [plain, large] = [undefined as unknown as TextPaneEvents, undefined as unknown as MonacoEvents];
  const field = changingField(
    {
      clock,
      plain(events) {
        plain = events;
        return paneOf('plain', log);
      },
      large(events) {
        if (fails) {
          throw new Error('another origin');
        }
        large = events;
        return paneOf('large', log);
      },
      hasFocus: () => true,
      switched: (isLarge) => void log.push(isLarge ? 'large' : 'plain'),
      report: (error) => void errors.push((error as Error).message),
    },
    { changed: (_, text) => void changes.push(text), checked() {}, save() {} },
  );
  field.show({ textId: 1, text: 'one', label: 'One', cursor: 0 });
  log.length = 0;
  return { clock, log, errors, changes, field, plain: () => plain, large: () => large };
}

test('Monaco comes once nobody types, with the text, the cursor and the focus', () => {
  const { clock, log, changes, plain, large } = setup();
  plain().changed(1, 'one, typed');
  clock.advance(500);
  large().opened();
  clock.advance(400);
  plain().changed(1, 'one, typed on');
  clock.advance(999);
  expect(log).toEqual([]);
  clock.advance(1);
  expect(log).toEqual([['large', 'one, typed on', 3], ['large', 'focus'], 'large']);
  expect(changes).toEqual(['one, typed', 'one, typed on']);
});

test('a text with the line ends of Windows: both fields get it with those that they count', () => {
  const { clock, log, field, large } = setup();
  field.show({ textId: 2, text: 'one\r\ntwo\r\n', label: 'Two', cursor: 0 });
  large().opened();
  clock.advance(0);
  expect(log.slice(0, 2)).toEqual([
    ['plain', 'one\ntwo\n', 0],
    ['large', 'one\ntwo\n', 3],
  ]);
});

test('nobody has typed: it comes at once, and hears all that follows', () => {
  const { clock, log, field, large } = setup();
  large().opened();
  clock.advance(0);
  log.length = 0;
  field.goTo(3, null);
  field.show({ textId: 2, text: 'two', label: 'Two', cursor: 0 });
  expect(log).toEqual([
    ['large', 'line 3'],
    ['large', 'two', 0],
  ]);
});

test('the browser loads the frame anew: it gets the text that was typed in it', () => {
  const { clock, log, large } = setup();
  large().opened();
  clock.advance(0);
  large().changed(1, 'typed there');
  log.length = 0;
  large().opened();
  expect(log).toEqual([['large', 'typed there', 3]]);
});

test('it breaks later: the plain field comes back with the text', () => {
  const { clock, log, errors, large } = setup();
  large().opened();
  clock.advance(0);
  large().changed(1, 'typed there');
  log.length = 0;
  large().failed('no memory');
  expect(log).toEqual([['large', 'closed'], ['plain', 'typed there', 3], 'plain']);
  expect(errors).toEqual(['scriptEditor: the plain field stays, because no memory']);
});

test('nothing comes: the page hears of it after 30 s, and the plain field stays', () => {
  const { clock, log, errors } = setup();
  clock.advance(30_000);
  expect([log, errors]).toEqual([
    [['large', 'closed']],
    ['scriptEditor: the plain field stays, because nothing came from the file of "monaco"'],
  ]);
});

test('it cannot be opened at all: the plain field works', () => {
  const { log, errors, field } = setup({ fails: true });
  field.focus();
  expect([log, errors]).toEqual([[['plain', 'focus']], ['another origin']]);
});
