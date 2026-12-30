import { translate } from '../text.ts';
import type { Language } from '../types.ts';
import type { Note } from './legend-rows.ts';

/** What a trader has to know about the modules, each in the order of the list. */
export interface ModuleMessages {
  readonly failed: readonly string[]; // titles
  readonly loading: readonly string[]; // titles
  readonly notices: readonly string[]; // in the words of the modules
}

/** What is missing goes first, where a low chart still has a place. */
export function messageRows({ failed, loading, notices }: ModuleMessages, language: Language): Note[] {
  const about = (module: string) => ({ module: translate(language, module) });
  return [
    ...failed.map((title) => translate(language, '{module}: error', about(title))),
    ...notices,
    ...loading.map((title) => translate(language, '{module}: loading', about(title))),
  ].map((label) => ({ label }));
}
