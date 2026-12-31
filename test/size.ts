// Usage: node test/size.ts. Reports the core alone and what every other entry point adds to it, and fails when the
// minified and gzipped core is above 65 kB.
// Or the file for scripts above 65 kB.
import { globSync } from 'node:fs';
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
if (report('@candlespan/core:', core.code, `, limit ${kilobytes(LIMIT)}`) > LIMIT) {
  process.exitCode = 1;
}

for (const input of globSync((packaging as { entry: string[] }).entry).filter((path) => path !== CORE)) {
  const { code } = await bundle(input, core.files);
  report(`${entryOf(input)!.name.replaceAll('*', basename(input, '.ts'))} adds`, code);
}

const sandbox = Buffer.from(await sandboxFile());
if (report('sandbox.html:', sandbox, `, limit ${kilobytes(SANDBOX_LIMIT)}`) > SANDBOX_LIMIT) {
  process.exitCode = 1;
}
