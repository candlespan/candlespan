import { afterEach, expect, test, vi } from 'vitest';
import type { ModuleChart } from '../../../src/module-types.ts';
import { pictureControls } from '../../../src/picture/controls.ts';
import { FakeClock } from '../../helpers/fake-clock.ts';
import type { DomElement } from '../../helpers/fake-dom.ts';
import { stubPage } from '../../helpers/stub-page.ts';

const CHECK_MARK = 'M5 12.5l4.5 4.5L19 7.5';
const FAILED = 'The picture was not saved';
const settled = () => new Promise((resolve) => setTimeout(resolve));
afterEach(() => void vi.unstubAllGlobals());

/** The button, with "Save picture" of the context menu. Each picture waits for its answer in `answers`. */
function shown() {
  stubPage();
  const row: DomElement[] = [];
  const answers: { done(): void; fail(error: Error): void }[] = [];
  const clock = new FakeClock();
  const page = { said: null as string | null, errors: [] as unknown[], onError() {} };
  let press = () => {};
  const save = () => new Promise<void>((done, fail) => void answers.push({ done, fail }));
  const controls = pictureControls(
    {
      addElement(place: string, element: DomElement) {
        if (place !== 'end') {
          return () => {};
        }
        row.push(element);
        return () => void row.splice(row.indexOf(element), 1);
      },
      addMenu({ items }: { items(at: object): { items: { key: string; run(): void }[] } }) {
        press = items({ area: 'plot' }).items.find(({ key }) => key === 'save-picture')!.run;
      },
      text: (english: string) => english,
      notice: (text: string | null) => void (page.said = text),
      reportError(error: unknown) {
        page.errors.push(error);
        page.onError();
      },
      focus() {},
    } as unknown as ModuleChart,
    { copy: save, save },
    clock,
  );
  controls.show('end');
  const now = () => ({
    hasMark: row.some((each) => each.all('path').some((path) => path.getAttribute('d') === CHECK_MARK)),
    said: page.said,
  });
  return { controls, row, clock, page, answers, press: () => press(), now };
}

test('a check mark for two seconds once the picture is saved, and a text for six if it is not', async () => {
  const { press, answers, now, clock, page } = shown();
  press();
  expect(now()).toEqual({ hasMark: false, said: null });
  answers[0]!.done();
  await settled();
  expect(now()).toEqual({ hasMark: true, said: null });
  clock.advance(1999);
  expect(now().hasMark).toBe(true);
  clock.advance(1);
  expect(now().hasMark).toBe(false);

  press();
  const error = new Error('no');
  answers[1]!.fail(error);
  await settled();
  expect([now(), page.errors]).toEqual([{ hasMark: false, said: FAILED }, [error]]);
  clock.advance(5999);
  expect(now().said).toBe(FAILED);
  clock.advance(1);
  expect(now().said).toBeNull();
});

test('no check mark of the picture before while the chart says that this one was not saved', async () => {
  const { press, answers, now } = shown();
  press();
  answers[0]!.done();
  await settled();
  press();
  expect(now().hasMark).toBe(false);
  answers[1]!.fail(new Error('no'));
  await settled();
  expect(now()).toEqual({ hasMark: false, said: FAILED });
});

test('of two pictures at once the button and the text are about the one that was ready last', async () => {
  const { press, answers, now, clock } = shown();
  press();
  press();
  answers[1]!.done();
  await settled();
  clock.advance(1000);
  answers[0]!.fail(new Error('no'));
  await settled();
  expect(now()).toEqual({ hasMark: false, said: FAILED });
  // The time of the check mark is not that of the text.
  clock.advance(5999);
  expect(now().said).toBe(FAILED);
});

test.each(['done', 'fail'] as const)('nothing comes back after the module has gone meanwhile: %s', async (end) => {
  const { controls, press, answers, now, row, clock } = shown();
  press();
  controls.end();
  answers[0]![end](new Error('no'));
  await settled();
  expect([row, now().said, clock.waiting]).toEqual([[], null, 0]);
});

test('nor when it goes because the page hears of the error', async () => {
  const { controls, press, answers, now, row, clock, page } = shown();
  page.onError = () => controls.end();
  press();
  answers[0]!.fail(new Error('no'));
  await settled();
  expect([row, now().said, clock.waiting]).toEqual([[], null, 0]);
});
