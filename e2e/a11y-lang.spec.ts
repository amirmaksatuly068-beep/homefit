/**
 * Accessibility (axe-core, WCAG 2.1 A/AA) and the English interface, with the backend mocked.
 * Serious and critical axe violations fail the test; milder ones are printed for information.
 */
import { AxeBuilder } from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';
import { mockBackend } from './mock-backend';

test.skip(!!process.env.E2E_BASE_URL, 'mocked suite runs against the local e2e build only');

const btn = (page: Page, text: string) => page.getByText(text, { exact: true });

/** Runs axe on the current page; returns serious/critical violations as readable lines. */
async function axe(page: Page, where: string): Promise<string[]> {
  const res = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).analyze();
  const bad = res.violations.filter((v) => v.impact === 'serious' || v.impact === 'critical');
  const mild = res.violations.filter((v) => !bad.includes(v));
  if (mild.length) console.warn(`[axe ${where}] minor:`, mild.map((v) => `${v.id} (${v.nodes.length})`).join(', '));
  return bad.map(
    (v) =>
      `${where}: ${v.id} — ${v.help} — ${v.nodes
        .map((n) => `${n.target.join(' ')} [${n.any[0]?.message ?? n.failureSummary ?? ''}] «${(n.html ?? '').slice(0, 120)}»`)
        .slice(0, 3)
        .join(' | ')}`,
  );
}

/** Onboarding in English (the browser language is English, so the app starts in English). */
async function onboardEn(page: Page) {
  await page.goto('/');
  await expect(page.getByText('Welcome to HomeFit')).toBeVisible();
  await page.getByPlaceholder('Name').fill('E2E');
  await btn(page, 'Next').click(); // → level
  await btn(page, 'Intermediate').click();
  await btn(page, 'Next').click(); // → quick test
  await btn(page, 'Next').click(); // → goals
  await btn(page, 'Next').click(); // → equipment
  await btn(page, 'Pull-up bar').click();
  await btn(page, '16').first().click();
  await btn(page, 'Next').click(); // → health
  await btn(page, 'I understand').click();
  await btn(page, 'Next').click(); // → schedule
  await btn(page, 'Build my plan').click();
  await expect(page.getByText('Plan for the week')).toBeVisible();
}

test.describe('English interface', () => {
  test.use({ locale: 'en-US' });

  test('starts in English, sends the language to the AI, and switches to Russian in Profile', async ({ page }) => {
    const errors: string[] = [];
    page.on('pageerror', (e) => errors.push(e.message));
    page.on('dialog', (d) => void d.dismiss()); // "rebuild the plan?" → not now
    const backend = await mockBackend(page);

    await onboardEn(page);
    expect(await page.evaluate(() => document.documentElement.lang)).toBe('en');
    await expect(btn(page, 'Today').first()).toBeVisible(); // tab bar
    expect(backend.requests.filter((r) => r.action === 'plan').every((r) => r.lang === 'en')).toBe(true);

    // Exercise catalog in English
    await page.goto('/exercise/kb_swing');
    await expect(page.getByText('Two-hand kettlebell swing').first()).toBeVisible();
    await expect(page.getByText('Technique', { exact: true })).toBeVisible();

    // Switch to Russian: the whole interface changes without a reload, and the choice is remembered
    await page.goto('/profile');
    await btn(page, 'Русский').click();
    await expect(page.getByText('Мои данные', { exact: true })).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.lang)).toBe('ru');
    await page.reload();
    await expect(page.getByText('Мои данные', { exact: true })).toBeVisible();

    expect(backend.unexpected).toEqual([]);
    expect(errors).toEqual([]);
  });
});

for (const colorScheme of ['light', 'dark'] as const) {
  test.describe(`${colorScheme} theme`, () => {
    test.use({ colorScheme });

    test('accessibility: no serious axe violations on the main screens (ru and en)', async ({ page }) => {
      page.on('dialog', (d) => void d.accept());
      await mockBackend(page);
      const problems: string[] = [];

      await page.goto('/');
      await expect(page.getByText('Добро пожаловать в HomeFit')).toBeVisible();
      problems.push(...(await axe(page, 'onboarding')));

      // quick onboarding in Russian
      await page.getByPlaceholder('Имя').fill('A11y');
      for (let i = 0; i < 4; i++) await btn(page, 'Далее').click();
      await btn(page, 'Турник').click();
      await btn(page, 'Далее').click();
      await btn(page, 'Я понимаю').click();
      await btn(page, 'Далее').click();
      problems.push(...(await axe(page, 'onboarding-schedule')));
      await btn(page, 'Составить план').click();
      await expect(page.getByText('План на неделю')).toBeVisible();

      for (const [path, marker] of [
        ['/today', 'План на неделю'],
        ['/coach', 'ИИ-тренер'],
        ['/exercises', 'Мой инвентарь'],
        ['/exercise/kb_swing', 'Подстроить под меня'],
        ['/progress', 'Прогресс'],
        ['/profile', 'Скачать мои данные (JSON)'],
        ['/builder', 'Добавить упражнение'],
        ['/account', 'Сохранить прогресс на почту'],
        ['/about', 'Как ИИ держат в рамках'],
        ['/send-feedback', 'Как тебе HomeFit?'],
        [`/import?w=${Buffer.from(JSON.stringify({ v: 1, t: 'A11y', e: [['bw_squat', 3, 10, 0, 60]] })).toString('base64url')}`, 'A11y'],
      ] as const) {
        await page.goto(path);
        await expect(page.getByText(marker).first()).toBeVisible();
        problems.push(...(await axe(page, path)));
      }

      // icon-only buttons have names for screen readers
      await page.goto('/builder');
      await btn(page, 'Добавить упражнение').click();
      await page.getByText('Отжимания от пола').first().click();
      await expect(page.getByRole('button', { name: /Убрать «Отжимания от пола»/ })).toBeVisible();
      await expect(page.getByRole('button', { name: /Подходы: Увеличить/ })).toBeVisible();
      problems.push(...(await axe(page, '/builder (with exercise)')));

      // English
      await page.goto('/profile');
      await btn(page, 'English').click();
      await expect(page.getByText('My data', { exact: true })).toBeVisible();
      problems.push(...(await axe(page, '/profile (en)')));
      await page.goto('/today');
      await expect(page.getByText('Plan for the week')).toBeVisible();
      problems.push(...(await axe(page, '/today (en)')));

      expect(problems).toEqual([]);
    });
  });
}
