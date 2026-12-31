import type { Problem } from '../scripts/messages.ts';

/** Our own texts, for traders. Each also stands in pl.ts with 'line {line}: ' in front. */
export const RUN_TEXTS = {
  number: '{name}() needs a number, for example bar.close',
  length: '{name}() needs a whole number from 1 on as its length',
  lengths: '{name}() needs two whole numbers from 1 on, for example {name}(10, 5)',
  nothing: '{name}() takes no length',
  bar: '{name}() needs the whole bar, not one price',
  two: '{name}() needs two numbers, for example bar.close and an average',
  condition: '{name}() needs true or false first, for example bar.close > bar.open',
  history: "{name}() needs history: 'all' in the script",
  once: '{name}() has to be called exactly once for every bar',
  made: '{name}() has to be made in "start"',
  rule: '"start" has to return a function',
  script: 'export default script({ … }) is missing',
  import: 'a script cannot import anything else',
  again: 'gives other values each time',
  hidden: 'has a hidden sign, so something else could run than what is shown',
  comment: 'a comment begins here, write a space after "<"',
  large: 'becomes a program of more than {size}',
};

/**
 * The first line of the program in a stack. `first`: the line of the whole text on which line 1 of the program stands.
 * Our own files end above it. The engines agree on the two numbers at the end of a frame, and on nothing before them.
 */
export function lineIn(stack: unknown, first: number): number | null {
  if (typeof stack !== 'string') {
    return null;
  }
  const lines = stack.split('\n');
  // V8 puts name and message in front, and they can end like a frame: 'No price at 09:30:00'.
  // Its frames begin with four spaces. In a sealed Worker `ses` writes them, with two.
  const framesOfV8 = lines.slice(lines.map((line) => /^ +at /.test(line)).lastIndexOf(false) + 1);
  for (const frame of framesOfV8.length ? framesOfV8 : lines) {
    // From 'EventHandlerNonNull*…' on Firefox tells who has set our handlers, down to the line that hands us the program.
    if (/^\w[\w. ]*\*/.test(frame)) {
      return null;
    }
    const line = Number(/:(\d+):\d+\)?$/.exec(frame)?.[1]);
    if (line >= first) {
      return line - first + 1;
    }
  }
  return null;
}

/** For anything that was thrown, also nothing and an object full of traps. Never throws. */
export function problemOf(thrown: unknown, first: number): Problem {
  let problem = 'cannot be read';
  let line: number | null = null;
  try {
    problem = textOf(thrown);
  } catch {}
  try {
    line = lineIn((thrown as Error).stack, first);
  } catch {}
  return { text: '{problem}', values: { problem }, line };
}

function textOf(thrown: unknown): string {
  if (typeof thrown === 'object' && thrown !== null) {
    const { name, message = '' } = thrown as Partial<Error>;
    const said = String(message).slice(0, 200);
    if (name !== undefined) {
      return String(name).slice(0, 40) + (said && `: ${said}`);
    }
  }
  return String(thrown).slice(0, 200);
}
