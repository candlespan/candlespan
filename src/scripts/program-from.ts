import { flawOfDefinition } from '../definition.ts';
import type { ShownText } from '../indicators/later.ts';
import { reasonOf } from '../reason-of.ts';
import { MOST_DEFINITION } from './messages.ts';
import { checkedProgram, cut } from './stored.ts';
import { texts } from './texts.ts';
import type { Program, ScriptId } from './types.ts';

/** What a script has said about itself, as a program that can be stored, or why a chart would leave it out. */
export function programFrom(
  text: string,
  { id, version, code }: { readonly id: ScriptId; readonly version: number; readonly code: string },
): { readonly program: Program; readonly name: string } | { readonly flaw: ShownText } {
  const said = (problem: string) => ({ flaw: { text: '{problem}', values: { problem } } });
  if (text.length > MOST_DEFINITION) {
    return { flaw: { text: texts.unreadable } };
  }
  try {
    const { name: given, ...own } = JSON.parse(text) as { name: string };
    // As a list will show it.
    const name = typeof given === 'string' ? cut(given) : given;
    const { program, unfinished } = checkedProgram({ format: 1, version, code, definition: { pane: 'main', ...own } });
    if (!program || unfinished) {
      return { flaw: unfinished ?? { text: texts.unreadable } };
    }
    const flaw = flawOfDefinition({ ...program.definition, id, name });
    return flaw === null ? { program, name } : said(flaw);
  } catch (cause) {
    return said(reasonOf(cause));
  }
}
