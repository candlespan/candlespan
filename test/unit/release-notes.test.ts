import { expect, test } from 'vitest';
import { notesOf } from '../../build/release-notes.ts';

test('the notes of a release are the part of its version, with each item on one line', () => {
  const changelog =
    '# Changelog\n\n## 0.1.10\n\n- ten\n\n## 0.1.1\n\n- one\n  and more\n  - below\n- two\n\n## 0.1.0\n\nThe first\n';
  expect(notesOf(changelog, '0.1.1')).toBe('- one and more\n  - below\n- two');
  expect(notesOf(changelog, '0.1.0')).toBe('The first');
  expect(() => notesOf(changelog, '0.1.2')).toThrow('0.1.2');
  expect(() => notesOf('## 0.1.2\n\n## 0.1.1\n\n- one\n', '0.1.2')).toThrow('0.1.2');
});
