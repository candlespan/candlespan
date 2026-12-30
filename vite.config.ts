import { svelte } from '@sveltejs/vite-plugin-svelte';
import vue from '@vitejs/plugin-vue';
import { defineConfig } from 'vite';
import { aliases } from './build/packages.ts';
import { serveMonaco } from './build/serve-monaco.ts';
import { serveSandbox } from './build/serve-sandbox.ts';

// The dev server serves src/ and the development pages. Left to itself, Vite also scans the HTML of the examples and
// fails on their imports of the built package. Only the pages for the frameworks have a dependency.
export default defineConfig({
  plugins: [
    vue(),
    svelte({ configFile: false }),
    serveSandbox({
      '/sandbox.html': {},
      // For tests that break it by hand.
      '/test/browser/sandbox/not-sealed.html': { worker: 'test/browser/sandbox/not-sealed.ts' },
      '/test/browser/sandbox/no-policy.html': { policy: false },
    }),
    serveMonaco('/candlespan-monaco/'),
  ],
  // The templates import the packages, as the app that copies them does.
  resolve: { alias: aliases('/') },
  optimizeDeps: {
    noDiscovery: true,
    include: [
      'react',
      'react-dom',
      'react-dom/client',
      'react/jsx-dev-runtime',
      'vue',
      'vue/server-renderer',
      '@angular/compiler',
      '@angular/core',
      '@angular/platform-browser',
      'zone.js',
    ],
  },
});
