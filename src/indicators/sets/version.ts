import type { Available } from '../options.ts';
import { isSource, type SourceState } from '../source.ts';

type Version = NonNullable<SourceState['versions']>[string];

/** Of one from a list, as the list tells it. Undefined: it is none, or its list does not tell. */
export function versionOf(available: readonly Available[], id: string): Version | undefined {
  const versions = available.filter(isSource).find(({ prefix }) => id.startsWith(prefix))?.state.versions;
  const version = versions && Object.hasOwn(versions, id) ? versions[id] : undefined;
  return typeof version?.versionId === 'string' ? version : undefined;
}
