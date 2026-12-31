import { FONT, hasTouch, iconButton, nameButton } from '../controls/button.ts';
import { shielded } from '../controls/element.ts';
import { CROSS } from '../controls/icons.ts';
import { markItem, popup } from '../controls/popup.ts';
import { spokenText } from '../controls/spoken.ts';
import type { ModuleChart } from '../module-types.ts';
import { because } from '../tell-page.ts';

/** Older ones are in the list. */
const MOST = 3;
const TONE = 0.35; // seconds

export interface News {
  readonly id: string;
  /** "ACME reached 103.00" */
  readonly title: string;
  /** "Sell half · At 103.20, Dec 28, 14:06:12 UTC" */
  readonly detail: string;
}

export interface NotifyParts {
  readonly chart: Pick<ModuleChart, 'main' | 'text' | 'reportError' | 'focus'>;
  /** A press on one of them. */
  open(): void;
  /** A switch is another one. */
  changed(): void;
}

export interface Notify {
  /** Both are off until a trader turns them on, for this visit. */
  readonly sound: boolean;
  readonly browser: boolean;
  /** Whether this browser can. */
  readonly hasBrowser: boolean;
  setSound(isOn: boolean): void;
  setBrowser(isOn: boolean): void;
  fired(news: News): void;
  /** The account is another one. */
  clear(): void;
  leave(): void;
}

/** What tells a trader that an alert has fired: a card on the chart until it is closed, and what they have turned on. */
export function notifyOn({ chart, open, changed }: NotifyParts): Notify {
  const { text, reportError } = chart;
  const host = shielded(null, 'div', {
    display: 'none',
    position: 'relative',
    width: 'min(300px, var(--candlespan-width, 300px))',
  });
  const card = popup(host, { position: 'relative', padding: '6px', gap: '2px' }, { 'data-part': 'alert-news' });
  // Always there: a live region that appears together with its text is not announced.
  const spoken = spokenText(null, { role: 'status' });
  let news: readonly News[] = [];
  let audio: AudioContext | null = null;
  let [sound, browser] = [false, false];
  /** How often the switch for the browser was pressed: an answer counts only for the last press. */
  let presses = 0;
  const shown = new Set<Notification>();
  const hasBrowser = typeof Notification === 'function' && isSecureContext;

  // The chart would take the press for one on the plot.
  for (const type of ['pointerdown', 'mousedown', 'touchstart', 'click'] as const) {
    host.addEventListener(type, (event) => event.stopPropagation());
  }

  const draw = () => {
    host.style.display = news.length ? 'block' : 'none';
    card.replaceChildren(
      ...news.map(({ id, title, detail }) => {
        const row = shielded(null, 'div', { display: 'flex', alignItems: 'center', gap: '4px' });
        const words = shielded(
          row,
          'button',
          {
            ...FONT,
            display: 'block',
            flex: '1',
            minWidth: '0',
            padding: '4px 8px',
            textAlign: 'left',
            cursor: 'pointer',
            overflowWrap: 'anywhere',
            border: '0',
            background: 'transparent',
          },
          { type: 'button' },
        );
        shielded(words, 'span', {
          display: 'block',
          fontWeight: '600',
          fontVariantNumeric: 'tabular-nums',
        }).textContent = title;
        shielded(words, 'span', {
          display: 'block',
          color: 'var(--candlespan-muted-foreground)',
          fontSize: '12px',
          lineHeight: '16px',
        }).textContent = detail;
        words.addEventListener('focus', () => words.matches(':focus-visible') && markItem(words, 'next'));
        words.addEventListener('blur', () => markItem(words, 'none'));
        words.addEventListener('click', () => {
          close(id);
          open();
        });
        const cross = iconButton(row, CROSS);
        if (hasTouch()) {
          Object.assign(cross.style, { width: '44px', height: '44px' });
        }
        nameButton(cross, `${text('Close')}: ${title}`);
        cross.addEventListener('click', () => {
          close(id);
          chart.focus();
        });
        return row;
      }),
    );
  };
  const close = (id: string) => {
    news = news.filter((each) => each.id !== id);
    draw();
  };

  const tone = () => {
    if (!audio) {
      return;
    }
    try {
      const [oscillator, volume] = [audio.createOscillator(), audio.createGain()];
      const start = audio.currentTime;
      oscillator.frequency.value = 880;
      volume.gain.setValueAtTime(0.15, start);
      volume.gain.exponentialRampToValueAtTime(0.001, start + TONE);
      oscillator.connect(volume).connect(audio.destination);
      oscillator.start(start);
      oscillator.stop(start + TONE);
    } catch (cause) {
      reportError(because('alerts: no sound', cause));
    }
  };
  const setSound = (isOn: boolean) => {
    sound = isOn;
    if (!isOn) {
      void audio?.close().catch(() => {});
      audio = null;
      return;
    }
    // Only a press may begin a sound, and this one lets a trader hear it.
    audio ??= new AudioContext();
    const own = audio;
    own.resume().then(
      () => own === audio && tone(),
      () => {
        if (own !== audio) {
          return;
        }
        setSound(false);
        changed();
      },
    );
  };
  const setBrowser = (isOn: boolean) => {
    const own = ++presses;
    browser = false;
    if (!isOn || !hasBrowser) {
      return;
    }
    void Promise.resolve(Notification.requestPermission()).then((answer) => {
      if (own !== presses) {
        return;
      }
      browser = answer === 'granted';
      changed();
    });
  };

  const remove = [
    chart.main.addElement(host, ({ width, legendHeight }) => ({
      x: Math.max(8, width - host.offsetWidth - 12),
      y: legendHeight + 8,
    })),
    chart.main.addElement(spoken, () => ({ x: 0, y: 0 })),
  ];
  const clear = () => {
    news = [];
    spoken.textContent = '';
    for (const each of shown) {
      each.close();
    }
    shown.clear();
    // The next person has not asked for them.
    setSound(false);
    setBrowser(false);
    draw();
  };

  return {
    hasBrowser,
    get sound() {
      return sound;
    },
    get browser() {
      return browser;
    },
    setSound,
    setBrowser,
    clear,
    fired(next) {
      news = [next, ...news.filter(({ id }) => id !== next.id)].slice(0, MOST);
      draw();
      spoken.textContent = `${next.title}. ${next.detail}`;
      tone();
      if (!browser) {
        return;
      }
      try {
        // Two tabs with the same alert show it once.
        shown.add(new Notification(next.title, { body: next.detail, tag: next.id }));
      } catch (cause) {
        // Chrome on Android has them only for a service worker.
        browser = false;
        reportError(because('alerts: no notification of the browser', cause));
        changed();
      }
    },
    leave() {
      clear();
      for (const each of remove) {
        each();
      }
    },
  };
}
