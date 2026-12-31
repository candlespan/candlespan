import { getFormattedTokens, transform, type Options } from 'sucrase';
import { RUN_TEXTS } from '../run/problem.ts';
import { MOST_CODE, type Problem } from '../scripts/messages.ts';

export type Compiled = { readonly code: string } | { readonly problem: Problem };

/**
 * What a trader reads has to be what runs. Some signs change in which order the letters of a line are drawn. Others end a line for the
 * language and not in a field, so code behind a comment would run and look like a part of it: only "\n" and "\r\n" end one everywhere.
 * And some letters have no width, so two names would look the same.
 */
const HIDDEN =
  /[\u202a-\u202e\u2066-\u2069\u2028\u2029]|\r(?!\n)|(?<=[\w$])[\u200b-\u200d\u2060\ufeff]|[\u200b-\u200d\u2060\ufeff](?=[\w$])/;

/** Some of these are letters for the language, one alone can be a name, and most fonts give them no width. A comment or a text may need them: emojis, Persian, old Han. */
const NO_WIDTH = /\p{Default_Ignorable_Code_Point}/u;
const OPTIONS: Options = { transforms: ['typescript', 'imports'], disableESTransforms: true };

const lineAt = (text: string, index: number) => text.slice(0, index).split('\n').length;

/** The line of the first name with such a letter in it, or null. */
function hiddenInName(source: string): number | null {
  if (!NO_WIDTH.test(source)) {
    return null;
  }
  const lines = source.split('\n');
  for (const [, line, from, to] of getFormattedTokens(source, OPTIONS).matchAll(/^(\d+):(\d+)-\d+:(\d+) +name /gm)) {
    const name = lines[Number(line) - 1]!.slice(Number(from) - 1, Number(to) - 1);
    if (NO_WIDTH.test(name)) {
      return Number(line);
    }
  }
  return null;
}

/** The JavaScript of a source, or what is wrong with it. That only reads the text: no line of it runs here. */
export function compiled(source: string): Compiled {
  const hidden = HIDDEN.exec(source);
  if (hidden) {
    return { problem: { text: RUN_TEXTS.hidden, line: lineAt(source, hidden.index) } };
  }
  // For TypeScript three operators, and for a script of the browser the rest of the line is a comment. So written, because this file stands in a page.
  const comment = source.search(/<(?=!--)/);
  if (comment >= 0) {
    return { problem: { text: RUN_TEXTS.comment, line: lineAt(source, comment) } };
  }
  try {
    const { code } = transform(source, OPTIONS);
    // An import is written out at each use of its name, so a few kB can become hundreds of MB.
    if (code.length > MOST_CODE) {
      return { problem: { text: RUN_TEXTS.large, values: { size: '250 kB' }, line: null } };
    }
    const inName = hiddenInName(source);
    if (inName !== null) {
      return { problem: { text: RUN_TEXTS.hidden, line: inName } };
    }
    return { code };
  } catch (cause) {
    const reason = String((cause as Error).message).slice(0, 200);
    const [place, line, column] = / \((\d+):(\d+)\)$/.exec(reason) ?? [];
    if (!place) {
      return { problem: { text: '{problem}', values: { problem: reason }, line: null } };
    }
    return {
      problem: {
        text: '{problem}',
        values: { problem: reason.slice(0, -place.length) },
        line: Number(line),
        column: Number(column),
      },
    };
  }
}
