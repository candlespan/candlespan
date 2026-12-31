import { button, hasTouch, nameButton } from '../controls/button.ts';
import { choice } from '../controls/choice.ts';
import { hasDatePicker, openDatePicker } from '../controls/date-picker.ts';
import { setText, shielded } from '../controls/element.ts';
import { field } from '../controls/field.ts';
import { isOfInputMethod } from '../controls/input-method.ts';
import { reasonAgainst, type Field } from '../controls/inputs.ts';
import { plainSigns, readPrice, typedPrice } from '../controls/price-text.ts';
import { writeNumber } from '../controls/write-number.ts';
import { settingsField } from '../controls/settings-field.ts';
import type { SmallDialog } from '../controls/small-dialog.ts';
import { setState } from '../controls/state.ts';
import { intervalMs, isInterval } from '../interval.ts';
import type { ModuleChart } from '../module-types.ts';
import { decimalsOf } from '../scale/price-labels.ts';
import { formatTime } from '../scale/time-labels.ts';
import type { ChartState, Interval } from '../types.ts';
import type { ChartDrawings } from './chart/chart-drawings.ts';
import { clockOf, pointAtClock, type ClockTime } from './chart/clock.ts';
import { toTick } from './chart/points.ts';
import { openPanel } from './panel.ts';
import { isLonger } from './starts.ts';
import { numbersIn, timeOf, type AnyTool, type DrawingInput } from './tools/define.ts';
import type { DrawingPoint } from './types.ts';
import { undoInside } from './undo-key.ts';

const [FIRST_DAY, LAST_DAY] = ['1900-01-01', '2099-12-31'];

export interface DrawingForm {
  readonly key: string;
  /** What the drawing has now, whoever changed it. What somebody is typing stays. */
  show(): void;
  close(): void;
}

const COLUMNS = {
  display: 'grid',
  gridTemplateColumns: 'minmax(0, 2fr) minmax(0, 3fr)',
  alignItems: 'center',
  gap: '12px',
};
const QUIET = { fontSize: '12px', color: 'var(--candlespan-muted-foreground)' };

interface Line {
  readonly element: HTMLElement;
  show(isLocked: boolean): void;
}

/** The exact prices and times of the points of a drawing, and its inputs. Null: there is no picture yet. */
export function openForm(
  chart: Pick<ModuleChart, 'main' | 'text'>,
  drawings: ChartDrawings,
  state: () => Pick<ChartState, 'timezone' | 'language' | 'info'>,
  key: string,
  closed: () => void,
): DrawingForm | null {
  const { text } = chart;
  const drawing = drawings.find(key);
  const tool = drawing && drawings.toolOf(drawing);
  if (!tool || !drawings.scene) {
    return null;
  }
  const locale = state().language.locale;
  const zone = () => state().timezone ?? 'UTC';
  const scene = () => drawings.scene!;
  const now = () => drawings.find(key)!;
  let picker: SmallDialog | undefined;
  let isClosed = false;

  const panel = openPanel(chart, 'drawing-form', text(tool.name), () => {
    isClosed = true;
    picker?.close();
    closed();
  });
  const { body, root } = panel;
  undoInside(root, drawings);
  const lines: Line[] = [];
  let first: HTMLElement | undefined;

  /** Two fields side by side, each below its name. */
  const pairs = new Set<HTMLElement>();

  const addRow = (parent: HTMLElement, name: string) => {
    const isPair = pairs.has(parent);
    const box = shielded(parent, 'div', { display: 'block', padding: isPair ? '0' : '4px 14px' });
    const row = shielded(box, 'label', isPair ? { display: 'grid', gap: '2px', ...QUIET } : COLUMNS);
    shielded(row, 'span', { overflowWrap: 'anywhere' }).textContent = name;
    return { box, row };
  };

  /** `take` says why a text does not fit, or null. `live`: with every letter, as one step of the undo, else once it is done. */
  const addField = (
    parent: HTMLElement,
    name: string,
    attributes: Record<string, string>,
    read: () => string,
    take: (typed: string, gesture?: object) => string | null,
    live = false,
  ) => {
    const { box, row } = addRow(parent, name);
    const input = field(
      row,
      { ...(hasTouch() && { fontSize: '16px', height: '44px' }), fontVariantNumeric: 'tabular-nums' },
      attributes,
    );
    // Always there: a live region that appears together with its text is not announced.
    const look = {
      display: 'block',
      fontSize: '12px',
      lineHeight: '16px',
      overflowWrap: 'anywhere',
      color: 'var(--candlespan-surface-destructive)',
    };
    const reason = shielded(box, 'div', look, { 'aria-live': 'polite' });
    let isTyped = false;
    let gesture = {};
    const say = (problem: string | null) => {
      setText(reason, problem ?? '');
      setState(input, 'aria-invalid', problem !== null);
    };
    const done = () => {
      // What is typed ends with the form, and that can go because its drawing has.
      if (!isTyped || isClosed || !drawings.find(key)) {
        return;
      }
      const problem = live ? null : take(input.value);
      // Then it stays as it was typed.
      isTyped = problem !== null;
      gesture = {};
      if (!isTyped && !isClosed) {
        input.value = read();
      }
      say(problem);
    };
    input.addEventListener('input', () => {
      isTyped = true;
      say(live ? take(input.value, gesture) : null);
    });
    input.addEventListener('change', done);
    input.addEventListener('keydown', (event) => {
      if (event.key !== 'Enter' || isOfInputMethod(event)) {
        return;
      }
      // It would submit a form of the page around the chart.
      event.preventDefault();
      done();
    });
    first ??= input;
    const line: Line = {
      element: input,
      show(isLocked) {
        if (!isTyped) {
          input.value = read();
        }
        input.disabled = isLocked;
        setState(input, 'aria-disabled', isLocked);
      },
    };
    lines.push(line);
  };

  const addInput = (name: string, input: DrawingInput) => {
    const value = () =>
      (drawings.shown().find((each) => each.drawing.key === key)?.drawing.inputs[name] ?? input.default) as
        | number
        | string;
    const change = (value: number | string, gesture?: object) =>
      drawings.change(key, { inputs: { [name]: value } }, gesture);
    const label = text(input.label);
    if (input.type === 'text') {
      return addField(
        body,
        label,
        { maxlength: String(input.max ?? 100) },
        () => String(value()),
        (typed, gesture) => (change(typed, gesture), null),
        true,
      );
    }
    if (input.type === 'numbers') {
      const { max = 20 } = input;
      return addField(
        body,
        label,
        {},
        () =>
          String(value())
            .split(' ')
            .map((each) => writeNumber(each, locale))
            .join(' '),
        (given) => {
          const typed = plainSigns(given);
          const count = numbersIn(typed)?.length ?? 0;
          if (!count || count > max) {
            return max === 1 ? text('Not a number') : text('1 to {max} numbers between spaces', { max });
          }
          // Stored with a point, for it can also be seen in a language that has a comma between thousands.
          change(typed.trim().replaceAll(',', '.'));
          return null;
        },
      );
    }
    if (input.type === 'color' || input.type === 'choice') {
      // A color that is dragged through the palette is one step.
      let gesture = {};
      const own = settingsField(
        body,
        `candlespan-${Math.random().toString(36).slice(2)}`,
        name,
        input as unknown as Field,
        () => change(own.read() as string, gesture),
      );
      Object.assign(own.control.closest('label')!.style, COLUMNS);
      own.control.addEventListener('change', () => (gesture = {}));
      own.speak(text);
      return void lines.push({ element: own.control, show: () => own.show(value(), locale) });
    }
    if (input.type !== 'integer') {
      return;
    }
    addField(
      body,
      label,
      { inputmode: 'numeric' },
      () => String(value()),
      (typed) => {
        const number = typed.trim() ? Number(plainSigns(typed)) : NaN;
        const problem = reasonAgainst(input, number, text);
        if (problem === null) {
          change(number);
        }
        return problem;
      },
    );
  };

  const setPoint = (i: number, next: DrawingPoint) =>
    drawings.change(key, { points: now().points.map((point, at) => (at === i ? next : point)) });

  const addPoint = (i: number, tool: AnyTool, count: number) => {
    const own: string | undefined = tool.pointNames?.[i];
    const name = own === undefined ? text('Point {number}', { number: i + 1 }) : text(own);
    const group = shielded(body, 'div', { display: 'block' }, count > 1 ? { role: 'group', 'aria-label': name } : {});
    if (count > 1) {
      shielded(group, 'div', { display: 'block', padding: '10px 14px 2px', fontWeight: '600' }).textContent = name;
    }
    const point = () => now().points[i]!;
    const { tickSize } = scene().series;
    if (tool.price !== 'none') {
      addField(
        group,
        text('Price'),
        { inputmode: 'text' },
        () => typedPrice(point().price, decimalsOf(tickSize), locale),
        (typed) => {
          const read = readPrice(typed, locale);
          if ('reason' in read) {
            return text(read.reason.text, read.reason.values);
          }
          setPoint(i, { ...point(), price: toTick(read.price, tickSize) });
          return null;
        },
      );
    }
    // Or it has the time of another one, which is asked for there.
    if (timeOf(tool) === 'none' || tool.timeFrom?.[i] !== undefined) {
      return;
    }

    const clock = () => clockOf(point(), scene(), zone());
    const pair = shielded(group, 'div', {
      display: 'grid',
      gridTemplateColumns: '1fr 1fr',
      gap: '8px',
      padding: '4px 14px',
    });
    if (clock().time !== null) {
      pairs.add(pair);
    } else {
      Object.assign(pair.style, { display: 'block', padding: '0' });
    }
    /** False: it is no time. */
    const setClock = (changes: Partial<ClockTime>) => {
      const next = pointAtClock({ ...clock(), ...changes }, point().price, scene(), zone());
      if (next) {
        setPoint(i, next);
      }
      return next !== null;
    };
    if (hasDatePicker()) {
      const { row } = addRow(pair, text('Date'));
      const opener = button(row, { 'aria-haspopup': 'dialog' });
      // As the fields around it.
      Object.assign(opener.style, {
        justifyContent: 'flex-start',
        width: '100%',
        minHeight: hasTouch() ? '44px' : '28px',
        padding: '0 9px',
        fontWeight: 'inherit',
      });
      const written = () => formatTime(Date.parse(clock().day), '1D', 'UTC', locale);
      opener.addEventListener('click', () => {
        const content = {
          title: `${name}: ${text('Date')}`,
          start: clock().day,
          min: FIRST_DAY,
          max: LAST_DAY,
          locale,
          today: Temporal.Now.plainDateISO(zone()).toString(),
          texts: { today: text('Today'), earlier: text('Earlier'), later: text('Later') },
        };
        // Over the form, which can be lower than a month.
        const { offsetHeight } = root;
        const place = { left: '0', top: '0', width: 'max-content', maxHeight: `max(${offsetHeight}px, 340px)` };
        picker = openDatePicker(root, place, content, {
          pick: (day) => void setClock({ day }),
          close(hadFocus) {
            picker = undefined;
            if (hadFocus && !isClosed) {
              opener.focus({ preventScroll: true });
            }
          },
        });
      });
      lines.push({
        element: opener,
        show(isLocked) {
          setText(opener, written());
          nameButton(opener, `${text('Date')}: ${written()}`);
          opener.disabled = isLocked;
          setState(opener, 'aria-disabled', isLocked);
        },
      });
    } else {
      addField(
        pair,
        text('Date'),
        { type: 'date', min: FIRST_DAY, max: LAST_DAY, placeholder: 'YYYY-MM-DD' },
        () => clock().day,
        (day) => (setClock({ day }) ? null : text('Not a date')),
      );
    }
    if (clock().time !== null) {
      addField(
        pair,
        text('Time'),
        { placeholder: 'HH:MM' },
        () => clock().time ?? '',
        (time) => (setClock({ time }) ? null : text('Not a time')),
      );
    }
    const note = shielded(group, 'div', {
      display: 'block',
      padding: '0 14px',
      fontSize: '12px',
      lineHeight: '16px',
      color: 'var(--candlespan-muted-foreground)',
    });
    lines.push({
      element: note,
      show() {
        const { time, interval } = point();
        setText(
          note,
          scene().places.indexOf(time, interval)?.approximate
            ? text('Approximate: worked out from the bars, without holidays')
            : '',
        );
      },
    });
  };

  /** The first or the last interval on which it is seen. */
  const addLimit = (which: 'from' | 'upTo') => {
    const { row } = addRow(body, which === 'from' ? text('Show from') : text('Show up to'));
    const place = shielded(row, 'span', { display: 'block', position: 'relative' });
    const own = choice(place, {}, (picked) => {
      const interval = (picked || null) as Interval | null;
      const changes = which === 'from' ? { from: interval } : { upTo: interval };
      const { from, upTo } = { ...now(), ...changes };
      // The other one goes along, or it would be seen on no interval.
      drawings.change(key, isLonger(from, upTo) ? { from: interval, upTo: interval } : changes);
    });
    lines.push({
      element: own.element,
      show(isLocked) {
        const { [which]: stored } = now();
        const limit = isInterval(stored) ? stored : '';
        // Also one that this symbol does not have.
        const all = [...new Set([...(state().info?.intervals ?? []), ...(limit ? [limit] : [])])].sort(
          (a, b) => intervalMs(a) - intervalMs(b),
        );
        own.show({
          name: which === 'from' ? text('Show from') : text('Show up to'),
          options: [{ key: '', label: text('No limit') }, ...all.map((each) => ({ key: each, label: text(each) }))],
          search: { label: text('Search'), nothing: text('Nothing found') },
        });
        own.value = limit;
        own.lock(isLocked);
      },
    });
  };

  const addDefault = () => {
    const element = button(shielded(body, 'div', { display: 'block', padding: '10px 14px 4px' }));
    element.addEventListener('click', () => drawings.useAsStart(key));
    lines.push({
      element,
      show() {
        const isStart = drawings.isStart(key);
        element.parentElement!.style.display = isStart === null ? 'none' : 'block';
        setText(element, isStart ? text('Default for new ones') : text('Use as default'));
        setState(element, 'aria-disabled', isStart === true);
      },
    });
  };

  for (const [name, input] of Object.entries(tool.inputs as Readonly<Record<string, DrawingInput>>)) {
    addInput(name, input);
  }
  const inputs = lines.length;
  // A list of many places would help nobody.
  if (tool.maxPoints === undefined) {
    for (let i = 0; i < tool.points; i++) {
      addPoint(i, tool, tool.points);
    }
  }
  const points = lines.length;
  addLimit('from');
  addLimit('upTo');
  addDefault();
  shielded(body, 'div', { display: 'block', height: '10px' });

  const show = () => {
    const { locked = false } = now();
    // Its look can be changed, only its place cannot.
    lines.forEach((line, i) => line.show(locked && i >= inputs && i < points));
  };
  show();
  panel.focus(first);
  return { key, show, close: panel.close };
}
