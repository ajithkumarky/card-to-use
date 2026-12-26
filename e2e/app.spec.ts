import path from 'node:path';
import { test, expect } from './fixtures';

const fixture = (name: string) => path.join(import.meta.dirname, 'fixtures', name);

test.describe('Home: store lookup', () => {
  test('loads with the right title, heading and nav', async ({ page }) => {
    await page.goto('/');
    await expect(page).toHaveTitle(/TapRight/);
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Use the right card, every time');
    const nav = page.getByRole('navigation', { name: 'Pages' });
    for (const name of ['Home', 'My cards', 'Statement', 'Guides']) await expect(nav.getByRole('link', { name })).toBeVisible();
  });

  test('typing a store names the best card and links to its guide', async ({ page }) => {
    await page.goto('/');
    await page.getByPlaceholder(/^Like Costco, Starbucks, Delta/).fill('Costco');
    await expect(page.getByText('Best card', { exact: true })).toBeVisible();
    await expect(page.locator('.answer h2')).not.toBeEmpty();
    await expect(page.locator('.matched')).toContainText('Costco');
    await expect(page.getByRole('link', { name: /best cards for/i })).toHaveAttribute('href', /^\/best\//);
  });

  test('an example button fills the lookup', async ({ page }) => {
    await page.goto('/');
    await page.getByRole('group', { name: 'Examples' }).getByRole('button').first().click();
    await expect(page.locator('.answer h2')).toBeVisible();
  });

  test('"Value points as" toggle switches mode and the text changes', async ({ page }) => {
    await page.goto('/');
    await page.getByPlaceholder(/^Like Costco, Starbucks, Delta/).fill('Delta');
    await page.getByRole('button', { name: /^Settings/ }).click();
    const dialog = page.getByRole('dialog', { name: 'Settings' });
    const group = dialog.getByRole('group', { name: 'Value points as' });
    const points = group.getByRole('button', { name: 'Points', exact: true });
    const cash = group.getByRole('button', { name: 'Cash', exact: true });
    await expect(cash).toHaveAttribute('aria-pressed', 'true');
    await expect(points).toHaveAttribute('aria-pressed', 'false');
    await expect(dialog).toContainText('Cash (the default)');
    const before = await page.locator('.answer-rate').innerText();
    await points.click();
    await expect(points).toHaveAttribute('aria-pressed', 'true');
    await expect(cash).toHaveAttribute('aria-pressed', 'false');
    await expect(page.locator('.answer-rate')).not.toHaveText(before);
    await cash.click();
    await expect(cash).toHaveAttribute('aria-pressed', 'true');
    await expect(page.locator('.answer-rate')).toHaveText(before);
  });
});

test.describe('My cards', () => {
  test('pick a card, it is remembered, then Forget me clears it', async ({ page }) => {
    await page.goto('/#cards');
    await expect(page.getByRole('heading', { name: 'Which cards do you hold?' })).toBeVisible();
    await expect(page.locator('.picker-done .btn')).toBeDisabled();

    await page.getByPlaceholder(/Search cards, e.g. Sapphire/).fill('Sapphire');
    await page.locator('.checks label, .checks input[type=checkbox]').first().click();
    await expect(page.locator('.picker-done .btn')).toBeEnabled();
    await page.locator('.picker-done .btn').click();
    await expect(page.getByRole('heading', { name: /^My cards \(1\)$/ })).toBeVisible();

    // Remembered in this browser only.
    await page.reload();
    await expect(page.getByRole('heading', { name: /^My cards \(1\)$/ })).toBeVisible();
    const stored = await page.evaluate(() => Object.keys(localStorage));
    expect(stored.length).toBeGreaterThan(0);
    // Home now answers in place for the saved card.
    await page.goto('/');
    await page.getByPlaceholder(/^Like Costco, Starbucks, Delta/).fill('Costco');
    await expect(page.getByText('Use', { exact: true })).toBeVisible();

    // Forget me (header or footer) clears what was saved.
    await page.goto('/#plan');
    await page.getByRole('banner').getByRole('button', { name: 'Forget me' }).click();
    await page.reload();
    await page.goto('/#home');
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
    await page.getByPlaceholder(/^Like Costco, Starbucks, Delta/).fill('Costco');
    await expect(page.getByText('Best card', { exact: true })).toBeVisible();
  });
});

test.describe('Statement upload', () => {
  for (const file of ['statement.csv', 'statement.xlsx']) {
    test(`reads ${file} and shows the plan (nothing is uploaded)`, async ({ page }) => {
      const uploads: string[] = [];
      page.on('request', (r) => { if (r.method() === 'POST' && !/\/api\/(event|feedback)|\/cdn-cgi\/rum/.test(r.url())) uploads.push(r.url()); });

      await page.goto('/');
      await page.locator('input[type=file]').setInputFiles(fixture(file));
      await expect(page).toHaveURL(/#plan$/);
      // The file is loaded, so it asks which cards are held before showing numbers.
      await expect(page.getByText(/Your file is loaded/)).toBeVisible();
      await page.getByPlaceholder(/Search cards, e.g. Sapphire/).fill('Freedom');
      await page.locator('.checks label').first().click();
      await page.locator('.picker-done .btn').click();

      await expect(page.getByRole('tab', { name: 'Which card where' })).toHaveAttribute('aria-selected', 'true');
      await expect(page.getByText(/\d+ purchases over about/)).toBeVisible();
      await expect(page.locator('#results-panel')).toContainText(/Groceries|Dining|Online shopping/i);
      for (const tab of ['Wallet solver', 'Card values', 'Keep or cancel', 'Merchants']) {
        await page.getByRole('tab', { name: tab }).click();
        await expect(page.getByRole('tab', { name: tab })).toHaveAttribute('aria-selected', 'true');
      }
      await page.getByRole('button', { name: 'File columns' }).click();
      await expect(page.locator('#results-panel')).toContainText(/column|merchant|amount/i);
      expect(uploads).toEqual([]);
    });
  }

  test('sample data works without a file', async ({ page }) => {
    await page.goto('/#plan');
    await page.getByRole('button', { name: 'Try sample data' }).first().click();
    await expect(page.getByRole('tab', { name: 'Which card where' })).toBeVisible();
    await expect(page.locator('.dash-meta')).toContainText(/^Sample · \d+ purchases over/);
    await expect(page.locator('.dash h1')).toContainText(/\/yr potential|Your plan/);
    await expect(page.getByRole('button', { name: 'Reload sample' })).toBeVisible();
  });
});

test.describe('Feedback form (mocked)', () => {
  test('sends the message to a mocked endpoint and confirms', async ({ page, captured }) => {
    await page.goto('/');
    const fb = page.locator('details.fb');
    await fb.locator('summary').click();
    await fb.getByLabel('What’s it about?').selectOption('idea');
    await fb.getByLabel(/Your message/).fill('Automated end-to-end test, please ignore.');
    // A real person takes a moment before sending; the page records how long the form was open.
    await page.waitForTimeout(1500);
    await fb.getByRole('button', { name: 'Send', exact: true }).click();
    await expect(fb.getByRole('status')).toContainText('Thanks, that was sent');
    expect(captured.feedback).toHaveLength(1);
    expect(captured.feedback[0]).toMatchObject({ kind: 'idea', message: 'Automated end-to-end test, please ignore.', website: '' });
  });

  test('shows the server\'s error and keeps the form', async ({ page, context }) => {
    await context.route('**/api/feedback', (route) => route.fulfill({ status: 429, contentType: 'application/json', body: JSON.stringify({ error: 'Slow down' }) }));
    await page.goto('/');
    const fb = page.locator('details.fb');
    await fb.locator('summary').click();
    await fb.getByLabel(/Your message/).fill('Another test message');
    await fb.getByRole('button', { name: 'Send', exact: true }).click();
    await expect(fb.getByRole('alert')).toHaveText('Slow down');
  });
});

test('@phone home works at phone width without sideways scrolling', async ({ page }) => {
  await page.goto('/');
  await page.getByPlaceholder(/^Like Costco, Starbucks, Delta/).fill('Starbucks');
  await expect(page.locator('.answer h2')).toBeVisible();
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  expect(overflow).toBeLessThanOrEqual(1);
});
