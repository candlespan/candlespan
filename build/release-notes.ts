// Usage: node build/release-notes.ts. Prints what CHANGELOG.md says about the version of package.json, for the release on GitHub.
import { readFileSync } from 'node:fs';

/** The part of one version. Each item is on one line, because GitHub shows a line break of a release as one. */
export function notesOf(changelog: string, version: string): string {
  const part = changelog.split(/^## /m).find((each) => each.startsWith(`${version}\n`));
  const notes = part
    ?.slice(version.length)
    .trim()
    .replace(/\n +(?! |- )/g, ' ');
  if (!notes) {
    throw new Error(`CHANGELOG.md has nothing about ${version}`);
  }
  return notes;
}

if (import.meta.main) {
  const read = (path: string) => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8');
  const { version } = JSON.parse(read('package.json')) as { version: string };
  console.log(notesOf(read('CHANGELOG.md'), version));
}
