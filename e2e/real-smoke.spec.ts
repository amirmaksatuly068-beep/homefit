/**
 * Smoke test against the live site with the real backend and AI.
 * Runs only when E2E_BASE_URL is set (nightly workflow). Uses ~2 AI requests per run.
 */
import { expect, test } from '@playwright/test';

test.skip(!process.env.E2E_BASE_URL, 'set E2E_BASE_URL to run against a deployed site');

test('live site: a new user gets an AI plan and an AI technique variant', async ({ page }) => {
  const failed: string[] = [];
  page.on('response', (r) => {
    if (r.status() >= 400 && !r.url().includes('youtube')) failed.push(`${r.status()} ${r.url()}`);
  });
  page.on('console', (m) => {
    if (/Content Security Policy|Refused to/i.test(m.text())) failed.push(`CSP: ${m.text()}`);
  });
  const btn = (t: string) => page.getByText(t, { exact: true });

  await page.goto('/');
  await page.getByPlaceholder('Имя').fill('Smoke');
  await btn('Далее').click();
  await btn('Далее').click();
  await btn('Далее').click();
  await btn('Далее').click();
  await btn('16').first().click();
  await btn('Далее').click();
  await btn('Я понимаю').click();
  await btn('Далее').click();
  await btn('Составить план').click();
  await expect(page.getByText('План на неделю')).toBeVisible();
  // The AI may be busy; the rule-based fallback is acceptable but must be reported
  const aiBadge = await btn('ИИ').count();
  test.info().annotations.push({ type: 'plan source', description: aiBadge ? 'AI' : 'rules (AI fallback)' });

  await page.goto('/exercise/kb_swing');
  await btn('Подстроить под меня').first().click();
  await page.getByText('Тяжёлый вес').click();
  await page.getByText('Подобрать мой вариант').click();
  await expect(page.getByText('Твой вариант').first()).toBeVisible();

  expect(failed).toEqual([]);
});
