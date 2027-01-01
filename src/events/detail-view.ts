import { FONT } from '../controls/button.ts';
import { contentBox } from '../controls/content.ts';
import { focusedIn, shielded } from '../controls/element.ts';
import { drawState } from '../controls/state.ts';
import type { ModuleChart } from '../module-types.ts';
import { popupContent } from './content.ts';
import type { Placed } from './groups.ts';
import type { AnyOptions } from './options.ts';
import type { Scene } from './scene.ts';
import { factsOf, noteOf, timeOf, titleOf } from './words.ts';

const MUTED = 'var(--candlespan-muted-foreground)';

export interface DetailView {
  readonly element: HTMLElement;
  /** `popup`: the page shows its own below the time. */
  show(placed: Placed, scene: Scene, popup: AnyOptions['popup']): void;
  /** Ends what the page has shown. */
  clear(): void;
  /** Another language. */
  speak(): void;
}

/** What there is to read about one event, below its title. */
export function detailView(chart: ModuleChart, close: () => void): DetailView {
  const element = shielded(null, 'div', {
    display: 'none',
    flex: '0 1 auto',
    minHeight: '0',
    overflow: 'auto',
    overscrollBehavior: 'contain',
    ...FONT,
  });
  const about = shielded(element, 'div', { display: 'block', color: MUTED });
  const body = shielded(element, 'div', { display: 'block' });
  const own = contentBox(chart, close);
  own.element.style.marginTop = '12px';
  element.append(own.element);
  // Safari scrolls with keys only what has the focus. A text that is all there needs none.
  let name = '';
  const scrolls = () => {
    if (element.scrollHeight > element.clientHeight) {
      for (const [key, value] of Object.entries({ tabindex: '0', role: 'region', 'aria-label': name })) {
        element.setAttribute(key, value);
      }
    } else if (focusedIn(element) !== element) {
      for (const key of ['tabindex', 'role', 'aria-label']) {
        element.removeAttribute(key);
      }
    }
  };
  const watchSize = new ResizeObserver(scrolls);
  for (const each of [element, about, body, own.element]) {
    watchSize.observe(each);
  }
  drawState(element, {});
  let written = '';
  let filled: { readonly by: AnyOptions['popup']; readonly event: string } | null = null;
  const clear = () => {
    filled = null;
    own.clear();
  };
  return {
    element,
    clear,
    speak: own.speak,
    show(placed, scene, popup) {
      const { event } = placed;
      const { words, looks, symbol, now } = scene;
      const note = noteOf(placed, words, now, scene.hasNoRoom(placed));
      const facts = factsOf(event, words);
      const detail = 'detail' in event ? event.detail : undefined;
      const lines = [
        `${looks.label(event.kind)} · ${symbol}`,
        timeOf(event, words),
        ...(note === null || !Number.isFinite(placed.time) ? [] : [note]),
      ];
      name = looks.words(event) ?? titleOf(event, words);
      if (element.hasAttribute('aria-label')) {
        element.setAttribute('aria-label', name);
      }
      own.element.style.display = popup ? 'block' : 'none';
      body.style.display = popup ? 'none' : 'block';
      const says = JSON.stringify(event);
      if (!popup) {
        clear();
      } else if (filled?.by !== popup || filled.event !== says) {
        // Before it: the page can close all of it in there.
        filled = { by: popup, event: says };
        own.fill(popupContent(popup, event));
      }
      const key = JSON.stringify([lines, facts, detail]);
      if (key === written) {
        return;
      }
      written = key;
      about.replaceChildren();
      for (const line of lines) {
        shielded(about, 'div', { display: 'block' }).textContent = line;
      }
      body.replaceChildren();
      if (facts.length) {
        const list = shielded(body, 'dl', { display: 'block', margin: '12px 0 0', fontVariantNumeric: 'tabular-nums' });
        for (const [label, value] of facts) {
          const row = shielded(list, 'div', {
            display: 'grid',
            gridTemplateColumns: 'auto 1fr',
            gap: '0 12px',
            padding: '3px 0',
          });
          shielded(row, 'dt', { display: 'block', color: MUTED }).textContent = label;
          shielded(row, 'dd', { display: 'block', margin: '0', textAlign: 'right' }).textContent = value;
        }
      }
      if (detail) {
        shielded(body, 'div', { display: 'block', marginTop: '12px', whiteSpace: 'pre-line' }).textContent = detail;
      }
    },
  };
}
