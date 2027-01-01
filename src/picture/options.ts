import { isPlace, noPlace, type ControlPlace } from '../controls/place.ts';
import { withChanges } from '../known-options.ts';
import { isObject } from '../tell-page.ts';

export interface PictureCaption {
  /** Of your page, at the right end: its name or its address. */
  readonly text?: string | undefined;
  /** The address of a picture, 20 pixels high. The server of another site has to allow it with `Access-Control-Allow-Origin`. */
  readonly logo?: string | undefined;
}

export interface PictureOptions {
  /** The button with "Copy picture" and "Save picture". Default `true`. */
  readonly controls?: boolean | undefined;
  /** Where it stands: 'top', 'end' or an element of the page. Default 'end'. */
  readonly place?: ControlPlace | undefined;
  /** A line below the chart with symbol, interval and the time of the picture. The picture is higher by it. Default `false`. */
  readonly caption?: boolean | PictureCaption | undefined;
}

export interface Settings {
  readonly options: Partial<PictureOptions>;
  readonly place: ControlPlace | false;
  readonly caption: PictureCaption | null;
}

const isText = (value: unknown) => value === undefined || typeof value === 'string';

/** Throws before anything is taken over. */
export function withOptions(current: Partial<PictureOptions>, changes: Partial<PictureOptions>): Settings {
  const options = withChanges<PictureOptions>('picture', ['controls', 'place', 'caption'], current, changes);
  const { controls = true, place = 'end', caption = false } = options;
  if (typeof controls !== 'boolean') {
    throw new TypeError(`picture: "controls" must be a boolean, got ${typeof controls}`);
  }
  if (!isPlace(place)) {
    throw new TypeError(`picture: ${noPlace(place)}`);
  }
  const parts: unknown = typeof caption === 'boolean' ? {} : caption;
  if (!isObject(parts)) {
    throw new TypeError('picture: "caption" must be a boolean or an object with "text" and "logo"');
  }
  const { text, logo, ...others } = parts as PictureCaption;
  const [unknown] = Object.keys(others);
  if (unknown !== undefined) {
    throw new TypeError(`picture: unknown option "caption.${unknown}"`);
  }
  if (!isText(text) || !isText(logo)) {
    throw new TypeError('picture: "text" and "logo" of "caption" must be texts');
  }
  return { options, place: controls && place, caption: caption === false ? null : { text, logo } };
}
