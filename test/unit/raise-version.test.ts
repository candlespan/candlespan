import { globSync, readFileSync } from 'node:fs';
import { expect, test } from 'vitest';
import { raised, raisedAddresses } from '../../build/raise-version.ts';

test('raised: only what is ours gets the version, and the file stays as npm writes it', () => {
  const other = { version: '0.1.0', resolved: 'https://registry.npmjs.org/other/-/other-0.1.0.tgz' };
  const ours = (version: string) => ({ version, peerDependencies: { '@candlespan/core': version, react: '0.1.0' } });
  const lock = (version: string) => ({
    name: 'app',
    version: '0.1.0',
    packages: {
      '': { name: 'app', version: '0.1.0' },
      '../../packages/react': { name: '@candlespan/react', ...ours(version) },
      'node_modules/@candlespan/vue': ours(version),
      'node_modules/other': other,
    },
  });
  const text = (file: object) => `${JSON.stringify(file, null, 2)}\n`;
  expect(raised(text(lock('0.1.0')), '0.1.1')).toBe(text(lock('0.1.1')));
  expect(raised(text({ name: '@candlespan/core', ...ours('0.1.0') }), '0.2.0')).toBe(
    text({ name: '@candlespan/core', ...ours('0.2.0') }),
  );
});

test('the files of the repository have the version of the core already', () => {
  const { version } = JSON.parse(readFileSync('package.json', 'utf8')) as { version: string };
  for (const path of globSync([
    'package.json',
    'package-lock.json',
    'packages/*/package.json',
    'examples/*/package-lock.json',
  ])) {
    const text = readFileSync(path, 'utf8');
    expect(raised(text, version), path).toBe(text);
  }
  const guide = readFileSync('docs/javascript.md', 'utf8');
  expect(raisedAddresses(guide, version)).toBe(guide);
  expect(raisedAddresses(guide, '9.8.7')).toContain('/npm/@candlespan/indicators@9.8.7/dist/volume.js');
});
