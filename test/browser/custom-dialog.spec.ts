// A dialog of the page over everything: it takes all input, asks before it closes, and gives the focus back.
import { expect, test } from '@playwright/test';
import { nextFrame } from './chart-setup.ts';
import { cross, expectClosed, frame, isOpen, mountContent, opener, root, told } from './content-setup.ts';
import { errors } from './modules-setup.ts';

test('it opens with the focus in its content, Tab stays in it, and each way closes it once', async ({
  page,
  browserName,
}) => {
  await mountContent(page);
  const tab = browserName === 'webkit' ? 'Alt+Tab' : 'Tab';
  const ways: Record<string, () => Promise<unknown>> = {
    escape: () => page.keyboard.press('Escape'),
    cross: () => cross(page, 'dialog').click(),
    beside: () => page.mouse.click(20, 400),
    content: () => page.evaluate(() => window.current.close()),
    api: () => page.evaluate(() => window.apis.deposit.close()),
  };
  for (const [way, close] of Object.entries(ways)) {
    await opener(page, 'Deposit').focus();
    await page.keyboard.press('Enter');
    await expect(page.getByRole('dialog', { name: 'Deposit' }), way).toBeVisible();
    await expect(page.locator('#deposit-one')).toBeFocused();
    await page.keyboard.press(tab);
    await expect(page.locator('#deposit-two')).toBeFocused();
    await page.keyboard.press(tab);
    await expect(cross(page, 'dialog')).toBeFocused();
    expect(await told(page)).toEqual(['deposit made', 'deposit open']);
    await close();
    await expectClosed(page, 'dialog');
    await expect(opener(page, 'Deposit'), way).toBeFocused();
    expect(await told(page), way).toEqual(['deposit cleaned', 'deposit first cleanup', 'deposit closed']);
  }
  expect(await errors(page)).toEqual([]);
});

test('open at once after close: it stays open', async ({ page }) => {
  await mountContent(page);
  await page.evaluate(() => {
    const { deposit } = window.apis;
    deposit.open();
    deposit.close();
    deposit.open();
  });
  await page.waitForTimeout(100);
  await expect(frame(page, 'dialog')).toBeVisible();
  expect(await told(page)).toHaveLength(7);
});

test('the page behind it takes no input, and hears nothing of Escape', async ({ page }) => {
  await mountContent(page);
  await page.evaluate(() => {
    Object.assign(window, { keys: [] });
    addEventListener('keydown', ({ key }) => (window as unknown as { keys: string[] }).keys.push(key));
    window.apis.deposit.open();
  });
  const news = (await opener(page, 'News').boundingBox())!;
  await page.mouse.click(news.x + 5, news.y + 5);
  // That was a press beside it, and nothing more.
  await expectClosed(page, 'dialog');
  await expectClosed(page, 'panel');
  await page.evaluate(() => window.apis.deposit.open());
  await page.keyboard.press('Escape');
  await expectClosed(page, 'dialog');
  expect(await page.evaluate(() => (window as unknown as { keys: string[] }).keys)).toEqual([]);
});

test('beforeClose: false keeps it, also for a second Escape, and one question at a time', async ({ page }) => {
  await mountContent(page, { asks: true });
  await opener(page, 'Deposit').click();
  await page.locator('#deposit-one').fill('500');
  await told(page);
  for (const answer of [false, Promise.resolve(false)]) {
    await page.evaluate(
      (isLate) => void window.answers!.push(isLate ? Promise.resolve(false) : false),
      answer !== false,
    );
    await page.keyboard.press('Escape');
    await nextFrame(page);
    await expect(page.locator('#deposit-one')).toHaveValue('500');
  }
  expect(await told(page)).toEqual(['asked', 'asked']);
  await page.evaluate(() => {
    window.answers!.push(new Promise((resolve) => Object.assign(window, { answer: resolve })));
  });
  await page.keyboard.press('Escape');
  await page.keyboard.press('Escape');
  await cross(page, 'dialog').click();
  await page.evaluate(() => window.apis.deposit.close());
  expect(await told(page)).toEqual(['asked']);
  await expect(frame(page, 'dialog')).toBeVisible();
  await page.evaluate(() => (window as unknown as { answer(may: boolean): void }).answer(true));
  await expectClosed(page, 'dialog');
});

test('beforeClose that throws: it stays, and onError hears of it', async ({ page }) => {
  await mountContent(page);
  await page.evaluate(() => {
    window.apis.deposit.update({
      beforeClose() {
        throw new Error('no answer');
      },
    });
    window.apis.deposit.open();
  });
  await page.keyboard.press('Escape');
  await expect.poll(() => errors(page)).toHaveLength(1);
  await expect(frame(page, 'dialog')).toBeVisible();
  await page.evaluate(() => window.apis.deposit.update({ beforeClose: undefined }));
  await page.keyboard.press('Escape');
  await expectClosed(page, 'dialog');
});

test('one at a time: another one waits for the answer of the first', async ({ page }) => {
  await mountContent(page, { asks: true });
  await page.evaluate(() => {
    window.answers!.push(false);
    window.apis.deposit.open();
    window.apis.second.open();
  });
  await nextFrame(page);
  expect([await isOpen(page, 'deposit'), await isOpen(page, 'second')]).toEqual([true, false]);
  await page.evaluate(() => window.apis.second.open());
  await expect(page.getByRole('dialog', { name: 'Second' })).toBeVisible();
  await expect(frame(page, 'dialog')).toHaveCount(1);
  expect(await isOpen(page, 'deposit')).toBe(false);
});

test('the question of beforeClose can be another dialog, which opens over the first', async ({ page }) => {
  await mountContent(page);
  await page.evaluate(() => {
    const { deposit, second } = window.apis;
    let answer = (_may: boolean) => {};
    second.update({
      content(element) {
        for (const [name, may] of [
          ['Discard', true],
          ['Go on', false],
        ] as const) {
          const button = element.appendChild(Object.assign(document.createElement('button'), { textContent: name }));
          button.onclick = () => {
            second.close();
            answer(may);
          };
        }
      },
    });
    deposit.update({
      beforeClose() {
        window.told.push('asked');
        deposit.close();
        second.open();
        return new Promise((resolve) => (answer = resolve));
      },
    });
    deposit.open();
  });
  await page.locator('#deposit-one').fill('500');
  await told(page);
  for (const name of ['Go on', 'Discard']) {
    await page.keyboard.press('Escape');
    await expect(page.getByRole('dialog', { name: 'Second' })).toBeVisible();
    await expect(page.locator('#deposit-one')).toHaveValue('500');
    await page.getByRole('button', { name }).click();
    await expect(page.getByRole('dialog', { name: 'Second' })).toHaveCount(0);
  }
  await expectClosed(page, 'dialog');
  expect((await told(page)).filter((each) => each === 'asked')).toHaveLength(2);
  // Nothing is left of it: the next one closes the first as always.
  await page.evaluate(() => {
    window.apis.deposit.update({ beforeClose: undefined });
    window.apis.deposit.open();
    window.apis.second.open();
  });
  await expect(page.getByRole('dialog', { name: 'Second' })).toBeVisible();
  expect(await isOpen(page, 'deposit')).toBe(false);
  expect(await errors(page)).toEqual([]);
});

for (const way of ['the page hides the chart', 'the answer comes first']) {
  test(`the first dialog closes before its question, for ${way}: each opens again`, async ({ page }) => {
    await mountContent(page);
    await page.evaluate(() => {
      const { deposit, second } = window.apis;
      const beforeClose = () => {
        second.open();
        return new Promise<boolean>((resolve) => Object.assign(window, { answer: resolve }));
      };
      deposit.update({ beforeClose });
      deposit.open();
      deposit.close();
    });
    await expect(page.getByRole('dialog', { name: 'Second' })).toBeVisible();
    await page.evaluate((hides) => {
      if (hides) {
        window.chart.box.style.display = 'none';
      } else {
        (window as unknown as { answer(may: boolean): void }).answer(true);
      }
    }, way === 'the page hides the chart');
    await expect.poll(() => isOpen(page, 'deposit')).toBe(false);
    await page.evaluate(() => {
      window.apis.second.close();
      window.chart.box.style.display = '';
      window.apis.deposit.update({ beforeClose: undefined });
    });
    for (const [name, title] of [
      ['deposit', 'Deposit'],
      ['second', 'Second'],
    ] as const) {
      // Later, and with an end: a page that hangs in it never answers.
      await page.evaluate((name) => void setTimeout(() => window.apis[name].open()), name);
      const answer = page.evaluate(() => new Promise((resolve) => setTimeout(() => resolve('it goes on'))));
      const hangs = new Promise((resolve) => setTimeout(() => resolve('it hangs'), 5000));
      expect(await Promise.race([answer, hangs])).toBe('it goes on');
      await expect(page.getByRole('dialog', { name: title })).toBeVisible();
    }
    expect(await isOpen(page, 'deposit')).toBe(false);
    // An answer that comes now is about nothing that is open.
    await page.evaluate(async () => {
      window.apis.deposit.open();
      await new Promise((resolve) => setTimeout(resolve));
      (window as unknown as { answer(may: boolean): void }).answer(true);
      await new Promise((resolve) => setTimeout(resolve));
    });
    expect(await isOpen(page, 'deposit')).toBe(true);
    expect(await errors(page)).toEqual([]);
  });
}

test('the answer to a question of before does not open what waited for it', async ({ page }) => {
  await mountContent(page);
  await page.evaluate(() => {
    const { deposit, second } = window.apis;
    const beforeClose = () => new Promise<boolean>((resolve) => Object.assign(window, { answer: resolve }));
    deposit.update({ beforeClose });
    deposit.open();
    second.open();
    window.chart.box.style.display = 'none';
  });
  await expect.poll(() => isOpen(page, 'deposit')).toBe(false);
  await page.evaluate(async () => {
    window.chart.box.style.display = '';
    window.apis.deposit.update({ beforeClose: undefined });
    window.apis.deposit.open();
    (window as unknown as { answer(may: boolean): void }).answer(true);
    await new Promise((resolve) => setTimeout(resolve));
  });
  expect([await isOpen(page, 'deposit'), await isOpen(page, 'second')]).toEqual([true, false]);
  expect(await errors(page)).toEqual([]);
});

test('Escape in something of the content that closes by itself leaves the dialog open', async ({ page }) => {
  await mountContent(page);
  await page.evaluate(() => {
    window.apis.deposit.open();
    const { element } = window.current;
    const inner = element.appendChild(document.createElement('dialog'));
    inner.append(Object.assign(document.createElement('input'), { id: 'inner' }));
    inner.showModal();
    const taken = element.appendChild(Object.assign(document.createElement('input'), { id: 'taken' }));
    taken.addEventListener('keydown', (event) => event.preventDefault());
  });
  await expect(page.locator('#inner')).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(page.locator('#inner')).toBeHidden();
  expect(await isOpen(page, 'deposit')).toBe(true);
  await page.locator('#taken').press('Escape');
  await page.locator('#deposit-one').evaluate((field) => {
    field.dispatchEvent(
      new KeyboardEvent('keydown', { key: 'Escape', isComposing: true, bubbles: true, cancelable: true }),
    );
  });
  await nextFrame(page);
  expect(await isOpen(page, 'deposit')).toBe(true);
  await page.locator('#deposit-one').press('Escape');
  await expectClosed(page, 'dialog');
});

test('the page hides the chart while it is open: it closes, and the page takes input again', async ({ page }) => {
  await mountContent(page, { asks: true });
  await page.evaluate(() => {
    window.apis.deposit.open();
    window.chart.box.style.display = 'none';
  });
  await expect.poll(() => isOpen(page, 'deposit')).toBe(false);
  expect(await page.evaluate(() => document.querySelector('dialog:modal'))).toBeNull();
  expect(await told(page)).toEqual([
    'deposit made',
    'deposit open',
    'deposit cleaned',
    'deposit first cleanup',
    'deposit closed',
  ]);
  await page.evaluate(() => (window.chart.box.style.display = ''));
  await opener(page, 'Deposit').click();
  await expect(frame(page, 'dialog')).toBeVisible();
});

test('an answer after the chart is gone closes nothing, and nobody is asked for that', async ({ page }) => {
  await mountContent(page, { asks: true });
  await page.evaluate(async () => {
    window.answers!.push(new Promise((resolve) => Object.assign(window, { answer: resolve })));
    window.apis.deposit.open();
    window.apis.deposit.close();
    window.chart.chart.destroy();
    (window as unknown as { answer(may: boolean): void }).answer(true);
    await new Promise(requestAnimationFrame);
  });
  expect(await told(page)).toEqual([
    'deposit made',
    'deposit open',
    'asked',
    'deposit cleaned',
    'deposit first cleanup',
    'deposit closed',
  ]);
  await expect(page.locator('dialog')).toHaveCount(0);
  expect(await errors(page)).toEqual([]);
});

test('a form with method="dialog" in the content closes it like everything else', async ({ page }) => {
  await mountContent(page, { asks: true });
  await page.evaluate(() => {
    window.apis.deposit.update({
      content: (element) => void (element.innerHTML = '<form method="dialog"><button>Send</button></form>'),
    });
    window.answers!.push(false);
    window.apis.deposit.open();
  });
  await page.getByRole('button', { name: 'Send' }).click();
  await nextFrame(page);
  await expect(frame(page, 'dialog')).toBeVisible();
  await page.getByRole('button', { name: 'Send' }).click();
  await expectClosed(page, 'dialog');
});

test('at a chart that is hidden it does not open, and the page can still be used', async ({ page }) => {
  await mountContent(page);
  await page.evaluate(() => {
    window.chart.box.style.display = 'none';
    window.apis.deposit.open();
  });
  expect(await isOpen(page, 'deposit')).toBe(false);
  expect(await errors(page)).toEqual([expect.stringContaining('the chart is hidden')]);
  expect(await page.evaluate(() => document.querySelector('dialog:modal'))).toBeNull();
  expect(await told(page)).toEqual(['deposit made', 'deposit cleaned', 'deposit first cleanup']);
});

test('without a button and without other elements the chart keeps its size', async ({ page }) => {
  await mountContent(page, { dialog: { button: false } });
  await page.evaluate(() => {
    const { customDialog } = window.harness;
    window.chart.chart.update({
      modules: [
        customDialog({ name: 'only', title: 'Only', button: false, content: (element) => element.append('text') }),
      ],
    });
  });
  await nextFrame(page);
  const size = async () => {
    const { width, height } = (await root(page).boundingBox())!;
    return [width, height];
  };
  expect(await size()).toEqual([900, 500]);
  await page.evaluate(() => (window.chart.chart.modules as unknown as { only: { open(): void } }).only.open());
  await expect(frame(page, 'dialog')).toContainText('text');
  expect(await size()).toEqual([900, 500]);
});

test.describe('a phone', () => {
  test.use({ viewport: { width: 390, height: 700 } });

  test('a sheet at the lower edge, inside of the window', async ({ page }) => {
    await mountContent(page, { width: 390 });
    await page.evaluate(() => window.apis.deposit.open());
    const { x, y, width, height } = (await frame(page, 'dialog').boundingBox())!;
    expect([x, width, y + height]).toEqual([0, 390, 700]);
    // More than fits is scrolled in it.
    await page.evaluate(() => (window.current.element.style.height = '2000px'));
    const box = (await frame(page, 'dialog').boundingBox())!;
    expect([box.y, box.height]).toEqual([32, 668]);
  });
});
