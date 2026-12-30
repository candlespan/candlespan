import { globSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { expect, test } from 'vitest';
import type { Language } from '../../src/types.ts';

const cwd = fileURLToPath(new URL('../../src/i18n/', import.meta.url));
const languages = globSync('*.ts', { cwd })
  .map((file) => file.replace('.ts', ''))
  .filter((name) => name !== 'pl');
const tables = languages.flatMap((name) =>
  [name, `${name}/indicators`, `${name}/scripts`].map((path) => ({ name, path })),
);
const tableOf = async (path: string, name: string): Promise<Language> =>
  ((await import(/* @vite-ignore */ `${cwd}${path}.ts`)) as Record<string, Language>)[name.replace('-', '')]!;

const placeholders = (text: string) => (text.match(/\{\w+\}/g) ?? []).sort();

// The compiler knows that no text is missing: each table is a `Record` of the texts of its package.
test.each(tables)(
  '$path has each {placeholder} of the English text, and nobody can change it',
  async ({ path, name }) => {
    const { locale, texts } = await tableOf(path, name);
    const polish = await tableOf(path.replace(name, 'pl'), 'pl');
    expect(locale).toBe(name);
    expect(Object.keys(texts!)).toEqual(Object.keys(polish.texts!));
    const wrong = Object.entries(texts!).filter(
      ([english, own]) => own !== own.trim() || !own || `${placeholders(own)}` !== `${placeholders(english)}`,
    );
    expect(wrong).toEqual([]);
    expect(() => ((texts as Record<string, string>)['No data'] = 'x')).toThrow(TypeError);
  },
);
