// Usage: npm run release [-- --dry-run], after `npm run build`. Publishes every package, the core first, with the options that follow.
// It leaves out a version that npm has already, so after a failure in the middle run it again.
import { execFileSync, spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { packages } from './packages.ts';

const cwd = fileURLToPath(new URL('../', import.meta.url));
// npm would publish a package without its code.
for (const { name, folder } of packages) {
  if (!existsSync(join(cwd, folder, 'dist'))) {
    throw new Error(`${name} is not built`);
  }
}

function isPublished(spec: string): boolean {
  const { status, stdout, stderr } = spawnSync('npm', ['view', spec, 'version'], { cwd, encoding: 'utf8' });
  if (status !== 0 && !stderr.includes('E404')) {
    throw new Error(stderr);
  }
  return status === 0 && stdout.trim() !== '';
}

for (const { name, version, folder } of packages) {
  const spec = `${name}@${version}`;
  if (isPublished(spec)) {
    console.log(`${spec} is on npm already`);
  } else {
    execFileSync('npm', ['publish', `./${folder}`, ...process.argv.slice(2)], { cwd, stdio: 'inherit' });
  }
}
