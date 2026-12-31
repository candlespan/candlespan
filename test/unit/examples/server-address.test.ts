import { once } from 'node:events';
import type { AddressInfo } from 'node:net';
import { expect, onTestFinished, test } from 'vitest';
import { layoutServer, layoutTable } from '../../../examples/layout-server.ts';
import { scriptServer, scriptTable } from '../../../examples/script-server.ts';
import { studyServer } from '../../../examples/study-server.ts';

const ann = () => 'ann';
test.each([
  ['layout-server', () => layoutServer(layoutTable(), ann)],
  ['script-server', () => scriptServer(scriptTable(), ann)],
  [
    'study-server',
    () => studyServer({ userOf: ann, scriptsOf: () => [], barsOf: () => null, runApart: () => Promise.reject() }),
  ],
])('%s: an address that nobody can read is a mistake of the one who asks', async (_, make) => {
  const server = make().listen(0, '127.0.0.1');
  onTestFinished(() => void server.close());
  await once(server, 'listening');
  const answer = await fetch(`http://127.0.0.1:${(server.address() as AddressInfo).port}//`);
  expect(answer.status).toBe(400);
});
