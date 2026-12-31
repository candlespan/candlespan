import { button } from '../controls/button.ts';
import { element, LINE, PLAIN_TEXT } from '../controls/element.ts';
import { cssColor } from '../render/rgba.ts';
import { STALE_CSS, STALE_TEXT_CSS, type Palette } from '../render/theme.ts';
import { translate } from '../text.ts';
import type { Language } from '../types.ts';
import { closeTop } from './close-top.ts';
import { Surroundings } from './surroundings.ts';

/** CSS pixels and device pixels of the chart. */
export interface ChartSize {
  width: number;
  height: number;
  pixelWidth: number;
  pixelHeight: number;
  dpr: number;
}

export interface ChartDom {
  root: HTMLElement;
  base: CanvasRenderingContext2D;
  overlay: CanvasRenderingContext2D;
  around: Surroundings;
  header: HTMLElement; // around `legend` and `stale`
  legend: HTMLElement;
  stale: HTMLElement;
  message: HTMLElement;
  messageText: HTMLElement;
  retry: HTMLButtonElement;
  readonly size: ChartSize;
  /**
   * The window that shows the chart now. Nothing tells when the page moves the chart into another one, so whoever reads
   * this finds out, as every request for a frame does. From then on size and density are watched there.
   */
  readonly view: Window & typeof globalThis;
  /** Matches the canvas buffers to the size. This clears them, so draw right after. */
  fit(): void;
  clear(): void;
  /** Colors of the chart, and of the controls on it and around it, which read them as custom properties. */
  applyTheme(palette: Palette): void;
  /** The colors for an element of the page. Returns what stops it. */
  lend(element: HTMLElement): () => void;
  /** The texts that never change with the state of the chart. */
  applyLanguage(language: Language): void;
  /** See `Chart`. */
  closeTop(): boolean;
  destroy(): void;
}

/** The CSS `zoom` of an element with that of everything around it. Not every WebKit has `currentCSSZoom`. */
function zoomOf(element: Element): number {
  const { currentCSSZoom } = element as { currentCSSZoom?: number };
  if (currentCSSZoom !== undefined) {
    return currentCSSZoom;
  }
  const around = element.assignedSlot ?? element.parentElement ?? (element.getRootNode() as Partial<ShadowRoot>).host;
  return (Number(getComputedStyle(element).zoom) || 1) * (around ? zoomOf(around) : 1);
}

const write = (style: CSSStyleDeclaration, values: Readonly<Record<string, string>>) => {
  for (const [name, value] of Object.entries(values)) {
    style.setProperty(`--candlespan-${name}`, value);
  }
};

/** Without a window of its own, as after that was closed, the one of the library: the prices go on there. */
const viewOf = ({ defaultView }: Document) => defaultView ?? window;

const SOLID = '(prefers-reduced-transparency: reduce), (prefers-contrast: more), (forced-colors: active)';

export function createChartDom(container: HTMLElement, onResize: () => void): ChartDom {
  const root = element(
    container,
    'div',
    {
      position: 'relative',
      width: '100%',
      height: '100%',
      overflow: 'hidden',
      fontSize: '12px',
      lineHeight: `${LINE}px`,
      textAlign: 'left',
      ...PLAIN_TEXT,
      // The picture would fill the padding too, and is not made for that size.
      padding: '0',
      // A right-to-left page would draw negative prices as '47.14-'.
      direction: 'ltr',
    },
    { tabindex: '0', role: 'group' },
  );
  let language: Language = {};
  const around = new Surroundings(root, () => {
    paint();
    speak();
  });
  const parts = () => [root, around.row, around.left, around.side, around.dock, around.over, ...around.inPage.values()];
  const fill = { position: 'absolute', left: '0', top: '0', width: '100%', height: '100%' } as const;
  const canvas = (layer: string) => element(root, 'canvas', { ...fill, display: 'block' }, { 'data-layer': layer });
  const base = canvas('base').getContext('2d')!;
  const overlay = canvas('overlay').getContext('2d')!;

  const header = element(root, 'div', {
    position: 'absolute',
    top: '6px',
    display: 'flex',
    flexWrap: 'wrap',
    gap: '0 8px',
    pointerEvents: 'none',
  });
  // Again, for a rule of the page that is about every element.
  const legend = element(
    header,
    'div',
    { ...PLAIN_TEXT, whiteSpace: 'pre-wrap', fontVariantNumeric: 'tabular-nums' },
    { 'data-part': 'legend' },
  );
  // Always rendered: a live region that appears together with its text is not announced.
  const stale = element(
    header,
    'div',
    { background: STALE_CSS, color: STALE_TEXT_CSS, borderRadius: '3px', padding: '0 6px' },
    { 'data-part': 'stale', role: 'status' },
  );
  const message = element(
    root,
    'div',
    {
      ...fill,
      display: 'none',
      flexDirection: 'column',
      alignItems: 'center',
      justifyContent: 'center',
      gap: '8px',
      textAlign: 'center',
      pointerEvents: 'none',
    },
    { 'data-part': 'message', 'aria-live': 'polite' },
  );
  const messageText = element(message, 'div', { maxWidth: '90%', overflowWrap: 'anywhere' });
  const retry = button(message);
  retry.style.pointerEvents = 'auto';
  // It disappears once activated, and the keyboard user would lose the place.
  retry.addEventListener('click', () => root.focus({ preventScroll: true }));

  let size: ChartSize = { width: 0, height: 0, pixelWidth: 0, pixelHeight: 0, dpr: 1 };
  const onSize: ResizeObserverCallback = ([entry]) => {
    // From the window that the chart has left. The next one reports it too, in its own pixels.
    if (watched !== root.ownerDocument) {
      return void follow();
    }
    const { width, height } = entry!.contentRect;
    const device = entry!.devicePixelContentBoxSize?.[0];
    // `zoom` in the CSS of the page comes on top. shortcut: Safari, which has no device-pixel box, reports only a change of the size, so
    // there another zoom of a chart that stands counts from the next one on.
    const dpr = view.devicePixelRatio * zoomOf(root);
    // Everything is drawn at `dpr`, so the box may only add the snapping to whole pixels. Under device emulation
    // Chromium and Firefox report it at the host's density, and only a part of the picture would fit.
    const exact =
      device !== undefined &&
      Math.abs(device.inlineSize - width * dpr) < 2 &&
      Math.abs(device.blockSize - height * dpr) < 2;
    size = {
      width,
      height,
      dpr,
      pixelWidth: exact ? device.inlineSize : Math.round(width * dpr),
      pixelHeight: exact ? device.blockSize : Math.round(height * dpr),
    };
    around.setHeight(height);
    onResize();
  };
  let observer: ResizeObserver;
  // Observing anew reports the size even if it did not change.
  const measure = () => {
    observer.unobserve(root);
    try {
      observer.observe(root, { box: 'device-pixel-content-box' });
    } catch {
      observer.observe(root);
    }
  };

  // The observer misses a zoom that keeps the device-pixel box and, in a browser without that box, a move to a screen
  // of another density.
  let density: MediaQueryList;
  const watchDensity = () => {
    density = view.matchMedia(`(resolution: ${view.devicePixelRatio}dppx)`);
    density.addEventListener('change', onDensity, { once: true });
  };
  const onDensity = () => {
    measure();
    watchDensity();
  };

  const canBlur = ['', '-webkit-'].some((prefix) => CSS.supports(`${prefix}backdrop-filter: blur(1px)`));
  let palette: Palette | undefined;
  let contrast: MediaQueryList;
  let solid: MediaQueryList; // for a person who wants nothing to shine through
  const borrowers = new Set<{ style: CSSStyleDeclaration }>();
  let names: string[] = []; // of what they have
  const paint = () => {
    if (!palette) {
      return;
    }
    const { theme, scheme, glass } = palette;
    const controls = { ...palette.controls, ...(!solid.matches && canBlur && glass) };
    const { ring, destructive } = controls;
    // Borders are faint, as in most apps. Who asks for more gets the color that marks the focus, and then what is around
    // a control has to tell where that is.
    const strong = contrast.matches && {
      border: ring,
      'surface-edge': ring,
      input: ring,
      halo: ring,
      'destructive-halo': destructive,
    };
    // As the canvas has it. The page behind a translucent one would be seen next to the chart, but not in it.
    const background = cssColor(palette.background, 1);
    for (const { style } of parts()) {
      Object.assign(style, { background, color: theme.text, fontFamily: theme.fontFamily, colorScheme: scheme });
      write(style, { ...controls, ...strong });
    }
    const { up, down } = theme;
    const lent = { ...controls, ...strong, background, up, down };
    names = Object.keys(lent);
    for (const { style } of borrowers) {
      write(style, lent);
    }
  };

  const speak = () => {
    // Without a locale nobody knows which language the texts are in, and that is what an empty `lang` says.
    const lang = language.texts ? (language.locale ?? '') : 'en';
    for (const part of parts()) {
      part.lang = lang;
    }
  };

  const takeBack = (borrower: { style: CSSStyleDeclaration }) => {
    // The page can have asked twice for one element.
    if (!borrowers.delete(borrower) || [...borrowers].some(({ style }) => style === borrower.style)) {
      return;
    }
    for (const name of names) {
      borrower.style.removeProperty(`--candlespan-${name}`);
    }
  };

  // All of it by the window that shows the chart: a hidden one reports nothing, and can have another density.
  let watched: Document;
  let view: Window & typeof globalThis; // of `watched`, when the chart came there
  let looking = 0;
  // One that closes reports nothing any more, also not that the page takes the chart back, at once or later. No observer
  // of another window can tell either: Chromium gives an error in every frame for what is left in a closed one.
  const onClosed = () => {
    looking = requestAnimationFrame(onClosed);
    follow();
  };
  const onPrint = ({ type }: Event) =>
    root.style.setProperty('--candlespan-outline', type === 'beforeprint' ? 'none' : '');
  const watch = () => {
    watched = root.ownerDocument;
    view = viewOf(watched);
    if (view !== window) {
      view.addEventListener('pagehide', onClosed, { once: true });
    }
    observer = new view.ResizeObserver(onSize);
    contrast = view.matchMedia('(prefers-contrast: more)');
    contrast.addEventListener('change', paint);
    solid = view.matchMedia(SOLID);
    solid.addEventListener('change', paint);
    for (const type of ['beforeprint', 'afterprint']) {
      view.addEventListener(type, onPrint);
    }
    measure();
    watchDensity();
  };
  const unwatch = () => {
    observer.disconnect();
    cancelAnimationFrame(looking);
    if (view !== window) {
      view.removeEventListener('pagehide', onClosed);
    }
    density.removeEventListener('change', onDensity);
    contrast.removeEventListener('change', paint);
    solid.removeEventListener('change', paint);
    for (const type of ['beforeprint', 'afterprint']) {
      view.removeEventListener(type, onPrint);
    }
  };
  const follow = () => {
    if (watched === root.ownerDocument) {
      return;
    }
    unwatch();
    watch();
  };
  watch();

  return {
    root,
    base,
    overlay,
    around,
    header,
    legend,
    stale,
    message,
    messageText,
    retry,
    get size() {
      return size;
    },
    get view() {
      follow();
      return viewOf(watched);
    },
    fit() {
      for (const { canvas } of [base, overlay]) {
        if (canvas.width !== size.pixelWidth) {
          canvas.width = size.pixelWidth;
        }
        if (canvas.height !== size.pixelHeight) {
          canvas.height = size.pixelHeight;
        }
      }
    },
    clear() {
      for (const context of [base, overlay]) {
        context.setTransform(1, 0, 0, 1, 0, 0);
        context.clearRect(0, 0, context.canvas.width, context.canvas.height);
      }
    },
    applyTheme(next) {
      palette = next;
      paint();
    },
    lend({ style }) {
      const borrower = { style };
      borrowers.add(borrower);
      paint();
      return () => takeBack(borrower);
    },
    applyLanguage(next) {
      language = next;
      speak();
      root.setAttribute('aria-roledescription', translate(language, 'chart'));
      retry.textContent = translate(language, 'Retry');
    },
    closeTop: () => closeTop(parts()),
    destroy() {
      unwatch();
      borrowers.forEach(takeBack);
      around.destroy();
      root.remove();
    },
  };
}
