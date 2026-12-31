/** What a piece of code is. null: nothing of these. */
export type Kind = 'comment' | 'string' | 'word' | 'number';

const WORDS =
  'as|async|await|break|case|catch|class|const|continue|default|else|export|extends|finally|for|from|function|if|import|in|interface|let|new|null|of|return|satisfies|switch|throw|true|false|try|type|typeof|undefined|while';
const KINDS: readonly Kind[] = ['comment', 'string', 'word', 'number'];
/** One group for each of `KINDS`. A name in front of a colon is a property, whatever it is called. */
const TYPESCRIPT = new RegExp(
  String.raw`(\/\/.*|\/\*[^]*?\*\/)|('(?:\\.|[^'\\\n])*'|"(?:\\.|[^"\\\n])*"|${'`'}(?:\\.|[^${'`'}\\])*${'`'})|(?<![.\w$])(${WORDS})(?![\w$]|\??:)|\b(\d[\d_.]*)\b`,
  'g',
);
const HTML = /(<!--[^]*?-->)|("[^"\n]*"|'[^'\n]*'(?=[\s>]))|(<\/?[\w-]+|<!doctype)()/gi;

// shortcut: patterns and no parser. Good enough for the files of these examples, and for no others: a quote in a regular expression would fool it.
export function* pieces(
  code: string,
  isHtml: boolean,
): Generator<{ readonly text: string; readonly kind: Kind | null }> {
  let end = 0;
  for (const match of code.matchAll(isHtml ? HTML : TYPESCRIPT)) {
    if (match.index > end) {
      yield { text: code.slice(end, match.index), kind: null };
    }
    yield { text: match[0], kind: KINDS[match.slice(1).findIndex((group) => group)]! };
    end = match.index + match[0].length;
  }
  if (end < code.length) {
    yield { text: code.slice(end), kind: null };
  }
}
