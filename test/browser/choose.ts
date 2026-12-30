import type { Locator, Page } from '@playwright/test';

/** A field of ours that opens a list, by its label. */
export const choiceIn = (form: Locator | Page, name: string) =>
  form.locator(`button[aria-haspopup=menu][aria-label^="${name}: "]`);

/** Types the code of a color into the colors that a field of ours opens. */
export async function pickColor(field: Locator, color: string): Promise<void> {
  await field.click();
  const code = field.page().getByRole('textbox', { name: 'Color code' });
  await code.fill(color);
  await code.press('Enter');
}

/** Picks what has exactly this label. */
export async function choose(field: Locator, option: string): Promise<void> {
  await field.click();
  await field.page().getByRole('menuitemradio', { name: option, exact: true }).click();
}
