import type { Clock } from '../clock.ts';
import { menuInRow, type MenuButtonContent } from '../controls/menu-button.ts';
import type { MenuItem } from '../controls/menu.ts';
import type { ControlPlace } from '../controls/place.ts';
import { spokenText } from '../controls/spoken.ts';
import type { ModuleChart } from '../module-types.ts';

// In a square of 24.
const CAMERA = 'M4 8h3.5L9 5.5h6L16.5 8H20v11H4zM8.8 13a3.2 3.2 0 1 0 6.4 0 3.2 3.2 0 1 0-6.4 0';
const COPY = 'M9 9h11v11H9zM15 9V4H4v11h5';
const SAVE = 'M12 4v11M7.5 10.5 12 15l4.5-4.5M5 19.5h14';
const DONE = 'M5 12.5l4.5 4.5L19 7.5';

/** Milliseconds: the check mark on the button, and what a trader has to read. */
const SHORT = 2000;
const LONG = 6000;

export interface PictureActions {
  copy(): Promise<void>;
  save(): Promise<void>;
}

export interface PictureControls {
  /** In the language of now. */
  show(place: ControlPlace | false): void;
  end(): void;
}

/** Without a safe connection a page cannot copy, and some browsers can copy only texts. */
export const canCopy = () => typeof ClipboardItem === 'function' && !!navigator.clipboard?.write;

/** The button in the row above the chart, and the same two in the menu of a right click. */
export function pictureControls(chart: ModuleChart, { copy, save }: PictureActions, clock: Clock): PictureControls {
  const { text, notice, reportError } = chart;
  const spoken = spokenText(null, { 'aria-live': 'polite' });
  chart.addElement('over', spoken);
  let place: ControlPlace | false = false;
  let isDone = false;
  let hasLeft = false;
  let later = () => {};

  /** Together, so that no check mark stands beside an error. */
  const tell = (hasWorked: boolean, failure: string | null) => {
    later();
    isDone = hasWorked;
    notice(failure);
    draw();
  };
  const run = (action: () => Promise<void>, done: string, failed: string) => {
    tell(false, null);
    spoken.textContent = '';
    const finish = (failure: string | null, milliseconds: number) => {
      // The module can have gone while the picture was made.
      if (hasLeft) {
        return;
      }
      tell(!failure, failure);
      later = clock.after(milliseconds, () => tell(false, null));
    };
    // In the task of the press: a browser lets a page copy only then.
    void action().then(
      () => {
        spoken.textContent = done;
        finish(null, SHORT);
      },
      (error: unknown) => {
        reportError(error);
        finish(failed, LONG);
      },
    );
  };
  const press = (key: string) =>
    key === 'copy'
      ? run(copy, text('Picture copied'), text('The picture was not copied'))
      : run(save, text('Picture saved'), text('The picture was not saved'));
  const items = (): (MenuItem & { key: 'copy' | 'save' })[] => [
    ...(canCopy() ? [{ key: 'copy', label: text('Copy picture'), icon: COPY } as const] : []),
    { key: 'save', label: text('Save picture'), icon: SAVE },
  ];
  const menu = menuInRow(chart, { width: 200, phone: true, kind: 'icon', pick: press });
  const draw = () => {
    const name = text('Picture of the chart');
    const content: MenuButtonContent = { name, caption: name, icon: isDone ? DONE : CAMERA, items: items() };
    menu.show(place === false ? null : content, place);
  };
  chart.addMenu({
    items: ({ area }) =>
      area === 'plot'
        ? {
            about: 'view',
            items: items().map(({ key, label, icon }) => ({
              key: `${key}-picture`,
              label,
              icon,
              run: () => press(key),
            })),
          }
        : null,
  });

  return {
    show(next) {
      place = next;
      draw();
    },
    end() {
      hasLeft = true;
      later();
      menu.show(null, false);
    },
  };
}
