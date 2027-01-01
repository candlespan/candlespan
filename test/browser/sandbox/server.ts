import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { createSocket, type Socket } from 'node:dgram';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import type { IncomingMessage, RequestListener, ServerResponse } from 'node:http';
import { createServer } from 'node:https';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { bundle } from '../../../build/bundle-part.ts';
import { sandboxFile } from '../../../build/sandbox-file.ts';

export interface TestServers {
  /** Serves host.html and the files with the headers of a case: `${page}/case/${name}/${file}`. */
  readonly page: string;
  /** On another port, so another origin. It serves the cases too, answers everything else, and notes it. */
  readonly other: string;
  /** The paths that `other` was asked for, without the cases. */
  readonly heard: readonly string[];
  /** A port that counts its packets. */
  udp(): Promise<{ readonly port: number; readonly packets: () => number }>;
  close(): void;
}

const at = (name: string) => fileURLToPath(new URL(name, import.meta.url));

/** For one day, and only for this run. */
function certificate(): { key: Buffer; cert: Buffer } {
  const folder = mkdtempSync(join(tmpdir(), 'candlespan-'));
  try {
    const [key, cert] = [join(folder, 'key.pem'), join(folder, 'cert.pem')];
    // Without a named curve the openssl of macOS writes one that browsers do not take.
    const curve = ['-pkeyopt', 'ec_paramgen_curve:prime256v1', '-pkeyopt', 'ec_param_enc:named_curve'];
    const names = ['-subj', '/CN=127.0.0.1', '-addext', 'subjectAltName=IP:127.0.0.1'];
    execFileSync(
      'openssl',
      ['req', '-x509', '-newkey', 'ec', ...curve, '-nodes', '-days', '1', ...names, '-keyout', key, '-out', cert],
      { stdio: 'ignore' },
    );
    return { key: readFileSync(key), cert: readFileSync(cert) };
  } finally {
    rmSync(folder, { recursive: true });
  }
}

/** The files of a case. `raw.html` has code of the tests in the place of ours under the real policy, `open.html` the same without it. */
async function madeFiles(): Promise<Record<string, string>> {
  const raw = { worker: 'test/browser/sandbox/raw-worker.ts', page: 'test/browser/sandbox/raw-page.ts' };
  const [host, real, closed, open] = await Promise.all([
    bundle(at('host.ts')),
    sandboxFile(),
    sandboxFile(raw),
    sandboxFile({ ...raw, policy: false }),
  ]);
  return {
    'host.html': '<!doctype html><title>host</title><script src="host.js" defer></script>',
    'host.js': host,
    'sandbox.html': real,
    'raw.html': closed,
    'open.html': open,
  };
}

const typeOf = (path: string) =>
  path.endsWith('.html')
    ? 'text/html; charset=utf-8'
    : path.endsWith('.js')
      ? 'text/javascript'
      : path.endsWith('.css')
        ? 'text/css'
        : 'text/plain';

/**
 * Two servers with https: a sandboxed frame from http is no secure context, and then half of what a script can try fails for that
 * reason only. `cases`: headers by name.
 */
export async function startServers(cases: Readonly<Record<string, Record<string, string>>>): Promise<TestServers> {
  const [keys, files] = [certificate(), await madeFiles()];
  const heard: string[] = [];
  const sockets: Socket[] = [];
  const ofCase = ({ url = '' }: IncomingMessage, response: ServerResponse): boolean => {
    const [, name = '', file = ''] = /^\/case\/([^/]+)\/([^/?]+)/.exec(url) ?? [];
    if (!Object.hasOwn(cases, name) || !Object.hasOwn(files, file)) {
      return false;
    }
    response
      .writeHead(200, { 'content-type': typeOf(file), 'cache-control': 'no-cache', ...cases[name] })
      .end(files[file]);
    return true;
  };
  const servePage: RequestListener = (request, response) =>
    void (ofCase(request, response) || response.writeHead(404).end());
  const listen: RequestListener = (request, response) => {
    if (ofCase(request, response)) {
      return;
    }
    const { url = '' } = request;
    heard.push(url);
    const type = url.endsWith('events') ? 'text/event-stream' : typeOf(url);
    response.writeHead(200, {
      'access-control-allow-origin': '*',
      'access-control-allow-headers': '*',
      'content-type': type,
    });
    response.end(url.endsWith('events') ? 'data: 1\n\n' : url.endsWith('.js') ? 'globalThis.came = 1' : 'x');
  };
  const servers = [createServer(keys, servePage), createServer(keys, listen)] as const;
  servers[1].on('upgrade', ({ url = '', headers }, socket) => {
    heard.push(url);
    socket.on('error', () => {});
    const accept = createHash('sha1')
      .update(`${headers['sec-websocket-key']}258EAFA5-E914-47DA-95CA-C5AB0DC85B11`)
      .digest('base64');
    socket.end(
      `HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Accept: ${accept}\r\n\r\n`,
    );
  });
  const [page, other] = await Promise.all(
    servers.map(async (server) => {
      await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
      return `https://127.0.0.1:${(server.address() as AddressInfo).port}`;
    }),
  );
  return {
    page: page!,
    other: other!,
    heard,
    async udp() {
      let packets = 0;
      const socket = createSocket('udp4').on('message', () => packets++);
      sockets.push(socket);
      await new Promise<void>((resolve) => socket.bind(0, '127.0.0.1', resolve));
      return { port: socket.address().port, packets: () => packets };
    },
    close() {
      for (const server of servers) {
        server.closeAllConnections();
        server.close();
      }
      for (const socket of sockets) {
        socket.close();
      }
    },
  };
}
