import { iconButton, nameButton } from './controls/button.ts';
import { contentSettings, type ContentOptions } from './controls/content-options.ts';
import { contentBox } from './controls/content.ts';
import { focusedIn, setText, shielded } from './controls/element.ts';
import { CROSS } from './controls/icons.ts';
import { markOpen } from './controls/open-mark.ts';
import { isOwnEscape } from './controls/own-escape.ts';
import { pageButton } from './controls/page-button.ts';
import { isElement } from './controls/place.ts';
import type { ChartModule } from './module-types.ts';
import type { Language } from './types.ts';

export type { ButtonLook } from './controls/action-button.ts';
export type { Content, CustomChart } from './controls/content.ts';
export type { ButtonOptions } from './controls/page-button.ts';
export type { ChartModule } from './module-types.ts';

export interface CustomPanelOptions<Name extends string = string> extends ContentOptions {
  /** The key of its API, as in `chart.modules.news`. Each panel in a chart needs one of its own. */
  name: Name;
  /** 'side': beside the chart, or below a narrow one. Or an element of the page. Default 'side'. */
  place?: 'side' | HTMLElement | undefined;
  /** From the start. Default false. */
  open?: boolean | undefined;
}

export interface CustomPanelApi {
  readonly isOpen: boolean;
  open(): void;
  close(): void;
  /**
   * What is missing stays as it is, `undefined` puts an option back to its default. Another `content` is made at once,
   * and `button` is taken as a whole.
   */
  update(changes: Partial<Omit<CustomPanelOptions, 'name' | 'open'>>): void;
}

type Options = Omit<CustomPanelOptions, 'name' | 'open'>;

function withOptions(name: string, current: Partial<Options>, changes: Partial<Options>) {
  const wrong = (reason: string) => new TypeError(`customPanel "${name}": ${reason}`);
  const { options, settings } = contentSettings(wrong, { usualWidth: 280, more: ['place'] }, current, changes);
  const { place = 'side' } = options;
  if (place !== 'side' && !isElement(place)) {
    throw wrong('"place" must be "side" or an element of the page');
  }
  return { options, settings: { ...settings, place } };
}

/** Something of the page beside the chart, or below a narrow one. Throws for a wrong option. */
export function customPanel<const Name extends string>({
  name,
  open: isOpenAtFirst = false,
  ...first
}: CustomPanelOptions<Name>): ChartModule<Name, CustomPanelApi> {
  if (typeof name !== 'string' || !name) {
    throw new TypeError('customPanel: "name" must be a text');
  }
  const initial = withOptions(name, {}, first);
  if (typeof isOpenAtFirst !== 'boolean') {
    throw new TypeError(`customPanel "${name}": "open" must be true or false`);
  }
  return {
    name,
    attach(chart) {
      const { addElement, reportError, text, watch } = chart;
      let { options, settings } = initial;
      let takeOff: (() => void) | undefined; // while it is open
      let language: Language | undefined;
      const isOpen = () => takeOff !== undefined;

      const panel = shielded(
        null,
        'section',
        {
          display: 'flex',
          flexDirection: 'column',
          position: 'relative',
          width: '100%',
          gap: '10px',
          padding: '12px',
          fontSize: '13px',
          lineHeight: '20px',
          boxShadow: '0 1px 0 var(--candlespan-border)', // a line to the next one
        },
        { 'data-part': 'panel' },
      );
      // Gives the panel its width beside the chart, and takes what there is below it. What is in it has no say in that.
      const strut = shielded(panel, 'div', {
        display: 'block',
        flex: 'none',
        maxWidth: '100%',
        height: '0',
        marginBottom: '-10px',
      });
      const filling = { width: '0', minWidth: '100%', boxSizing: 'border-box', overflowWrap: 'anywhere' } as const;
      const title = shielded(panel, 'div', {
        display: 'block',
        flex: 'none',
        paddingRight: '36px',
        fontSize: '14px',
        fontWeight: '600',
        ...filling,
      });
      const box = contentBox(chart, () => close());
      Object.assign(box.element.style, filling);
      panel.append(box.element);
      // At the end for the Tab key, which should begin with the content.
      const cross = iconButton(panel, CROSS);
      Object.assign(cross.style, { position: 'absolute', top: '8px', right: '8px' });
      cross.addEventListener('click', () => close());
      panel.addEventListener('keydown', (event) => {
        if (!isOwnEscape(panel, event)) {
          return;
        }
        // Not for the page: the same Escape could close the dialog that the chart is in.
        event.preventDefault();
        event.stopPropagation();
        close();
      });

      const button = pageButton(chart, () => (isOpen() ? close() : open()));
      const show = () => {
        const name = text(settings.title);
        setText(title, name);
        panel.setAttribute('aria-label', name);
        strut.style.width = `${settings.width - 24}px`;
        nameButton(cross, text('Close'));
        box.speak();
        button.show(settings.button, { open: isOpen() });
      };
      const tell = () => {
        show();
        try {
          settings.onOpenChange?.(isOpen());
        } catch (error) {
          reportError(error);
        }
      };
      // It can have been closed again, by `onOpenChange` for example.
      const fill = () => {
        if (isOpen() && !box.isFilled) {
          box.fill(settings.content);
        }
      };
      const open = () => {
        if (takeOff) {
          return;
        }
        markOpen(panel);
        takeOff = addElement(settings.place, panel);
        tell();
        // One that is open from the start comes into the page only after this. Content that measures itself needs that.
        if (panel.isConnected) {
          fill();
        } else {
          queueMicrotask(fill);
        }
      };
      const close = () => {
        if (!takeOff) {
          return;
        }
        const off = takeOff;
        takeOff = undefined;
        // Before the panel goes: then the chart would have it.
        if (settings.button && panel.contains(focusedIn(panel))) {
          button.element.focus({ preventScroll: true });
        }
        off();
        if (!settings.keep) {
          box.clear();
        }
        tell();
      };

      watch((state) => {
        if (state.language === language) {
          return;
        }
        ({ language } = state);
        show();
      });
      if (isOpenAtFirst) {
        open();
      }
      return {
        api: {
          get isOpen() {
            return isOpen();
          },
          open,
          close,
          update(changes) {
            const before = settings;
            ({ options, settings } = withOptions(name, options, changes));
            if (takeOff && settings.place !== before.place) {
              takeOff();
              takeOff = addElement(settings.place, panel);
            }
            show();
            if (box.isFilled && settings.content !== before.content) {
              box.fill(settings.content);
            } else if (!isOpen() && !settings.keep) {
              box.clear();
            }
          },
        },
        cleanup() {
          takeOff = undefined;
          box.clear();
        },
      };
    },
  };
}
