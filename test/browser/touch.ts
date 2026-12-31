// Chromium gets real touches through CDP. Firefox and WebKit have no such way, so they get synthetic PointerEvents,
// which show that the handlers work but not what the browser does with a real finger.
import type { JSHandle, Page } from '@playwright/test';
import { at } from './input-setup.ts';

type Finger = [id: number, x: number, y: number];
type Phase = 'start' | 'move' | 'end' | 'cancel';

/** `fingers` are the ones that change in this step, in chart coordinates. */
export async function toucher(page: Page, browserName: string) {
  const down = new Map<number, [number, number]>();
  // What was under each finger when it came down, and gets all its events, as in a browser.
  const targets = new Map<number, JSHandle<Element>>();
  let primary: number | undefined;
  const session = browserName === 'chromium' ? await page.context().newCDPSession(page) : null;
  const types = { start: 'pointerdown', move: 'pointermove', end: 'pointerup', cancel: 'pointercancel' };
  const tap = async (x: number, y: number) => {
    const point = await at(page, x, y);
    if (session) {
      const touchPoints = [{ id: 0, x: point[0], y: point[1] }];
      await Promise.all(
        (['touchStart', 'touchEnd'] as const).map((type) =>
          session.send('Input.dispatchTouchEvent', { type, touchPoints }),
        ),
      );
      return;
    }
    await page.evaluate(([clientX, clientY]) => {
      const target = document.elementFromPoint(clientX, clientY) ?? window.chart.canvas('overlay');
      const init = { pointerId: 10, pointerType: 'touch', isPrimary: true, button: 0, clientX, clientY };
      for (const type of ['pointerdown', 'pointerup']) {
        target.dispatchEvent(new PointerEvent(type, { ...init, bubbles: true, cancelable: true, composed: true }));
      }
    }, point);
  };
  const touch = async (phase: Phase, ...fingers: Finger[]) => {
    const lifted: [number, [number, number]][] = [];
    for (const [id, x, y] of fingers) {
      const point = await at(page, x, y);
      if (phase === 'start' && !down.size) {
        primary = id;
      }
      if (phase === 'end') {
        lifted.push([id, point]);
      }
      if (phase === 'end' || phase === 'cancel') {
        down.delete(id);
      } else {
        down.set(id, point);
      }
      if (!session) {
        if (phase === 'start') {
          const under = ([x, y]: [number, number]) => document.elementFromPoint(x, y) ?? window.chart.canvas('overlay');
          targets.set(id, await page.evaluateHandle(under, point));
        }
        await targets.get(id)!.evaluate(
          (target, { type, id, point, isPrimary }) => {
            const [clientX, clientY] = point;
            const init = { pointerId: id + 10, pointerType: 'touch', isPrimary, button: 0, clientX, clientY };
            target.dispatchEvent(new PointerEvent(type, { ...init, bubbles: true, cancelable: true, composed: true }));
          },
          { type: types[phase], id, point, isPrimary: id === primary },
        );
      }
    }
    // To CDP, touchEnd lifts the fingers it names, and touchCancel names none.
    const named = phase === 'start' || phase === 'move' ? [...down] : null;
    await session?.send('Input.dispatchTouchEvent', {
      type: `touch${phase === 'start' ? 'Start' : phase === 'move' ? 'Move' : phase === 'end' ? 'End' : 'Cancel'}`,
      touchPoints: (named ?? lifted).map(([id, [x, y]]) => ({ id, x, y })),
    });
  };
  return Object.assign(touch, { tap });
}

/**
 * Both steps in one go. A finger that is down for 500 ms asks for a menu, and on a busy machine two steps that wait for each
 * other can take that long.
 */
export const tap = (touch: Awaited<ReturnType<typeof toucher>>, x: number, y: number): Promise<void> => touch.tap(x, y);
