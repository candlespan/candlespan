// The public examples, and the page that shows them with their code.
import { readdirSync, readFileSync } from 'node:fs';
import { expect, test } from '@playwright/test';

const folder = 'examples/gallery';
const names = readdirSync(folder, { withFileTypes: true }).flatMap((each) => (each.isDirectory() ? each.name : []));

for (const name of names) {
  test(`${name}: in the list, runs without an error and without a network, and the code shown is its file`, async ({
    page,
  }) => {
    const wrong: string[] = [];
    page.on('pageerror', (error) => void wrong.push(String(error)));
    page.on('console', (message) => message.type() === 'error' && wrong.push(message.text()));
    page.on(
      'request',
      (request) => !/^(http:\/\/localhost|data:|blob:)/.test(request.url()) && wrong.push(request.url()),
    );
    await page.goto(`/${folder}/#${name}`);
    const link = page.getByRole('navigation').locator('[aria-current]');
    await expect(link).toHaveAttribute('href', `#${name}`);
    // An example can have several charts, and other groups in front of them.
    const chart = page
      .frameLocator('#example')
      .getByRole('group', { name: /(ACME, (5s|1m|5m|1D|1W)|My file, 1m), \d/ })
      .first();
    await expect(chart).toBeVisible({ timeout: 15_000 });
    await page.getByRole('tab', { name: 'main.ts' }).click();
    expect(await page.locator('#code').textContent()).toBe(readFileSync(`${folder}/${name}/main.ts`, 'utf8'));
    await expect(page.locator('#example')).toBeHidden();
    expect(wrong).toEqual([]);
  });
}

test('the list, "Back" and the arrow keys', async ({ page }) => {
  await page.goto(`/${folder}/`);
  const title = page.getByRole('heading', { level: 1 });
  await expect(title).toHaveText('Everything together');
  await page.getByRole('link', { name: 'Indicators' }).click();
  await expect(title).toHaveText('Indicators');
  await page.goBack();
  await expect(title).toHaveText('Everything together');
  await page.getByRole('tab', { name: 'Example' }).focus();
  await page.keyboard.press('ArrowRight');
  await expect(page.getByRole('tab', { name: 'main.ts' })).toBeFocused();
  await expect(page.locator('#code')).toContainText('createChart(');
  await expect(page.locator('#code .word').first()).toHaveText('import');
});
