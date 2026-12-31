// The layouts of traders on a server of yours, to read and to copy: `node examples/layout-server.ts`. The page has its other half in
// docs/layouts.md. The database is the one that comes with Node, so take yours, and keep the transaction in `save`.
// In a folder of yours the last two imports are one from '@candlespan/layouts'.
import { createServer, type IncomingMessage, type Server } from 'node:http';
import { DatabaseSync } from 'node:sqlite';
import type { EarlierLayout, LayoutAnswer, LayoutChange, LayoutRow } from '../src/layouts.ts';
import { applyLayouts } from '../src/layouts/rules.ts';

/** Bytes of one layout. All drawings of a trader are in one of the rows. */
const LARGEST = 5_000_000;
/** Layouts of one trader. A removed one is a small row for 30 days, and does not count. */
const MOST_LAYOUTS = 500;

export function layoutTable(file = ':memory:') {
  const db = new DatabaseSync(file);
  db.exec(`
    create table if not exists layouts (owner text, id text, rev integer not null, value text not null, at integer not null, primary key (owner, id));
    create table if not exists earlier (owner text, id text, list text not null, primary key (owner, id));
  `);
  const load = (owner: string): LayoutRow[] =>
    db
      .prepare('select id, rev, value, at from layouts where owner = ?')
      .all(owner)
      .map((row) => ({ ...(row as unknown as LayoutRow), value: JSON.parse(row.value as string) }));
  const earlier = (owner: string, id: string): readonly EarlierLayout[] => {
    const row = db.prepare('select list from earlier where owner = ? and id = ?').get(owner, id);
    return row ? JSON.parse(row.list as string) : [];
  };

  function store(owner: string, changes: readonly LayoutChange[], now: number): LayoutAnswer[] {
    const before = new Map(load(owner).map((row) => [row.id, row]));
    const user = { rows: new Map(before), earlier: new Map(changes.map(({ id }) => [id, earlier(owner, id)])) };
    const answer = (change: LayoutChange): LayoutAnswer => {
      const isNew = change.value !== null && !user.rows.get(change.id)?.value;
      if (isNew && [...user.rows.values()].filter(({ value }) => value).length >= MOST_LAYOUTS) {
        return { id: change.id, refused: { text: 'You have too many layouts. Delete one first' } };
      }
      // This one alone: the others are stored, and the trader reads why.
      if (Buffer.byteLength(JSON.stringify(change.value)) > LARGEST) {
        return { id: change.id, refused: { text: 'This layout is too large. Delete some of its drawings' } };
      }
      return applyLayouts(user, [change], now)[0]!;
    };
    const answers = new Map<LayoutChange, LayoutAnswer>();
    // The removed ones first, for they make room for the new ones.
    for (const change of changes) {
      if (change.value === null) {
        answers.set(change, answer(change));
      }
    }
    for (const change of changes) {
      if (change.value !== null) {
        answers.set(change, answer(change));
      }
    }
    for (const [id, row] of user.rows) {
      if (row === before.get(id)) {
        continue;
      }
      db.prepare('insert or replace into layouts values (?, ?, ?, ?, ?)').run(
        owner,
        id,
        row.rev,
        JSON.stringify(row.value),
        row.at,
      );
      db.prepare('insert or replace into earlier values (?, ?, ?)').run(
        owner,
        id,
        JSON.stringify(user.earlier.get(id)),
      );
    }
    // Those that were removed long ago.
    for (const id of before.keys()) {
      if (user.rows.has(id)) {
        continue;
      }
      for (const table of ['layouts', 'earlier']) {
        db.prepare(`delete from ${table} where owner = ? and id = ?`).run(owner, id);
      }
    }
    return changes.map((change) => answers.get(change)!);
  }

  return {
    load,
    earlier,
    /** Reading, comparing and writing are one transaction. Without it one of two devices that save at once would lose its change. */
    save(owner: string, changes: readonly LayoutChange[], now = Date.now()): LayoutAnswer[] {
      db.exec('begin immediate');
      try {
        const answers = store(owner, changes, now);
        db.exec('commit');
        return answers;
      } catch (cause) {
        db.exec('rollback');
        throw cause;
      }
    },
  };
}

/** Bytes of a request. A browser keeps up to 5 million letters for a site, of up to 3 bytes each, so all that waits in one fits. */
const LARGEST_BODY = 20_000_000;

/** null: it is larger than all layouts of a trader can be. */
async function bodyOf(request: IncomingMessage): Promise<string | null> {
  const parts: Buffer[] = [];
  let size = 0;
  for await (const part of request as AsyncIterable<Buffer>) {
    size += part.length;
    if (size > LARGEST_BODY) {
      return null;
    }
    parts.push(part);
  }
  return Buffer.concat(parts).toString();
}

/** Whether it has what the table needs. The rest is checked by the page, which trusts no layout, not even one of yours. */
function isChange(change: Partial<LayoutChange> | null): change is LayoutChange {
  const { id, basedOn, value } = change ?? {};
  return (
    typeof id === 'string' &&
    /^[\w-]{1,100}$/.test(id) &&
    Number.isSafeInteger(basedOn) &&
    basedOn! >= 0 &&
    typeof value === 'object' &&
    !Array.isArray(value)
  );
}

/** `userOf`: who has signed in, from the cookie or token of your site. Never what the address says. */
export function layoutServer(
  table: ReturnType<typeof layoutTable>,
  userOf: (request: IncomingMessage) => string | null,
): Server {
  const answerTo = async (request: IncomingMessage): Promise<number | object> => {
    const { pathname } = new URL(request.url ?? '/', 'http://localhost');
    const [, users, owner, layouts, id, earlier, ...more] = pathname.split('/').map(decodeURIComponent);
    if (users !== 'users' || !owner || layouts !== 'layouts' || more.length) {
      return 404;
    }
    // Another one can have signed in since the page was opened: then nothing of it goes to the wrong account.
    if (userOf(request) !== owner) {
      return 403;
    }
    if (request.method === 'GET' && id === undefined) {
      return table.load(owner);
    }
    if (request.method === 'GET' && earlier === 'earlier') {
      return table.earlier(owner, id!);
    }
    if (request.method !== 'PATCH' || id !== undefined) {
      return 404;
    }
    const body = await bodyOf(request);
    if (body === null) {
      return 413;
    }
    const changes: unknown = JSON.parse(body);
    // At most all of them removed, and as many new ones.
    return Array.isArray(changes) && changes.length <= 2 * MOST_LAYOUTS && changes.every(isChange)
      ? table.save(owner, changes)
      : 400;
  };
  return createServer((request, response) => {
    void answerTo(request)
      .catch((cause: unknown) => {
        // An address or a body that nobody can read is not a fault of the server.
        if (cause instanceof SyntaxError || cause instanceof URIError) {
          return 400;
        }
        if ((cause as NodeJS.ErrnoException).code === 'ERR_INVALID_URL') {
          return 400;
        }
        console.error(cause);
        return 500;
      })
      .then((answer) => {
        const isCode = typeof answer === 'number';
        response.writeHead(isCode ? answer : 200, { 'content-type': 'application/json', 'cache-control': 'no-store' });
        response.end(JSON.stringify(isCode ? { error: answer } : answer));
      });
  });
}

if (import.meta.main) {
  // Here everybody is Ann. Read your session instead.
  layoutServer(layoutTable('layouts.db'), () => 'ann').listen(4431, '127.0.0.1', () =>
    console.log('http://127.0.0.1:4431/users/ann/layouts'),
  );
}
