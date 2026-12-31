// The help of the editor, read out of the types that it has anyway. Loaded when it is opened for the first time.
import { EXAMPLE } from './example.ts';
import { SAMPLES } from './samples.ts';
import { GLOBALS, RULES, SDK } from './sdk-text.ts';
import type { Edit } from './messages.ts';

export interface HelpItem {
  /** What a press writes into the text: 'ema(20)' or 'bar.close'. */
  readonly text: string;
  /** What has to be imported for it. null: nothing. */
  readonly name: string | null;
  /** In English, as all of the types. */
  readonly about: string;
}

/** What stands in a comment before its example. */
const aboutOf = (comment: string) =>
  comment
    .split('```')[0]!
    .replace(/^ *\* ?/gm, '')
    .replaceAll('`', '')
    .replace(/\s+/g, ' ')
    .trim();

export const FUNCTIONS: readonly HelpItem[] = [
  ...SDK.matchAll(/^\/\*\*\n((?: \*.*\n)+?) \*\/\nexport function (\w+)\(/gm),
].map(([, comment, name]) => ({
  // As its example calls it, so with a length that makes sense.
  name: name!,
  text: new RegExp(`\\b${name}\\([^)]*\\)`).exec(comment!)?.[0] ?? `${name}()`,
  about: aboutOf(comment!),
}));

const bar = /^export interface ScriptBar \{\n[^]*?^\}/m.exec(SDK)![0];

export const OF_A_BAR: readonly HelpItem[] = [
  ...bar.matchAll(/^ {2}\/\*\*\n((?: {3}\*.*\n)+?) {3}\*\/\n {2}readonly (\w+):/gm),
].map(([, comment, name]) => ({
  name: null,
  text: `bar.${name}`,
  about: aboutOf(comment!),
}));

/** What brings a function into a text that does not import it yet. `at` counts in the field, whose lines end with \n alone. */
export function importOf(text: string, name: string): Edit | null {
  const source = text.replaceAll('\r\n', '\n');
  // The limits: without them a text full of blank lines or of its beginning would take seconds.
  const found =
    /^[\t ]{0,99}import\s{0,99}\{([^}]{0,2000})\}\s{0,99}from\s{0,99}['"]@candlespan\/scripts\/sdk['"]/m.exec(source);
  if (!found) {
    return { at: 0, text: `import { ${name} } from '@candlespan/scripts/sdk'\n` };
  }
  if (found[1]!.split(',').some((each) => each.trim() === name)) {
    return null;
  }
  return { at: found.index + found[0].indexOf('{') + 1, text: ` ${name},` };
}

const code = (text: string) => `\`\`\`ts\n${text.trim()}\n\`\`\``;

/** All that somebody has to know who writes a script and has never seen one. It has nothing of the trader in it. */
export const forAi = (): string => {
  const names = [...GLOBALS.matchAll(/^declare (?:var|function) (\w+)/gm)].map(([, name]) => name);
  return [
    'You write an indicator for a price chart, as one TypeScript file. Answer with the whole file and nothing else.',
    RULES,
    'All that a script can import, with its types:',
    code(SDK),
    `Of JavaScript itself only these names are there: ${names.join(', ')}. There is no page, no network, no Date and no Math.random.`,
    'Three scripts that work:',
    ...[
      EXAMPLE,
      SAMPLES.find((each) => each.includes("type: 'mark'"))!,
      SAMPLES.find((each) => each.includes("pane: 'own'"))!,
    ].map(code),
    'What I want:\n',
  ].join('\n\n');
};
