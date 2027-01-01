// The scripts of traders on a server of yours, to read and to copy: `node examples/script-server.ts`. The page has its other half in
// docs/script-editor.md. The database is the one that comes with Node, so take yours, and keep the two rules in `save` and `remove`.
// In a folder of yours the last import is from '@candlespan/scripts'.
import { createServer, type IncomingMessage, type Server } from 'node:http';
import { DatabaseSync } from 'node:sqlite';
import type { EarlierText, StoreAnswer, StoredScript } from '../src/scripts.ts';

/** Bytes. A script with its program is far below it. */
const LARGEST = 2_000_000;
/** Older texts of one script. */
const KEPT_TEXTS = 100;
/** Scripts of one trader. */
const MOST_SCRIPTS = 1000;

export function scriptTable(file = ':memory:') {
  const db = new DatabaseSync(file);
  db.exec(`
    create table if not exists scripts (owner text, id text, version_id text not null, script text not null, primary key (owner, id));
    create table if not exists texts (owner text, id text, version integer, time integer, source text, primary key (owner, id, version));
  `);
  const there = (owner: string, id: string): StoredScript | null => {
    const row = db.prepare('select script from scripts where owner = ? and id = ?').get(owner, id);
    return row ? (JSON.parse(row.script as string) as StoredScript) : null;
  };
  return {
    load: (owner: string) =>
      db
        .prepare('select script from scripts where owner = ?')
        .all(owner)
        .map((row) => JSON.parse(row.script as string) as StoredScript),

    save(owner: string, script: StoredScript): StoreAnswer {
      const { id, version, versionId, basedOn, source } = script;
      const { count } = db.prepare('select count(*) as count from scripts where owner = ?').get(owner) as {
        count: number;
      };
      if (basedOn === null && count >= MOST_SCRIPTS) {
        return { refused: { text: 'You have too many scripts. Delete one first' } };
      }
      // Comparing and writing are one statement. With a question first and a write after it, one of two tabs would lose its text.
      const { changes } =
        basedOn === null
          ? db
              .prepare('insert into scripts values (?, ?, ?, ?) on conflict do nothing')
              .run(owner, id, versionId, JSON.stringify(script))
          : db
              .prepare('update scripts set version_id = ?, script = ? where owner = ? and id = ? and version_id = ?')
              .run(versionId, JSON.stringify(script), owner, id, basedOn);
      if (changes === 0) {
        return { newer: there(owner, id) };
      }
      // "Undo" of a delete stores the same version again.
      db.prepare('insert or replace into texts values (?, ?, ?, ?, ?)').run(owner, id, version, Date.now(), source);
      db.prepare('delete from texts where owner = ? and id = ? and version <= ?').run(owner, id, version - KEPT_TEXTS);
      return 'done';
    },

    remove(owner: string, id: string, versionId: string | null): StoreAnswer {
      const { changes } = db
        .prepare('delete from scripts where owner = ? and id = ? and version_id = ?')
        .run(owner, id, versionId);
      // Texts of scripts that were deleted before this one. Its own stay, for "Undo".
      if (changes) {
        db.prepare(
          'delete from texts where owner = ? and id <> ? and id not in (select id from scripts where owner = ?)',
        ).run(owner, id, owner);
      }
      const left = changes === 0 ? there(owner, id) : null;
      return left ? { newer: left } : 'done';
    },

    history: (owner: string, id: string) =>
      db
        .prepare('select version, time as at, source from texts where owner = ? and id = ? order by version desc')
        .all(owner, id) as unknown as EarlierText[],
  };
}

/** null: it is larger than a script can be. */
async function bodyOf(request: IncomingMessage): Promise<string | null> {
  const parts: Buffer[] = [];
  let size = 0;
  for await (const part of request as AsyncIterable<Buffer>) {
    size += part.length;
    if (size > LARGEST) {
      return null;
    }
    parts.push(part);
  }
  return Buffer.concat(parts).toString();
}

/** Whether it has what the table needs. The rest is checked by the page, which trusts no script, not even one of yours. */
function isScript(script: Partial<StoredScript> | null, id: string): script is StoredScript {
  const isId = (value: unknown) => typeof value === 'string' && value.length > 0 && value.length < 100;
  const { basedOn } = script ?? {};
  // An `author` is for scripts of the broker, and a trader cannot be one.
  return (
    script?.id === id &&
    isId(id) &&
    isId(script.versionId) &&
    (basedOn === null || isId(basedOn)) &&
    Number.isSafeInteger(script.version) &&
    typeof script.source === 'string' &&
    !('author' in script)
  );
}

/** `userOf`: who has signed in, from the cookie or token of your site. Never what the address says. */
export function scriptServer(
  table: ReturnType<typeof scriptTable>,
  userOf: (request: IncomingMessage) => string | null,
): Server {
  const answerTo = async (request: IncomingMessage): Promise<number | object | 'done'> => {
    const { pathname, searchParams } = new URL(request.url ?? '/', 'http://localhost');
    const [, users, owner, scripts, id, history, ...more] = pathname.split('/').map(decodeURIComponent);
    if (users !== 'users' || !owner || scripts !== 'scripts' || more.length) {
      return 404;
    }
    // Another one can have signed in since the page was opened: then nothing of it goes to the wrong account.
    if (userOf(request) !== owner) {
      return 403;
    }
    const what = `${request.method} ${id === undefined ? 'list' : (history ?? 'one')}`;
    if (what === 'GET list') {
      return table.load(owner);
    }
    if (id === undefined) {
      return 404;
    }
    if (what === 'GET history') {
      return table.history(owner, id);
    }
    if (what === 'DELETE one') {
      return table.remove(owner, id, searchParams.get('version'));
    }
    if (what !== 'PUT one') {
      return 404;
    }
    const body = await bodyOf(request);
    if (body === null) {
      return 413;
    }
    const script = JSON.parse(body) as Partial<StoredScript> | null;
    return isScript(script, id) ? table.save(owner, script) : 400;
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
  scriptServer(scriptTable('scripts.db'), () => 'ann').listen(4430, '127.0.0.1', () =>
    console.log('http://127.0.0.1:4430/users/ann/scripts'),
  );
}
