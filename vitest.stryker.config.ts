import { svelte } from '@sveltejs/vite-plugin-svelte';
import { defineConfig } from 'vitest/config';

export default defineConfig({
  plugins: [svelte({ configFile: false })],
  test: {
    testTimeout: 120_000, // as in vitest.config.ts
    include: ['test/unit/**/*.test.ts'],
    exclude: [
      // Every mutant runs its tests again. These take most of the time and notice nothing that the others miss.
      'test/unit/**/*-random.test.ts',
      // They read the sources, which are longer here because all mutants are in them, or the documents.
      'test/unit/{architecture,docs,i18n-sources}.test.ts',
      'test/unit/scripts/sdk-text.test.ts',
      // They bundle the sources, which are longer here too.
      'test/unit/{run/seal*,sandbox/sandbox-file}.test.ts',
    ],
  },
});
