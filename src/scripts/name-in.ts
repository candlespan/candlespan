import { texts } from './texts.ts';

// The limits: without them a text full of its beginning would take seconds.
const NAME = /\bname:\s{0,20}(['"`])((?:[^\\\n\r]|\\.){1,200}?)\1/;

/** One that has never worked has no name yet, but the text says which one it will be. */
export const nameIn = (source: string): string =>
  NAME.exec(source)?.[2]!.replace(/\\(['"`\\])/g, '$1') ?? texts.newScript;

/** The text with another name in it. null: there is none that we can read, or not with this name. */
export function renamed(source: string, name: string): string | null {
  const found = NAME.exec(source);
  // Nothing in it can end the text or begin a sign of its own.
  const quote = [found?.[1] ?? '', "'", '"'].find((each) => each && !name.includes(each));
  if (!found || !quote || !name || /[\\\n\r]|\$\{/.test(name)) {
    return null;
  }
  const at = found.index + found[0].length - found[2]!.length - 2;
  return `${source.slice(0, at)}${quote}${name}${quote}${source.slice(found.index + found[0].length)}`;
}
