import { hasTouch } from '../controls/button.ts';
import { shielded } from '../controls/element.ts';
import { toggle, type Toggle } from '../controls/toggle.ts';
import { drawMark } from './mark.ts';
import type { Scene } from './scene.ts';

/** One switch for each kind, and `changed` gets those that are off. */
export function kindSwitches(changed: (hidden: readonly string[]) => void): {
  readonly element: HTMLElement;
  show(scene: Scene | null): void;
} {
  const element = shielded(
    null,
    'div',
    { display: 'none', flex: 'none', gridTemplateColumns: 'repeat(auto-fill, minmax(148px, 1fr))', gap: '0 24px' },
    { role: 'group' },
  );
  let toggles = new Map<string, Toggle>();
  let written = '';
  return {
    element,
    /** Null: there is nothing to choose. */
    show(scene) {
      const isShown = scene !== null && !scene.isFixed && scene.available.length > 0;
      element.style.display = isShown ? 'grid' : 'none';
      if (!isShown) {
        return;
      }
      const { available, hidden, looks, words } = scene;
      element.setAttribute('aria-label', words.text('Kinds'));
      const next = JSON.stringify(available.map((kind) => [kind, looks.label(kind), looks.mark(kind)]));
      if (next !== written) {
        written = next;
        element.replaceChildren();
        toggles = new Map(
          available.map((kind) => {
            const row = shielded(element, 'label', {
              display: 'flex',
              alignItems: 'center',
              gap: '8px',
              minWidth: '0',
              minHeight: hasTouch() ? '44px' : '32px',
              cursor: 'pointer',
            });
            drawMark(row, kind, null, scene);
            shielded(row, 'span', { display: 'block', minWidth: '0', overflowWrap: 'anywhere' }).textContent =
              looks.label(kind);
            return [
              kind,
              toggle(row, {}, () => changed([...toggles].filter(([, { isOn }]) => !isOn).map(([each]) => each))),
            ];
          }),
        );
      }
      for (const [kind, each] of toggles) {
        if (each.isOn === hidden.includes(kind)) {
          each.isOn = !hidden.includes(kind);
        }
      }
    },
  };
}
