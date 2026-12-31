/** With one of these in front, a line that begins with // can still be code: a text or a comment over several lines ends in it. */
const NO_COMMENT = /\*\/|\$\{|[`'"]/;

/**
 * The line of the first import() in a program, null for none. When in doubt it is one: only a line that is certainly
 * nothing but a comment may have the word.
 */
export function importLine(code: string): number | null {
  // {2}, because this stands in a script of a page, where that comment may not begin.
  const imports = /\bimport\s*(?:[(.]|\/[/*]|<!-{2}|-->)/g;
  const lineEnds = /\r\n|[\n\r\u2028\u2029]/g;
  let line = 1;
  let start = 0; // of this line
  for (let found = imports.exec(code); found; found = imports.exec(code)) {
    lineEnds.lastIndex = start;
    let end = lineEnds.exec(code);
    while (end && end.index < found.index) {
      line++;
      start = lineEnds.lastIndex;
      end = lineEnds.exec(code);
    }
    const before = code.slice(start, found.index);
    if (!/^\s*\/\//.test(before) || NO_COMMENT.test(before)) {
      return line;
    }
    if (!end) {
      return null;
    }
    // On behind the whole line: with a comment full of the word, reading it again for each one would take minutes.
    imports.lastIndex = end.index;
  }
  return null;
}
