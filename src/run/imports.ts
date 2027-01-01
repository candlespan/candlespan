/** With one of these in front, a line that begins with // can still be code: a text or a comment over several lines ends in it. */
const NO_COMMENT = /\*\/|\$\{|[`'"]/;
/** What can go on over several lines, by how it begins, and what ends it or has code in it. */
const OVER_LINES = [
  ['/*', '*/'],
  ['`', '`'],
  ['`', '${'],
] as const;
/** Behind such an end of a line a text in quotes can go on. */
const QUOTED_GOES_ON = /\\(?:\r\n|[\n\r])$|[\u2028\u2029]$/;

/**
 * The line of the first import() in a program, null for none. When in doubt it is one: only a line that is certainly
 * nothing but a comment may have the word.
 */
export function importLine(code: string): number | null {
  // {2}, because this stands in a script of a page, where that comment may not begin.
  const imports = /\bimport\s*(?:[(.]|\/[/*]|<!-{2}|-->)/g;
  const begun = OVER_LINES.map(([begin, end]) => ({ at: code.indexOf(begin), end }));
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
    // On behind the whole line: with a comment full of the word, reading it again for each one would take minutes. But something from
    // a line before can end in this one, and from there on it is code.
    const rest = code.slice(found.index, end?.index);
    const ends: string[] = begun.filter(({ at }) => at >= 0 && at < start).map((each) => each.end);
    if (QUOTED_GOES_ON.test(code.slice(Math.max(0, start - 3), start))) {
      ends.push('"', "'");
    }
    const places = ends.map((each) => rest.indexOf(each)).filter((at) => at >= 0);
    imports.lastIndex = found.index + Math.min(rest.length, ...places);
  }
  return null;
}
