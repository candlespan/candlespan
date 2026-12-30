import { svelte } from '@sveltejs/vite-plugin-svelte';
import { defineConfig } from 'vitest/config';

export default defineConfig({
  plugins: [svelte({ configFile: false })],
  // For what never ends. A test of three seconds takes 50 on the slow cores of a busy machine.
  test: { include: ['test/unit/**/*.test.ts'], passWithNoTests: true, testTimeout: 120_000, hookTimeout: 120_000 },
});
