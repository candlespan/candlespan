/** Has these three lines in `start`, and gives plot `value`. */
const programOf = (rule: string, before = '') => `const { script, ema } = require('@candlespan/scripts/sdk')
exports.default = script({ plots: { value: { type: 'line' } }, start() { ${before}
return ${rule} } })`;

/** What comes of it: of three bars whether each has a value, or the text of the problem. */
type Outcome = readonly boolean[] | RegExp;

const all = [true, true, true];
const none = [false, false, false];

/** Programs that no trader writes. None may harm the page, and none may hang. */
export const oddPrograms: Readonly<
  Record<string, { readonly code: string; readonly gives: Outcome; readonly or?: RegExp }>
> = {
  'a value that is a `then`': { code: programOf('() => ({ value: { then(done) { done(1) } } })'), gives: none },
  'an answer that is a `then`': { code: programOf('() => ({ then(done) { done({ value: 1 }) } })'), gives: none },
  'an answer with getters: each is read once': {
    code: programOf("() => ({ get value() { return ++count % 2 ? 1 : 'x' } })", 'let count = 0'),
    gives: [true, false, true],
  },
  'values that cannot be sent': {
    code: programOf("({ close }) => ({ value: close > 0 ? () => 1 : Symbol('x') })"),
    gives: none,
  },
  'a text of 100 MB as a value': {
    code: programOf('() => ({ value: long })', "const long = 'x'.repeat(1e8)"),
    gives: none,
  },
  'throwing nothing': { code: programOf('() => { throw undefined }'), gives: /^undefined$/ },
  'throwing an object full of traps': {
    code: programOf('() => { throw { get name() { throw 1 }, get message() { throw 2 }, get stack() { throw 3 } } }'),
    gives: /^cannot be read$/,
  },
  'throwing a text that cannot be read': {
    code: programOf(
      "() => { throw { name: { toString() { throw 1 } }, message: { toString: null, valueOf: null }, stack: Symbol('x') } }",
    ),
    gives: /^cannot be read$/,
  },
  'deep recursion': {
    code: programOf('() => ({ value: deep() })', 'const deep = () => deep() + 1'),
    gives: /^(RangeError|InternalError): /,
  },
  // The last `catch` calls it with no room left. Either there was just enough, and then the values are right. Or it ended somewhere in the middle:
  // nobody knows what it had changed by then, so a second call is refused, and no value is shown in place of a wrong one.
  'a function of the library at the end of the stack': {
    code: programOf(
      '({ close }) => ({ value: deep(close) })',
      'const it = ema(1)\nconst deep = (close) => { try { return deep(close) } catch { return it(close) } }',
    ),
    gives: all,
    or: /^\{name\}\(\) has to be called exactly once for every bar$/,
  },
  'a rejection that nobody handles': {
    code: programOf('({ close }) => ({ value: close })', "Promise.reject(new Error('x'))"),
    gives: all,
  },
  'HTML comments, and names for tools': {
    code: `<!-- x\n${programOf('({ close }) => ({ value: close })')}\n--> y\n//# sourceMappingURL=http://127.0.0.1:1/x\n//# sourceURL=other.js`,
    gives: all,
  },
  // Only the very class that has marked an object can read the mark, and each run makes a new one.
  'private fields on frozen objects': {
    code: programOf(
      '() => ({ value: found ? null : 1 })',
      `
class Back { constructor(object) { return object } }
class Mark extends Back { #is = 1; static has(object) { return #is in object } }
const found = Mark.has(Math)
try { new Mark(Math) } catch {}`,
    ),
    gives: all,
  },
  '`import()`': {
    code: "import('data:text/javascript,export default 1')",
    gives: /^a script cannot import anything else$/,
  },
};
