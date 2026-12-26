import { expect, test } from '@playwright/test';
import { readFile } from 'node:fs/promises';
import {
  bothSides,
  checkLetterAndAccept,
  confirm,
  makeAccount,
  postQuickOffer,
} from './helpers.ts';

test('a withdrawn offer pays the candidate, and a stranger can check it', async ({
  page,
  browser,
}) => {
  await page.goto('/');
  await page.getByRole('button', { name: 'Offer starting Monday' }).click();

  await expect(page.getByTestId('headline')).toContainText('waiting for you to accept');
  await expect(page.getByTestId('candidate-balance')).toHaveText('$0.00');
  const checks = page.getByTestId('money-checks');
  await expect(checks).toContainText('runs the Offer Letter code');
  await expect(checks).toContainText('A week on this contract lasts 7 days');
  await expect(checks.locator('li.warn')).toHaveCount(0);

  // Accepting waits for the letter check, and a changed letter fails it.
  const accept = page.getByRole('button', { name: 'Accept', exact: true });
  await expect(accept).toBeDisabled();
  const download = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Download it' }).click();
  const file = await (await download).path();
  const letter = await readFile(file, 'utf8');
  await page.getByLabel('Paste your offer letter').fill(letter.replace('$72,000', '$92,000'));
  await expect(page.getByTestId('letter-result')).toContainText('It does not match');
  await expect(accept).toBeDisabled();
  await page.locator('input[type=file]').setInputFiles(file);
  await expect(page.getByTestId('letter-result')).toContainText('It matches');
  await accept.click();
  await expect(page.getByTestId('headline')).toHaveText('$2,000.00 locked if withdrawn');

  // Someone with no key can see the money and can do nothing with it.
  const stranger = await (await browser.newContext()).newPage();
  await stranger.goto(page.url());
  await expect(stranger.getByTestId('headline')).toHaveText('$2,000.00 locked if withdrawn');
  await expect(stranger.getByTestId('money-checks').locator('li.warn')).toHaveCount(0);
  await expect(stranger.getByText('Neither account is in this browser')).toBeVisible();
  await expect(stranger.getByRole('button', { name: 'Withdraw offer' })).toHaveCount(0);

  await confirm(page, 'Withdraw offer', 'Yes, withdraw and pay $2,000.00');
  await expect(page.getByTestId('headline')).toHaveText('Withdrawn: the candidate was paid');
  await expect(page.getByTestId('candidate-balance')).toHaveText('$2,000.00');
  await expect(page.getByTestId('activity')).toContainText('Employer withdrew; candidate paid');
  await expect(stranger.getByTestId('candidate-balance')).toHaveText('$2,000.00');
  await stranger.context().close();
});

test('both confirming the start returns the fee', async ({ page }) => {
  await bothSides(page);
  await postQuickOffer(page);
  await expect(page.getByRole('note')).toContainText('Demo clock');
  await checkLetterAndAccept(page);

  const employer = page.getByTestId('employer-actions');
  const candidate = page.getByTestId('candidate-actions');
  await expect(employer.getByRole('button', { name: 'Confirm start' })).toBeVisible({
    timeout: 150_000,
  });
  await employer.getByRole('button', { name: 'Confirm start' }).click();
  await employer.getByRole('button', { name: 'Yes, the job started' }).click();
  // The candidate does not wait for the employer's transaction to land.
  await candidate.getByRole('button', { name: 'Confirm start' }).click();
  await candidate.getByRole('button', { name: 'Yes, the job started' }).click();

  await expect(page.getByTestId('headline')).toHaveText('The job started');
  await expect(page.getByTestId('candidate-balance')).toHaveText('$0.00');
  await page.goto('/#/employer');
  await expect(page.getByText('$5,000.00')).toBeVisible();
});

test('a silent employer loses the fee after a week on the demo clock', async ({ page }) => {
  await bothSides(page);
  await postQuickOffer(page);
  await checkLetterAndAccept(page);

  const claim = page.getByRole('button', { name: 'Claim $2,000.00' });
  await expect(claim).toHaveCount(0);
  await claim.click({ timeout: 240_000 });

  await expect(page.getByTestId('headline')).toHaveText('Claimed: the candidate was paid');
  await expect(page.getByTestId('candidate-balance')).toHaveText('$2,000.00');
});

test('a reported no-show holds the money until both agree a split', async ({ page }) => {
  await bothSides(page);
  await postQuickOffer(page);
  await checkLetterAndAccept(page);

  const employer = page.getByTestId('employer-actions');
  const candidate = page.getByTestId('candidate-actions');
  await employer.getByRole('button', { name: 'Report a no-show' }).click({ timeout: 150_000 });
  await employer.getByRole('button', { name: 'Yes, report it' }).click();
  await expect(page.getByTestId('headline')).toHaveText('$2,000.00 held: the two sides disagree');
  await expect(page.getByRole('button', { name: 'Claim $2,000.00' })).toHaveCount(0);

  await candidate.getByLabel('Candidate’s share').fill('1500');
  await candidate.getByRole('button', { name: 'Propose' }).click();
  await confirm(page, 'Agree: $1,500.00 to the candidate', 'Yes, split it');

  await expect(page.getByTestId('headline')).toHaveText('Settled by agreement');
  await expect(page.getByTestId('candidate-balance')).toHaveText('$1,500.00');
});

test('an unaccepted offer can be cancelled, and the candidate sees it', async ({ page }) => {
  await bothSides(page);
  await postQuickOffer(page);

  await confirm(page, 'Cancel offer', 'Yes, cancel and take back $2,000.00');
  await expect(page.getByTestId('headline')).toHaveText('Cancelled before acceptance');

  await page.goto('/#/candidate');
  await expect(page.getByRole('link', { name: /Cancelled before acceptance/ })).toBeVisible();
});

test('without Freighter the app says so and test accounts still work', async ({ page }) => {
  await page.goto('/#/candidate');
  await page.getByRole('button', { name: 'Connect Freighter' }).click();
  await expect(page.getByRole('alert')).toContainText('Freighter was not found');
  await makeAccount(page, 'candidate');
});
