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

test('Aroon says how new a high and a low are, and not how old', async () => {
  const about = async (name: string) =>
    (await tableOf(`${name}/indicators`, name)).texts!['How new the last high and low are'];
  expect(await about('fr')).toBe('À quel point le dernier plus haut et plus bas sont récents');
  expect(await about('zh-CN')).toBe('最近高点和低点有多新');
});

test('Polish has one word for what a trader searches', async () => {
  const { texts } = await tableOf('pl', 'pl');
  const own = Object.values(texts!).map((text) => text.replace(/\{\w+\}/g, ''));
  expect(own.filter((text) => /symbol/i.test(text))).toEqual([]);
});
