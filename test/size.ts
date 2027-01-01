// Usage: node test/size.ts. Reports the core alone and what every other entry point adds to it, and fails when the
// minified and gzipped core is above 65 kB.
// Or the file for scripts above 115 kB. Or when the README says a size that is off by more than 1 kB.
import { globSync, readFileSync } from 'node:fs';
import { basename } from 'node:path';
import { gzipSync } from 'node:zlib';
import { build, type Rolldown } from 'vite';
import { sandboxFile } from '../build/sandbox-file.ts';
import { entryOf, isPeer } from '../build/packages.ts';
import packaging from '../tsdown.config.ts';

const CORE = 'src/index.ts';
const LIMIT = 65_000;
const SANDBOX_LIMIT = 115_000;

/** The code of an entry point without the files in `loaded`, which the page has already. */
async function bundle(input: string, loaded: string[] = []): Promise<{ code: Buffer; files: string[] }> {
  const result = await build({
    configFile: false,
    logLevel: 'silent',
    // Not `build.lib`: it keeps the whitespace of ES output.
    build: {
      write: false,
      modulePreload: false,
      rolldownOptions: { input, preserveEntrySignatures: 'strict', external: [isPeer, ...loaded] },
    },
  });
  const { output } = result as Rolldown.RolldownOutput;
  return {
    // Assets too: a stylesheet or a worker would be shipped as well.
    code: Buffer.concat(output.map((each) => Buffer.from(each.type === 'chunk' ? each.code : each.source))),
    files: output.flatMap((each) => (each.type === 'chunk' ? each.moduleIds : [])),
  };
}

/** Bytes of each entry point, by its name. */
const measured = new Map<string, number>();

const kilobytes = (bytes: number) => `${(bytes / 1000).toFixed(1)} kB`;

function report(title: string, code: Buffer, note = ''): number {
  const bytes = gzipSync(code).length;
  console.log(`${title} ${kilobytes(code.length)} minified, ${kilobytes(bytes)} gzip${note}`);
  return bytes;
}

const core = await bundle(CORE);
if (!core.code.includes('createChart')) {
  throw new Error('the bundle does not export createChart');
}
const coreBytes = report('@candlespan/core:', core.code, `, limit ${kilobytes(LIMIT)}`);
measured.set('@candlespan/core', coreBytes);
if (coreBytes > LIMIT) {
  process.exitCode = 1;
}

for (const input of globSync((packaging as { entry: string[] }).entry).filter((path) => path !== CORE)) {
  const { code } = await bundle(input, core.files);
  const name = entryOf(input)!.name.replaceAll('*', basename(input, '.ts'));
  measured.set(name, report(`${name} adds`, code));
}

const sandbox = Buffer.from(await sandboxFile());
if (report('sandbox.html:', sandbox, `, limit ${kilobytes(SANDBOX_LIMIT)}`) > SANDBOX_LIMIT) {
  process.exitCode = 1;
}

// The website reads this table too. One size for several names counts for each of them.
const rows = [
  ...readFileSync('README.md', 'utf8').matchAll(/^\| .*? ?\| (.*`@candlespan\/.*) \| ([\d, ]+) \| .+ \|$/gm),
];
if (!rows.length) {
  throw new Error('README.md has no table with sizes');
}
for (const [, names, sizes] of rows) {
  const said = sizes!.split(',').map(Number);
  for (const [i, [, name]] of [...names!.matchAll(/`(@candlespan\/[^`]+)`/g)].entries()) {
    const [bytes, inReadme] = [measured.get(name!), said[i] ?? said[0]!];
    if (bytes === undefined || Math.abs(bytes / 1000 - inReadme) > 1) {
      console.error(
        `README.md says ${inReadme} kB for ${name}, measured: ${bytes === undefined ? 'nothing' : kilobytes(bytes)}`,
      );
      process.exitCode = 1;
    }
  }
}
