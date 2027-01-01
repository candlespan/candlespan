import { systemClock } from './clock.ts';
import { lookInside, type InsideChart } from './inside-rules.ts';
import type { ChartModule } from './module-types.ts';
import { canCopy, pictureControls } from './picture/controls.ts';
import { compose } from './picture/compose.ts';
import { loadLogo } from './picture/logo.ts';
import { withOptions, type PictureOptions } from './picture/options.ts';
import { captionOf, fileName } from './picture/words.ts';
import type { ChartState } from './types.ts';

export type { ChartModule } from './module-types.ts';
export type { PictureCaption, PictureOptions } from './picture/options.ts';

export interface PictureApi {
  /**
   * What the trader sees now, as a PNG in the pixels of the chart: panes, axes, legend and drawings, without buttons and
   * lists. Rejects without a size of the chart, and if the logo cannot be read.
   */
  take(): Promise<Blob>;
  /** Into the clipboard. A browser allows it only right after a press, and only on a page with https. */
  copy(): Promise<void>;
  /** As a file with symbol, interval and time in its name. */
  save(): Promise<void>;
  /** What is missing stays as it is, `undefined` puts an option back to its default. */
  update(changes: Partial<PictureOptions>): void;
}

/** A hidden page draws no frames, and has nothing newer to wait for. */
const NO_FRAME = 250;

/** A picture of the chart for the trader, to copy or to save, and for your page. Throws for a wrong option. */
export function picture(options: PictureOptions = {}): ChartModule<'picture', PictureApi> {
  const first = withOptions({}, options);
  return {
    name: 'picture',
    attach(chart) {
      let current = first;
      let inside: InsideChart | undefined;
      let state!: ChartState;

      /** `flawed`: what becomes of a logo that cannot be used. */
      const take = async (flawed: (error: unknown) => void): Promise<{ blob: Blob; name: string }> => {
        const wanted = current.caption;
        const logo = wanted?.logo ? loadLogo(wanted.logo).catch((error: unknown) => (flawed(error), null)) : null;
        logo?.catch(() => {}); // it can fail before somebody waits for it
        // What the page has just changed is in the next frame.
        await (inside && nextFrame(inside.picture));
        if (!inside) {
          throw new Error('picture: there is no chart to be seen');
        }
        // All of one moment: the chart can show something else before the logo and the PNG are there.
        const [about, now] = [state, Date.now()];
        const { canvas, write } = compose(inside.dom, !!wanted);
        if (wanted) {
          write({ text: captionOf(about, now), by: wanted.text ?? '', logo: await logo });
        }
        return new Promise((done, fail) =>
          canvas.toBlob(
            (blob) =>
              blob
                ? done({ blob, name: fileName(about, now) })
                : fail(new Error('picture: the browser made no PNG of it')),
            'image/png',
          ),
        );
      };
      const blobOf = (taken: ReturnType<typeof take>) => taken.then(({ blob }) => blob);
      const copy = async (taken: Promise<Blob>) => {
        if (!canCopy()) {
          taken.catch(() => {});
          throw new Error('picture: this browser cannot copy a picture, or the page has no https');
        }
        // With the promise and not with its result: Safari forgets the press while the picture is made.
        await navigator.clipboard.write([new ClipboardItem({ 'image/png': taken })]);
      };
      const save = async (taken: ReturnType<typeof take>) => {
        const { blob, name } = await taken;
        const url = URL.createObjectURL(blob);
        const link = Object.assign(document.createElement('a'), { href: url, download: name });
        link.click();
        systemClock.after(60_000, () => URL.revokeObjectURL(url));
      };
      const strict = () =>
        take((error) => {
          throw error;
        });
      // A trader gets the picture in any case.
      const lenient = () => take(chart.reportError);

      const controls = pictureControls(
        chart,
        { copy: () => copy(blobOf(lenient())), save: () => save(lenient()) },
        systemClock,
      );
      lookInside(chart, (given) => void (inside = given));
      chart.watch((next) => {
        state = next;
        controls.show(current.place);
      });
      return {
        api: {
          take: () => blobOf(strict()),
          copy: () => copy(blobOf(strict())),
          save: () => save(strict()),
          update(changes) {
            current = withOptions(current.options, changes);
            controls.show(current.place);
          },
        },
        cleanup() {
          inside = undefined;
          controls.end();
        },
      };
    },
  };
}

function nextFrame(picture: InsideChart['picture']): Promise<void> {
  return new Promise((done) => {
    const end = () => {
      picture.watchers.delete(end);
      stop();
      done();
    };
    const stop = systemClock.after(NO_FRAME, end);
    picture.watchers.add(end);
    picture.invalidate();
  });
}
