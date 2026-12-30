import { findPackageJSON } from 'node:module';
import { dirname, join } from 'node:path';

/** A file of a package that is installed here or in a folder above, where a copy of this repository inside of it finds it too. */
export const installed = (name: string, file = ''): string =>
  join(dirname(findPackageJSON(name, import.meta.url)!), file);
