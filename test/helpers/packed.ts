import { execFileSync } from 'node:child_process';
import { join } from 'node:path';
import { packages, type Package } from '../../build/packages.ts';

export type Packed = Package & { tarball: string };

/** What `npm pack` makes of each package, in this folder. */
export const packed = (folder: string): Packed[] =>
  packages.map((each) => {
    const args = ['pack', `./${each.folder}`, '--pack-destination', folder, '--loglevel=error'];
    return { ...each, tarball: join(folder, execFileSync('npm', args, { encoding: 'utf8' }).trim()) };
  });
