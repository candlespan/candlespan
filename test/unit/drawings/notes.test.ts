import { expect, test, vi } from 'vitest';
import { addMissingNote } from '../../../src/drawings/notes.ts';
import type { ModuleChart } from '../../../src/module-types.ts';
import { fakeDocument, type FakeElement } from '../../helpers/fake-element.ts';

vi.stubGlobal('document', fakeDocument);

test('how many drawings are missing: told once for each number, and a press on it only where that does something', async () => {
  let [missing, press]: [number, (() => void) | null] = [0, null];
  let place!: (frame: { height: number }) => object | null;
  let button!: FakeElement & { disabled: boolean };
  const changed = vi.fn();
  const main = {
    addElement: (element: FakeElement, given: typeof place) => (
      (button = element.children[0] as typeof button),
      (place = given)
    ),
  };
  addMissingNote(
    {
      main,
      text: (english: string, { count }: { count: number }) => english.replace('{count}', String(count)),
    } as unknown as ModuleChart,
    {
      count: () => missing,
      press: () => press,
      changed,
    },
  );
  const frame = async () => {
    const at = place({ height: 300 });
    await Promise.resolve();
    return [at, changed.mock.calls.length];
  };
  expect(await frame()).toEqual([null, 0]);
  missing = 2;
  expect(await frame()).toEqual([{ x: 12, y: 150 }, 1]);
  expect([await frame(), button.textContent, button.disabled]).toEqual([
    [{ x: 12, y: 150 }, 1],
    'Drawings that start earlier: 2',
    true,
  ]);
  button.dispatchEvent(new Event('click'));
  press = vi.fn();
  await frame();
  button.dispatchEvent(new Event('click'));
  expect(button.disabled).toBe(false);
  expect(press).toHaveBeenCalledOnce();
  missing = 0;
  expect(await frame()).toEqual([null, 2]);
});
