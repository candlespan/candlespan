/**
 * A program that keeps one bit per bar where no freezing reaches: in whether the engine has compiled a function. A compiled one has
 * smaller frames, so it can call itself more often before the stack is full. A run warms the function of each bar before a rise, and
 * the next run counts how deep each one gets. Plot `v`: that depth.
 */
export function warmth(bits: number): string {
  const names = Array.from({ length: bits + 2 }, (_, i) => `f${i}`);
  const functions = names.map(
    (name) =>
      `const ${name} = (n, stop) => { deep = n; if (n === stop) return 0; const a = n * 3, b = a + n, c = b - a, d = c * b; return ${name}(n + 1, stop) + a + b + c + d }`,
  );
  return `let deep = 0
${functions.join('\n')}
const all = [${names.join()}]
const depth = (run) => { deep = 0; try { run(0, -1) } catch {} return deep }
const warm = (run) => { for (let i = 0; i < 1500; i++) run(0, 40) }
exports.default = {
  plots: { v: { type: 'line' } },
  start() {
    const found = all.map(depth)
    let i = -1
    let before
    return ({ close }) => {
      i++
      if (i > 0 && i <= ${bits} && close > before) warm(all[i - 1])
      before = close
      return { v: found[i] }
    }
  },
}`;
}
