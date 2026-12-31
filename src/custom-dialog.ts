import { iconButton, nameButton } from './controls/button.ts';
import { contentSettings, type ContentOptions } from './controls/content-options.ts';
import { contentBox } from './controls/content.ts';
import { setText, shielded } from './controls/element.ts';
import { CROSS } from './controls/icons.ts';
import { createModal } from './controls/modal.ts';
import { markOpen } from './controls/open-mark.ts';
import { isOwnEscape } from './controls/own-escape.ts';
import { pageButton } from './controls/page-button.ts';
import type { ChartModule } from './module-types.ts';
import { COVERED } from './page-life.ts';
import type { Language } from './types.ts';

export type { ButtonLook } from './controls/action-button.ts';
export type { Content, CustomChart } from './controls/content.ts';
export type { ButtonOptions } from './controls/page-button.ts';
export type { ChartModule } from './module-types.ts';

export interface CustomDialogOptions<Name extends string = string> extends ContentOptions {
  /** The key of its API, as in `chart.modules.deposit`. Each dialog in a chart needs one of its own. */
  name: Name;
  /**
   * Asked before the trader or your code closes it, and before another dialog of the chart takes its place. `false`, or a
   * promise of it, keeps it open. Until the promise is kept, another dialog opens over this one, so it can ask the
   * question. Not asked when the module or the chart goes, or when the page hides the chart.
   */
  beforeClose?: (() => boolean | void | Promise<boolean | void>) | undefined;
}

export interface CustomDialogApi {
  readonly isOpen: boolean;
  /** Another dialog of the chart that is open is closed first, if its `beforeClose` lets it. */
  open(): void;
  close(): void;
  /**
   * What is missing stays as it is, `undefined` puts an option back to its default. Another `content` is made at once,
   * and `button` is taken as a whole.
   */
  update(changes: Partial<Omit<CustomDialogOptions, 'name'>>): void;
}

type Options = Omit<CustomDialogOptions, 'name'>;

interface OpenDialog {
  readonly isAsking: boolean;
  tryClose(): Promise<boolean>;
}
/** The open dialogs of each chart, the upper one last, by the element that all of them are in. */
const openIn = new WeakMap<ParentNode, readonly OpenDialog[]>();

function withOptions(name: string, current: Partial<Options>, changes: Partial<Options>) {
  const wrong = (reason: string) => new TypeError(`customDialog "${name}": ${reason}`);
  const { options, settings } = contentSettings(wrong, { usualWidth: 360, more: ['beforeClose'] }, current, changes);
  const { beforeClose } = options;
  if (beforeClose !== undefined && typeof beforeClose !== 'function') {
    throw wrong('"beforeClose" must be a function');
  }
  return { options, settings: { ...settings, beforeClose } };
}

/** Something of the page over everything, until it is closed. Throws for a wrong option. */
export function customDialog<const Name extends string>({
  name,
  ...first
}: CustomDialogOptions<Name>): ChartModule<Name, CustomDialogApi> {
  if (typeof name !== 'string' || !name) {
    throw new TypeError('customDialog: "name" must be a text');
  }
  const initial = withOptions(name, {}, first);
  return {
    name,
    attach(chart) {
      const { reportError, text } = chart;
      let { options, settings } = initial;
      let language: Language | undefined;
      let isOpen = false;
      let told = false; // what `onOpenChange` knows
      let home: ParentNode | null = null; // while it is open
      let hasLeft = false;
      let asking: Promise<boolean> | undefined;

      const { dialog, shade, card, layOut: place } = createModal();
      const title = shielded(card, 'div', {
        display: 'block',
        flex: 'none',
        paddingRight: '36px',
        fontSize: '16px',
        fontWeight: '600',
      });
      const box = contentBox(chart, () => void tryClose());
      card.append(box.element);
      // At the end for the Tab key, and for the focus, which should begin with the content.
      const cross = iconButton(card, CROSS);
      Object.assign(cross.style, { position: 'absolute', top: '14px', right: '14px' });

      const layOut = () => place(settings.width);
      const show = () => {
        const name = text(settings.title);
        setText(title, name);
        dialog.setAttribute('aria-label', name);
        nameButton(cross, text('Close'));
        box.speak();
        button.show(settings.button, { open: isOpen });
        if (isOpen) {
          layOut();
        }
      };
      const tell = () => {
        show();
        if (told === isOpen) {
          return;
        }
        told = isOpen;
        try {
          settings.onOpenChange?.(isOpen);
        } catch (error) {
          reportError(error);
        }
      };

      const view = window.visualViewport;
      const end = () => {
        if (!isOpen) {
          return;
        }
        isOpen = false;
        asking = undefined;
        // Not always the upper one: a dialog can close while its question is still open.
        const others = home && openIn.get(home)!.filter((each) => each !== self);
        if (others) {
          openIn.set(home!, others);
        }
        hidden.disconnect();
        for (const type of ['resize', 'scroll']) {
          view?.removeEventListener(type, layOut);
        }
        // The browser gives the focus back to what had it.
        dialog.close();
        dialog.style.display = 'none';
        if (!settings.keep || hasLeft) {
          box.clear();
        }
        tell();
      };

      /** Whether it may close, which is asked once at a time. Whoever asks meanwhile gets the same answer. */
      const mayClose = async (): Promise<boolean> => {
        try {
          return (await settings.beforeClose!()) !== false;
        } catch (error) {
          reportError(error);
          return false;
        }
      };
      const tryClose = (): Promise<boolean> => {
        if (!isOpen) {
          return Promise.resolve(true);
        }
        if (!settings.beforeClose) {
          end();
          return Promise.resolve(true);
        }
        if (asking) {
          return asking;
        }
        let answer!: (may: boolean) => void;
        // Before it is asked: `beforeClose` can call `close()`, or open another dialog.
        const own = (asking = new Promise((resolve) => (answer = resolve)));
        void mayClose().then((may) => {
          // The page can have hidden the chart meanwhile. Then the answer is not about a dialog that is open again.
          if (asking === own) {
            asking = undefined;
            if (may) {
              end();
            }
          }
          // Whoever waited for it to close would close the one that is open now.
          answer(may && !isOpen);
        });
        return own;
      };
      const self: OpenDialog = {
        get isAsking() {
          return asking !== undefined;
        },
        tryClose,
      };
      // Such as the page that goes to another tab of its own. Nobody could see and close it, and the page would take no input.
      const hidden = new ResizeObserver(() => dialog.getClientRects().length || end());

      const begin = () => {
        if (isOpen || hasLeft) {
          return;
        }
        // Or the release after it would move something to a price that nobody sees any more.
        window.dispatchEvent(new Event(COVERED));
        isOpen = true;
        home = dialog.parentNode;
        if (home) {
          openIn.set(home, [...(openIn.get(home) ?? []), self]);
        }
        layOut();
        if (!box.isFilled) {
          box.fill(settings.content);
        }
        // The content can have closed it already.
        if (!isOpen) {
          return;
        }
        markOpen(dialog);
        if (dialog.isConnected) {
          dialog.showModal();
        }
        if (!dialog.getClientRects().length) {
          // Nobody could see it, and the page would not take any input.
          reportError(new Error(`customDialog "${name}" cannot open: the chart is hidden`));
          return end();
        }
        for (const type of ['resize', 'scroll']) {
          view?.addEventListener(type, layOut);
        }
        hidden.observe(dialog);
        tell();
      };
      const open = () => {
        if (isOpen) {
          return;
        }
        const other = dialog.parentNode && openIn.get(dialog.parentNode)?.at(-1);
        if (other && !other.isAsking) {
          void other.tryClose().then((may) => may && open());
        } else {
          begin();
        }
      };

      shade.addEventListener('click', () => void tryClose());
      cross.addEventListener('click', () => void tryClose());
      dialog.addEventListener('keydown', (event) => {
        if (!isOwnEscape(dialog, event)) {
          return;
        }
        // The browser would close it without asking at the second one. And it is no key for a page around it.
        event.preventDefault();
        event.stopPropagation();
        void tryClose();
      });
      // The Back of Android, for example.
      dialog.addEventListener('cancel', (event) => {
        if (event.target !== dialog) {
          return;
        }
        event.preventDefault();
        void tryClose();
      });
      dialog.addEventListener('close', (event) => {
        // It comes later, so the dialog can be open again.
        if (event.target !== dialog || !isOpen || dialog.open) {
          return;
        }
        // The browser has closed it without asking, or a form in it with `method="dialog"`.
        if (settings.beforeClose) {
          dialog.showModal();
        }
        void tryClose();
      });

      const button = pageButton(chart, open);
      chart.addElement('over', dialog);
      chart.watch((state) => {
        if (state.language === language) {
          return;
        }
        ({ language } = state);
        show();
      });
      return {
        api: {
          get isOpen() {
            return isOpen;
          },
          open,
          close: () => void tryClose(),
          update(changes) {
            const before = settings;
            ({ options, settings } = withOptions(name, options, changes));
            show();
            if (box.isFilled && settings.content !== before.content) {
              box.fill(settings.content);
            } else if (!isOpen && !settings.keep) {
              box.clear();
            }
          },
        },
        cleanup() {
          hasLeft = true;
          end();
          box.clear();
        },
      };
    },
  };
}
