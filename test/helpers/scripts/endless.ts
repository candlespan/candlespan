/** A program whose `start` has this body. */
export const programOf = (body: string) =>
  `const { script, ema } = require('@candlespan/scripts/sdk'); exports.default = script({ plots: { value: { type: 'line' } }, start() { ${body} } })`;

/**
 * Programs that never end. Not among them: one that takes memory without end, which can take the browser of a developer with it.
 */
export const endless: Readonly<Record<string, string>> = {
  'for (;;)': programOf('for (;;);'),
  'a loop that calls our function': programOf('const it = ema(2); for (;;) try { it(1) } catch {}'),
  'try, catch and finally around it': programOf('for (;;) { try { for (;;); } catch {} finally { for (;;); } }'),
  'recursion in finally': programOf('const f = () => { try { f() } finally { f() } }; f()'),
  'a loop that a promise starts after the last bar': programOf(
    'let p = Promise.resolve(); for (let i = 0; i < 50; i++) p = p.then(() => {}); p.then(() => { for (;;); }); return () => ({ value: 1 })',
  ),
  'promises without end': programOf('(async () => { for (;;) await null })(); return () => ({ value: 1 })'),
  'the regex (a+)+b': programOf("for (;;) /^(a+)+b/.test('a'.repeat(60))"),
  'a regex with \\1': programOf("for (;;) /^(a|aa)+\\1b/.test('a'.repeat(90))"),
  'large numbers as a text': programOf('const n = 7n ** 300000n; for (;;) n.toString()'),
  'sorting 20 million numbers': programOf(
    'const a = new Float64Array(2e7); for (let i = 0; i < a.length; i++) a[i] = (i * 7919) % 20000003; for (;;) { a.sort(); a.reverse() }',
  ),
  'an error whose text never ends': programOf('throw { get message() { for (;;); } }'),
};
