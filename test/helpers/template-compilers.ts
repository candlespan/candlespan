import { execSync } from 'node:child_process';
import { resolve } from 'node:path';

/** The folder with them, and where a part of it lies. npm fetches it the first time. */
export function installed(folder: string): (path: string) => string {
  execSync('npm install --no-audit --no-fund', { cwd: folder });
  return (path) => resolve(folder, 'node_modules', path);
}

export const NGC = '@angular/compiler-cli/bundles/src/bin/ngc.js';

/** The compilers that read a template. Each says what Node has to run for a tsconfig.json. */
export function templateCompilers() {
  const at = installed('test/typescript-6');
  return {
    vue: (tsconfig: string) => [at('vue-tsc/bin/vue-tsc.js'), '-p', tsconfig],
    svelte: (tsconfig: string) => [
      at('svelte-check/bin/svelte-check'),
      '--tsconfig',
      tsconfig,
      '--fail-on-warnings',
      '--output',
      'human-verbose',
      '--no-color',
    ],
    angular: (tsconfig: string) => [at(NGC), '-p', tsconfig],
  };
}
