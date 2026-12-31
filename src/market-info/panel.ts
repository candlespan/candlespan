import { button, FONT, iconButton, nameButton } from '../controls/button.ts';
import { focusedIn, setText, shielded } from '../controls/element.ts';
import { CROSS, icon } from '../controls/icons.ts';
import { isElement } from '../controls/place.ts';
import { spokenText } from '../controls/spoken.ts';
import type { MarketTimes } from './days.ts';
import { hourRows } from './hour-rows.ts';
import type { Settings } from './options.ts';
import type { Fact, MarketNow, MarketState, OurRow } from './types.ts';
import {
  duration,
  isOtherClock,
  clockIn,
  momentIn,
  ownTime,
  stateName,
  stepsOf,
  valueOf,
  zoneIn,
  type Clocks,
  type Words,
} from './words.ts';

const WIDTH = 296;
const MUTED = 'var(--candlespan-muted-foreground)';
const SMALL = { fontSize: '12px', lineHeight: '16px', color: MUTED };
const ROW = {
  display: 'grid',
  gridTemplateColumns: 'auto 1fr',
  gap: '0 12px',
  padding: '2px 6px',
  margin: '0 -6px',
  minHeight: '24px',
};

const DOUBT = 'data-doubt';

const RING = 'M3 8a5 5 0 1 0 10 0 5 5 0 1 0-10 0';
const HALT = 'M8 2.6 13.8 13H2.2zM8 6.6v2.8M8 11.3v.01';

export interface View {
  /** The short name of the symbol. */
  readonly name: string;
  readonly now: MarketNow;
  readonly times: MarketTimes | null;
  readonly tickSize: number | null;
  readonly currency: string | undefined;
  readonly clocks: Clocks;
  readonly settings: Settings;
  readonly words: Words;
}

export interface MarketPanel {
  readonly element: HTMLElement;
  show(view: View): void;
  focus(): void;
}

/** The facts beside the chart. Writes a part of it anew only when that part has changed, so a selected text and the focus stay. */
export function createPanel(close: () => void, retry: () => void): MarketPanel {
  const element = shielded(
    null,
    'section',
    {
      display: 'flex',
      flexDirection: 'column',
      position: 'relative',
      width: '100%',
      ...FONT,
      fontVariantNumeric: 'tabular-nums',
    },
    { 'data-part': 'market-info' },
  );
  const body = shielded(element, 'div', { display: 'block', padding: '12px 14px 14px' });
  // Gives the panel its width beside the chart, and what is in it has no say in that.
  shielded(body, 'div', { display: 'block', width: `${WIDTH - 28}px`, maxWidth: '100%', height: '0' });
  const inner = shielded(body, 'div', { display: 'block', width: '0', minWidth: '100%', overflowWrap: 'anywhere' });
  const title = shielded(
    inner,
    'div',
    { display: 'block', paddingRight: '36px', fontSize: '14px', fontWeight: '600', outline: 'none' },
    {
      role: 'heading',
      'aria-level': '2',
      tabindex: '-1',
    },
  );
  const part = () => shielded(inner, 'div', { display: 'block' });
  const [who, state, hours, facts] = [part(), part(), part(), part()];
  const pinned = shielded(element, 'div', {
    display: 'none',
    position: 'sticky',
    bottom: '0',
    padding: '10px 14px',
    overflowWrap: 'anywhere',
    whiteSpace: 'pre-line',
    borderTop: '1px solid var(--candlespan-border)',
    background: 'var(--candlespan-popover)',
  });
  // At the end for the Tab key, which should begin with what there is to read.
  const cross = iconButton(element, CROSS);
  Object.assign(cross.style, { position: 'absolute', top: '8px', right: '8px' });
  cross.addEventListener('click', close);
  element.addEventListener('keydown', (event) => {
    if (event.key !== 'Escape') {
      return;
    }
    // Not for the page: the same Escape could close the dialog that the chart is in.
    event.preventDefault();
    event.stopPropagation();
    close();
  });

  const written = new Map<HTMLElement, string>();
  let doubtful = ''; // what a screen reader says for ≈
  /** `key`: all that `fill` depends on. */
  const draw = (into: HTMLElement, key: unknown, fill: () => void) => {
    const next = JSON.stringify(key);
    if (written.get(into) === next) {
      return;
    }
    written.set(into, next);
    const controls = () => [...into.querySelectorAll<HTMLElement>('a, button')];
    const focused = controls().indexOf(focusedIn(into) as HTMLElement);
    into.replaceChildren();
    fill();
    for (const sign of into.querySelectorAll(`[${DOUBT}]`)) {
      sign.textContent = doubtful;
    }
    if (focused >= 0) {
      (controls()[focused] ?? title).focus({ preventScroll: true });
    }
  };

  const show = (view: View) => {
    const { name, now, times, settings, words, clocks, tickSize, currency } = view;
    const { text, locale } = words;
    const { info, state: market, timezone } = now;
    const { without, onLink } = settings;
    doubtful = text('not certain');
    const language = [locale, doubtful];

    setText(title, name);
    element.setAttribute('aria-label', `${text('Market info')}, ${name}`);
    nameButton(cross, text('Close'));

    const place = [info?.exchange, info?.kind && text(info.kind)].filter(Boolean).join(' · ');
    draw(who, [info?.description, place], () => {
      if (info?.description) {
        write(who, info.description);
      }
      if (place) {
        write(who, place, { color: MUTED });
      }
    });

    const lines = market ? stepLines(market, clocks, words) : [];
    const isShown = !without.includes('state');
    const doubt = answerText(now, clocks, words);
    draw(state, [market, now.answer, lines, isShown, doubt, language], () => {
      if (isShown && market && market.is !== 'unknown') {
        const row = shielded(
          state,
          'div',
          { display: 'flex', alignItems: 'center', gap: '8px', marginTop: '12px', fontSize: '14px', fontWeight: '600' },
          { 'data-part': 'market-state' },
        );
        drawMark(row, market.is);
        write(row, `${market.certain ? '' : '≈ '}${stateName(market, words)}`);
        const indent = { paddingLeft: '24px' };
        if (market.reason) {
          write(state, text(market.reason), indent);
        }
        lines.forEach((line, i) => write(state, line, i === lines.length - 1 ? { ...indent, color: MUTED } : indent));
      }
      if (now.answer === 'waiting') {
        write(state, text('Loading'), { marginTop: '12px', color: MUTED });
      }
      if (!doubt) {
        return;
      }
      const row = shielded(state, 'div', {
        display: 'flex',
        alignItems: 'center',
        gap: '8px',
        marginTop: '12px',
        padding: '8px 10px',
        border: '1px solid var(--candlespan-border)',
        borderRadius: 'var(--candlespan-radius)',
      });
      write(row, doubt, { flex: '1' });
      const again = button(row);
      again.textContent = text('Retry');
      again.addEventListener('click', () => {
        // Safari does not give it to a pressed button, and then it would not stay in the panel.
        again.focus({ preventScroll: true });
        retry();
      });
    });

    const rows = times && timezone ? hourRows(now, times, clocks.now, timezone, words) : [];
    const hasHours =
      !without.includes('hours') && now.symbolId !== null && (now.answer !== 'waiting' || now.days.length > 0);
    draw(hours, [hasHours, rows, timezone, language], () => {
      if (!hasHours) {
        return;
      }
      const head = shielded(hours, 'div', {
        display: 'flex',
        gap: '12px',
        justifyContent: 'space-between',
        margin: '14px 0 4px',
        ...SMALL,
      });
      write(head, text('Trading hours'), { fontWeight: '600' });
      if (!times || !timezone) {
        return write(hours, text('Hours are not known'));
      }
      write(head, zoneIn(clocks.now, timezone, words), { textAlign: 'right' });
      if (!rows) {
        return write(hours, text('Open around the clock'));
      }
      const table = shielded(
        hours,
        'div',
        { display: 'block' },
        { role: 'table', 'aria-label': text('Trading hours') },
      );
      for (const { label, value, detail, isOn, certain } of rows) {
        const row = shielded(
          table,
          'div',
          { ...ROW, borderRadius: '6px', background: isOn ? 'var(--candlespan-accent)' : 'none' },
          { role: 'row' },
        );
        if (isOn) {
          row.setAttribute('aria-current', 'time');
        }
        write(row, label, value ? {} : { fontWeight: '500' }, { role: 'rowheader' });
        if (value) {
          write(row, `${certain ? '' : '≈ '}${value}`, { textAlign: 'right' }, { role: 'cell' });
        }
        if (detail) {
          write(row, detail, { gridColumn: '1 / 3', ...SMALL }, { role: 'cell' });
        }
      }
    });

    const isDoubtful = market?.certain === false || (hasHours && rows?.some(({ certain }) => !certain));
    const replaced = new Set(info?.groups?.flatMap(({ rows }) => rows?.map(({ replaces }) => replaces) ?? []));
    const hasRow = (row: OurRow) => !without.includes(row) && !replaced.has(row);
    const ours: Fact[] = [
      ...(info?.base && hasRow('base') ? [{ label: 'Base currency', value: info.base }] : []),
      ...(currency && hasRow('currency') ? [{ label: 'Price currency', value: currency }] : []),
      ...(tickSize !== null && hasRow('step') ? [{ label: 'Price step', value: tickSize }] : []),
    ];
    draw(facts, [isDoubtful, ours, info?.groups, timezone, language, Boolean(onLink)], () => {
      if (isDoubtful) {
        write(facts, text('≈ Not certain: a holiday or a halt could be missing'), { padding: '4px 0', ...SMALL });
      }
      for (const { title, text: about, rows = [] } of [
        { title: undefined, text: undefined, rows: ours },
        ...(info?.groups ?? []),
      ]) {
        const group = shielded(facts, 'div', { display: 'block', marginTop: '14px' });
        if (title) {
          write(
            group,
            text(title),
            { ...SMALL, fontWeight: '600', marginBottom: '4px' },
            { role: 'heading', 'aria-level': '3' },
          );
        }
        if (about) {
          write(group, text(about));
        }
        if (rows.length) {
          drawFacts(group, rows, now.symbolId!, view);
        }
      }
    });

    const { pinned: warning } = settings;
    pinned.style.display = warning === undefined ? 'none' : 'block';
    if (isElement(warning)) {
      if (pinned.firstChild !== warning) {
        pinned.replaceChildren(warning);
      }
    } else {
      setText(pinned, warning === undefined ? '' : text(warning));
    }
  };

  return { element, show, focus: () => title.focus({ preventScroll: true }) };
}

/** The lines below the state: what comes next, and at the end how long that is and when it is for the trader. */
function stepLines(state: MarketState, clocks: Clocks, words: Words): string[] {
  const { now, zone, own } = clocks;
  const steps = stepsOf(state, words);
  const last = steps.at(-1);
  if (!last) {
    return [];
  }
  const { time } = last.moment;
  const length = words.text('in {duration}', { duration: duration(time - now, words) });
  return [
    ...steps.map(({ moment, say }) =>
      say(`${moment.certain ? '' : '≈ '}${momentIn(moment.time, zone, now, words, true)}`),
    ),
    isOtherClock(time, { zone, own }) ? `${length} · ${ownTime(time, clocks, words)}` : length,
  ];
}

/** Why what is shown can be old or missing, or null. */
function answerText({ answer, answered }: MarketNow, { zone, now }: Clocks, words: Words): string | null {
  if (answer === 'failed') {
    return words.text('Market info could not be loaded');
  }
  if (answer !== 'old' || answered === null) {
    return null;
  }
  const time = now - answered < 43_200_000 ? clockIn(answered, zone) : momentIn(answered, zone, now, words, true);
  return words.text('From {time}, could not be loaded again', { time });
}

function drawMark(parent: HTMLElement, is: MarketState['is']): void {
  const style =
    is === 'open' ? { fill: 'currentColor' } : is === 'halted' ? { color: 'var(--candlespan-destructive)' } : {};
  const isPartly = is === 'before' || is === 'after' || is === 'night';
  icon(parent, is === 'halted' ? HALT : isPartly ? `${RING}M8 8h.01M6.6 8h2.8` : RING, style);
}

function drawFacts(
  group: HTMLElement,
  rows: readonly Fact[],
  symbolId: string,
  { settings: { onLink }, clocks: { zone }, words }: View,
): void {
  const list = shielded(group, 'dl', { display: 'block', margin: '0' });
  for (const fact of rows) {
    const { label, detail, link } = fact;
    const row = shielded(list, 'div', ROW);
    write(row, words.text(label), { color: MUTED }, {}, 'dt');
    const value = valueOf(fact, zone, words);
    const right = { textAlign: 'right' };
    if (!link) {
      write(row, value, right, {}, 'dd');
    } else {
      drawLink(
        shielded(row, 'dd', { display: 'block', margin: '0', ...right }),
        value,
        link,
        onLink && (() => onLink(link, symbolId)),
      );
    }
    if (detail) {
      write(row, words.text(detail), { gridColumn: '1 / 3', margin: '0', ...SMALL }, {}, 'dd');
    }
  }
}

/** Beside the page, or a button for a page that opens it itself. */
function drawLink(parent: HTMLElement, value: string, link: string, open: (() => void) | undefined): void {
  const look = {
    display: 'inline',
    padding: '0',
    background: 'none',
    textDecoration: 'underline',
    textUnderlineOffset: '2px',
    cursor: 'pointer',
  };
  const element = open
    ? shielded(parent, 'button', look, { type: 'button' })
    : shielded(parent, 'a', look, { href: link, target: '_blank', rel: 'noopener noreferrer' });
  element.textContent = value;
  if (open) {
    element.addEventListener('click', open);
  }
  const ring = (isOn: boolean) => () =>
    (element.style.outline = isOn && element.matches(':focus-visible') ? '3px solid var(--candlespan-halo)' : 'none');
  element.addEventListener('focus', ring(true));
  element.addEventListener('blur', ring(false));
}

/** A line of text. A screen reader gets words for the sign ≈ in it. */
function write(
  parent: HTMLElement,
  text: string,
  style: Partial<CSSStyleDeclaration> = {},
  attributes: Record<string, string> = {},
  tag: 'div' | 'dt' | 'dd' = 'div',
): void {
  const element = shielded(parent, tag, { display: 'block', margin: '0', minWidth: '0', ...style }, attributes);
  const at = text.indexOf('≈');
  if (at < 0) {
    element.textContent = text;
    return;
  }
  element.append(text.slice(0, at));
  shielded(element, 'span', {}, { 'aria-hidden': 'true' }).textContent = '≈';
  spokenText(element, { [DOUBT]: '' });
  element.append(text.slice(at + 1));
}
