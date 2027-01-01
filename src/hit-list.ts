import { focusedIn, shielded } from './controls/element.ts';
import { icon } from './controls/icons.ts';
import { openList, type ListContent, type ListItem } from './controls/list.ts';
import { createPressGuard } from './controls/meant.ts';
import { EDGE, popup } from './controls/popup.ts';
import type { HitList, HitQuestion, OpenHitList } from './module-types.ts';

export type { HitList, HitQuestion, OpenHitList } from './module-types.ts';

interface Item extends ListItem {
  readonly icon: string | undefined;
}

/** From the list to the edges of its pane, and to the pointer. */
const EDGES = 6;
const BESIDE = 12;
const WIDEST = 320;

/** The list "Several things here": the trader says which one is meant. For `guarded` of a hit. */
export const hitList: HitList = { open };

function open(question: HitQuestion): OpenHitList | null {
  const { hits, at, text } = question;
  const content = () => ({
    name: text('Several things here'),
    items: hits.flatMap(({ title, icon }, i) => (title ? { key: String(i), label: title, icon } : [])),
  });
  const first = content();
  if (!first.items.length) {
    return null;
  }
  // `data-scrolls`: a press or the wheel in it is none on the chart.
  const host = shielded(
    null,
    'div',
    { display: 'block', position: 'relative', zIndex: '1000' },
    { 'data-scrolls': '' },
  );
  host.addEventListener('wheel', (event) => event.stopPropagation());
  const look = { position: 'relative', width: 'max-content', padding: `${EDGE}px` };
  // Solid: what it asks can matter. With the tabindex a press on its background leaves the focus inside.
  const element = popup(host, look, { role: 'menu', tabindex: '-1' }, true);
  const heading = shielded(
    null,
    'div',
    {
      display: 'block',
      flex: 'none',
      padding: '5px 10px 3px',
      fontSize: '12px',
      lineHeight: '18px',
      color: 'var(--candlespan-muted-foreground)',
    },
    { 'aria-hidden': 'true' },
  );
  const guard = createPressGuard();
  const list = openList<Item, ListContent<Item>>(
    element,
    host,
    first,
    {
      arrange: (_, buttons) => element.replaceChildren(heading, ...buttons),
      draw({ name, items }, buttons) {
        heading.textContent = name;
        items.forEach(({ label, icon: path }, i) => {
          const button = buttons[i]!;
          button.setAttribute('role', 'menuitem');
          button.replaceChildren();
          if (path) {
            icon(button, path, { pointerEvents: 'none' });
          }
          shielded(button, 'span', { minWidth: '0', overflowWrap: 'anywhere', pointerEvents: 'none' }).textContent =
            label;
        });
      },
    },
    {
      meant: guard.meant,
      close: () => {
        isOpen = false;
        const focused = focusedIn(host);
        // Not from a field of the page that has it by now.
        question.closed(!focused || focused === host.ownerDocument.body);
      },
      pick: (key) => question.pick(Number(key)),
    },
  );
  let isOpen = true;
  let state: 'new' | 'placed' | 'focused' = 'new';
  let written = JSON.stringify(first);
  guard.opened(false);
  return {
    element: host,
    place({ width, height }) {
      Object.assign(element.style, {
        maxWidth: `${Math.min(WIDEST, width - 2 * EDGES)}px`,
        maxHeight: `${height - 2 * EDGES}px`,
      });
      if (state === 'new') {
        state = 'placed';
      }
      const { x, y } = at;
      const { offsetWidth, offsetHeight } = element;
      const isRight = x + BESIDE + offsetWidth <= width - EDGES;
      return {
        x: isRight ? x + BESIDE : Math.max(EDGES, x - BESIDE - offsetWidth),
        y: Math.max(EDGES, Math.min(y, height - EDGES - offsetHeight)),
      };
    },
    refresh() {
      const newest = content();
      if (!isOpen) {
        return; // by a module that was asked for its title
      }
      if (!newest.items.length) {
        return list.close();
      }
      const next = JSON.stringify(newest);
      if (next !== written) {
        written = next;
        list.setContent(newest);
      }
      // Only now it can be seen, and take the focus.
      if (state !== 'placed') {
        return;
      }
      state = 'focused';
      list.focus();
    },
    close: list.close,
  };
}
