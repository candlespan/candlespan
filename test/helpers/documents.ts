// The documents for people who use candlespan, and the code in them.
import { globSync, readFileSync } from 'node:fs';
import { posix } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../../', import.meta.url));

export interface Document {
  path: string; // from the root of the repository
  text: string;
}

export interface Sample {
  path: string;
  line: number; // of the first line of code
  language: string;
  code: string;
}

export const documents: Document[] = globSync(
  ['*.md', 'docs/*.md', 'examples/*.md', 'packages/*/README.md', 'templates/*/*.md'],
  { cwd: root },
).map((path) => ({ path: path.replaceAll('\\', '/'), text: readFileSync(root + path, 'utf8') }));

export function samplesOf({ path, text }: Document): Sample[] {
  return [...text.matchAll(/^```(\w+)\n(.*?)^```$/gms)].map(({ 1: language, 2: code, index }) => ({
    path,
    language: language!,
    code: code!,
    line: text.slice(0, index).split('\n').length + 1,
  }));
}

/** What the `cp` lines of a document take out of the installed core, and where in `src` it is then, or in the `src/app` of Angular. The first one for a place counts: a later one is another way, and the samples are for the first. */
export const copiesOf = ({ text }: Document) =>
  [...text.matchAll(/^cp (?:-r )?node_modules\/@candlespan\/core\/(\S+) src\/(?:app\/)?(\S+)$/gm)]
    .map(([, from, to]) => ({ from: from!, to: to! }))
    .filter(({ to }, i, all) => all.findIndex((each) => each.to === to) === i);

const withoutCode = (text: string) =>
  text.replace(/^```.*?^```$/gms, '').replace(/`[^`\n]+`/g, (code) => code.replace(/[[\]]/g, ''));

/** As GitHub names the headings of a page. */
export function anchorsOf(text: string): Set<string> {
  const anchors = new Set<string>();
  for (const [, heading] of text.replace(/^```.*?^```$/gms, '').matchAll(/^#+ (.+)$/gm)) {
    const name = heading!
      .toLowerCase()
      .replace(/[^\p{L}\p{N}\s_-]/gu, '')
      .replace(/\s/g, '-');
    let anchor = name;
    for (let i = 1; anchors.has(anchor); i++) {
      anchor = `${name}-${i}`;
    }
    anchors.add(anchor);
  }
  return anchors;
}

/** Links to a file or a heading that does not exist, and those that are written in another way than `[text](target)`. */
export function deadLinks(documents: readonly Document[], exists: (path: string) => boolean): string[] {
  return documents.flatMap(({ path, text }) => {
    const links = withoutCode(text).matchAll(/\]\(([^)]*)\)|\]\[.*?\]|^ *\[.+?\]:.*$/gm);
    const targets = [...links].map(([link, target]) => target ?? link);
    return targets
      .filter((target) => {
        if (/^https:\/\//.test(target)) {
          return false;
        }
        const [file, anchor] = target.split('#') as [string, string?];
        const linked = file ? posix.join(posix.dirname(path), file) : path;
        const page = documents.find((each) => each.path === linked);
        if (!page && !exists(linked)) {
          return true;
        }
        return anchor !== undefined && !(page && anchorsOf(page.text).has(anchor));
      })
      .map((target) => `${path}: ${target}`);
  });
}
