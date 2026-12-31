// Usage: node build/readme-picture.ts. Writes the two pictures of README.md: the example "Everything together", dark and light.
import { chromium } from '@playwright/test';
import { fileURLToPath } from 'node:url';
import { createServer } from 'vite';

const at = (path: string) => fileURLToPath(new URL(`../${path}`, import.meta.url));
/** The made-up prices end here, so another run has the same bars. Only the last one differs a little. */
const NOW = new Date('2026-03-12T15:04:00Z');
const SIZE = { width: 1280, height: 640 };

let look = 'dark';
const server = await createServer({
  server: { port: 5190, hmr: false },
  plugins: [
    {
      name: 'look',
      enforce: 'pre',
      transform(code, id) {
        if (!id.split('?')[0]!.endsWith('/examples/gallery/everything/main.ts')) {
          return;
        }
        const changed = code
          .replace('modules: [', `modules: [theme(${look}),`)
          .replace(
            'available: [sma, ema, rsi, macd]',
            `$&, initial: [{ id: 'ema' }, { id: 'sma', inputs: { length: 50 } }, { id: 'rsi' }]`,
          )
          .replace("interval: '5s'", "interval: '15s'");
        return `import { dark, light, theme } from '@candlespan/core/theme'\n${changed}`;
      },
    },
  ],
});
await server.listen();
const browser = await chromium.launch();
try {
  for (look of ['dark', 'light']) {
    server.moduleGraph.invalidateAll();
    const page = await browser.newPage({ viewport: SIZE, deviceScaleFactor: 2 });
    await page.clock.setFixedTime(NOW); // no bar closes while the picture is taken
    await page.goto('http://localhost:5190/examples/gallery/everything/');
    const chart = page.getByRole('group', { name: /ACME, 15s, \d/ });
    await chart.waitFor();
    await page.getByText('RSI 14').first().waitFor();
    await page.waitForTimeout(1000); // what loads later is in the row by then
    await page.screenshot({ path: at(`.github/chart-${look}.png`) });
    await page.close();
  }
} finally {
  await browser.close();
  await server.close();
}
