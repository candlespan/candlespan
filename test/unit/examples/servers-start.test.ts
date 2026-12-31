// The files and the guides say `node examples/NAME.ts`. Node only takes the types away, so a file of src/ that needs more ends the server.
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { expect, onTestFinished, test } from 'vitest';

/** Any free port in place of that of the file, which somebody may use. */
const FREE_PORT = `data:text/javascript,${encodeURIComponent(`
  import { Server } from 'node:net';
  const { listen } = Server.prototype;
  Server.prototype.listen = function (_port, ...more) { return listen.call(this, 0, ...more); };
`)}`;

test.each(['layout-server', 'script-server', 'study-server'])('node examples/%s.ts starts', async (name) => {
  const folder = mkdtempSync(join(tmpdir(), 'candlespan-server-')); // for its database
  const server = spawn(process.execPath, ['--import', FREE_PORT, resolve(`examples/${name}.ts`)], { cwd: folder });
  const ended = once(server, 'close');
  onTestFinished(async () => {
    server.kill();
    await ended;
    rmSync(folder, { recursive: true });
  });
  let said = '';
  server.stdout.on('data', (text) => (said += text));
  server.stderr.on('data', (text) => (said += text));
  await Promise.race([once(server.stdout, 'data'), ended]);
  // Some versions of Node also warn that a part of them is experimental.
  expect(said).toMatch(/^http:\/\/127\.0\.0\.1:/m);
});
