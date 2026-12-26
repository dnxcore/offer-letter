import { expect, type Page } from '@playwright/test';
import { toInput } from '../web/src/model/time.ts';

/** Makes the account for one role and returns its address. */
export async function makeAccount(page: Page, role: 'employer' | 'candidate'): Promise<string> {
  await page.goto(`/#/${role}`);
  await page.getByRole('button', { name: 'Make a test account' }).click();
  const address = page.getByTestId(`${role}-address`);
  await expect(address).toHaveText(/^G[A-Z2-7]{55}$/);
  return address.innerText();
}

/** Both roles in one browser, the employer holding test dollars. */
export async function bothSides(page: Page): Promise<void> {
  await makeAccount(page, 'candidate');
  await makeAccount(page, 'employer');
  await page.getByRole('button', { name: 'Get 5,000 test dollars' }).click();
  await expect(page.getByText('$5,000.00')).toBeVisible();
}

/**
 * Posts an offer through the employer's form on the demo clock, starting one to two minutes from
 * now, and lands on its page.
 */
export async function postQuickOffer(page: Page): Promise<{ start: number }> {
  await page.getByRole('button', { name: 'Use the candidate account in this browser' }).click();
  await page.getByLabel('Demo: a “week” is 1 minute').check();
  const start = Math.floor((Date.now() / 1000 + 120) / 60) * 60;
  await page.getByLabel('Start date').fill(toInput(start));
  await page.getByRole('button', { name: 'Post the offer and lock the fee' }).click();
  await expect(page).toHaveURL(/#\/offer\/C[A-Z2-7]{55}\/\d+$/);
  await expect(page.getByTestId('headline')).toContainText('waiting for you to accept');
  return { start };
}

export async function checkLetterAndAccept(page: Page): Promise<void> {
  await page.getByRole('button', { name: 'Paste the copy this browser wrote' }).click();
  await expect(page.getByTestId('letter-result')).toContainText('It matches');
  await page.getByRole('button', { name: 'Accept', exact: true }).click();
  await expect(page.getByTestId('headline')).toHaveText('$2,000.00 locked if withdrawn');
}

/** Presses a button that asks once more. */
export async function confirm(page: Page, button: string, sure: string | RegExp): Promise<void> {
  await page.getByRole('button', { name: button }).click();
  await page.getByRole('button', { name: sure }).click();
}
