import { transform } from 'sucrase';
import { expect, test } from 'vitest';
import type { AlertChange, AlertSource } from '../../../src/alerts.ts';
import { documents, samplesOf } from '../../helpers/documents.ts';

/** The `source` of docs/alerts.md, with this `fetch`. */
function sourceOf(fetch: (url: string, init: RequestInit) => Promise<Response>): Required<AlertSource> {
  const { code } = samplesOf(documents.find(({ path }) => path === 'docs/alerts.md')!)[0]!;
  const plain = transform(code, { transforms: ['typescript', 'imports'] }).code;
  return Function('exports', 'require', 'fetch', `${plain}\nreturn source`)({}, () => ({}), fetch);
}

test('the save of the guide sends all that a server needs to refuse an old change and to do a repeated one once', async () => {
  const rule = { kind: 'price', price: 103, when: 'up' } as const;
  const value = { rule, text: '', paused: false, channels: [] };
  const changes: AlertChange[] = [
    { kind: 'create', requestId: 'r1', id: 'a', value: { ...value, symbolId: 'ACME' } },
    { kind: 'change', requestId: 'r2', id: 'a', value, basedOn: 4 },
    { kind: 'remove', requestId: 'r3', id: 'a', basedOn: 5 },
  ];
  const got: unknown[] = [];
  const { save } = sourceOf(async (_url, { body }) => {
    got.push(JSON.parse(String(body ?? null)));
    return new Response();
  });
  for (const change of changes) {
    await save(change, new AbortController().signal);
  }
  expect(got).toEqual(changes);
});
