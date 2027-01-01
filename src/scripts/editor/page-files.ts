import type { ScriptFile } from '../files.ts';

/** Bytes. Looked at before a file is read. */
const LARGEST = 20_000_000;

/** Asks for a file. null: it is too large to be read. Nothing comes if the trader picks none. */
export function pickFile(take: (file: ScriptFile | null, name: string) => void, fail: (error: unknown) => void): void {
  const input = Object.assign(document.createElement('input'), { type: 'file', accept: '.ts,.json' });
  input.addEventListener('change', () => {
    const file = input.files?.[0];
    if (!file) {
      return;
    }
    if (file.size > LARGEST) {
      return take(null, file.name);
    }
    file.text().then((text) => take({ name: file.name, text }, file.name), fail);
  });
  input.click();
}

export function download({ name, text }: ScriptFile): void {
  const url = URL.createObjectURL(new Blob([text], { type: 'text/plain' }));
  Object.assign(document.createElement('a'), { href: url, download: name }).click();
  // The browser has begun with it by then.
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
}
