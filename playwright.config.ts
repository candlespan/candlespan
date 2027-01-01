import { defineConfig, devices } from '@playwright/test';

const url = 'http://localhost:5179';
/** The same pages with React 18. */
export const react18 = 'http://localhost:5180';

export default defineConfig({
  testDir: 'test/browser',
  // Only ends a test that hangs, for a busy machine needs long for many steps. What fails is told after the 5 s of `expect`.
  timeout: 60_000,
  globalTimeout: 4 * 3_600_000,
  // Fonts and graphics are part of a picture. There are some of macOS and of the container, see test/container.sh.
  ignoreSnapshots: process.platform !== 'darwin' && !process.env.TEST_CONTAINER,
  // A forgotten `test.only` would leave out all other tests and be green.
  forbidOnly: !!process.env.CI,
  // On GitHub the logs need a login, and annotations do not: they name each test that failed.
  reporter: process.env.GITHUB_ACTIONS ? [['dot'], ['github']] : undefined,
  use: { baseURL: url },
  // Pictures of Firefox and WebKit have no blur behind glass. On the screen it is there: their videos show it.
  projects: [
    { name: 'chromium', use: devices['Desktop Chrome'] },
    // After an hour or so of tests it takes localhost for a tracker, warns in the console and may clear its storage. 0: off.
    {
      name: 'firefox',
      use: {
        ...devices['Desktop Firefox'],
        // On Linux it tests the driver once as it starts, and has no WebGL 2 until it ends when that takes some seconds.
        launchOptions: {
          firefoxUserPrefs: { 'privacy.bounceTrackingProtection.mode': 0, 'webgl.force-enabled': true },
        },
      },
    },
    { name: 'webkit', use: devices['Desktop Safari'] },
  ],
  webServer: [
    // Ready with its sandbox: the server builds that at the first request, and the first test with a script would have to wait for it.
    { command: 'vite --port 5179 --strictPort', url: `${url}/sandbox.html`, timeout: 30_000 },
    {
      command: 'vite --config test/react18.vite.config.ts --port 5180 --strictPort',
      url: `${react18}/test/browser/react.html`,
      timeout: 30_000,
    },
  ],
});
