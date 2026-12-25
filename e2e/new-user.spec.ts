/**
 * A brand-new user in a clean browser, with the backend and AI mocked (see mock-backend.ts):
 * onboarding → AI plan → custom workout with an unsuitable exercise (warning + consent)
 * → "Adapt for me" → coach chat with a plan proposal.
 */
import { expect, test, type Page } from '@playwright/test';
import { AI_TEXT, mockBackend } from './mock-backend';

test.skip(!!process.env.E2E_BASE_URL, 'mocked suite runs against the local e2e build only');

const btn = (page: Page, text: string) => page.getByText(text, { exact: true });

async function onboard(page: Page) {
  await page.goto('/');
  await expect(page.getByText('Добро пожаловать в HomeFit')).toBeVisible();
  await page.getByPlaceholder('Имя').fill('E2E');
  await btn(page, 'Далее').click(); // → level
  await btn(page, 'Средний').click();
  await btn(page, 'Далее').click(); // → mini test
  await btn(page, 'Далее').click(); // → goals (muscle is preselected)
  await btn(page, 'Далее').click(); // → equipment
  await btn(page, 'Турник').click();
  await btn(page, '16').first().click();
  await btn(page, 'Далее').click(); // → health
  await btn(page, 'Я понимаю').click();
  await btn(page, 'Далее').click(); // → schedule
  await btn(page, 'Составить план').click();
  await expect(page.getByText('План на неделю')).toBeVisible();
}

test('new user: onboarding, AI plan, custom workout, technique, chat', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  const dialogs: string[] = [];
  page.on('dialog', (d) => {
    dialogs.push(d.message());
    void d.accept();
  });
  const backend = await mockBackend(page);

  // 1. Onboarding → the weekly plan comes from the (mocked) AI and passes the safety layer
  await onboard(page);
  await expect(page.getByText(AI_TEXT.coachNote)).toBeVisible();
  await expect(btn(page, 'ИИ')).toBeVisible();
  await expect(page.getByText('hacked_exercise')).toHaveCount(0);
  await expect(page.getByText(/99 кг/)).toHaveCount(0);

  // 2. Custom workout: an exercise without the equipment needs a warning and consent
  await page.getByText('Собрать свою тренировку').click();
  await page.getByPlaceholder('Например: Турник и пресс').fill('E2E тренировка');
  await btn(page, 'Добавить упражнение').click();
  await page.getByPlaceholder('Поиск: подтягивания, гиря…').fill('брусь');
  await page.getByText('Удержание упора на брусьях').first().click();
  expect(dialogs.at(-1)).toContain('нет брусьев');
  await expect(page.getByText('У тебя в анкете нет брусьев.')).toBeVisible();
  await btn(page, 'Сохранить').click();
  await expect(page.getByText('E2E тренировка')).toBeVisible();

  // 3. "Adapt for me" on the exercise screen
  await page.goto('/exercise/kb_swing');
  await btn(page, 'Подстроить под меня').first().click();
  await page.getByText('Тяжёлый вес').click();
  await page.getByText('Подобрать мой вариант').click();
  await expect(page.getByText(AI_TEXT.variantName).first()).toBeVisible();

  // 4. Coach chat: the proposal is applied only after "Применить"
  await page.goto('/coach');
  await page.getByText('Тяжело — облегчи план').click();
  await expect(page.getByText(AI_TEXT.chatReply)).toBeVisible();
  await btn(page, 'Применить').click();
  await expect(page.getByText('Применено к плану')).toBeVisible();

  expect(backend.aiActions).toEqual(expect.arrayContaining(['plan', 'technique', 'chat']));
  expect(backend.unexpected).toEqual([]);
  expect(errors).toEqual([]);
});

test('a deep link opened by a new user leads to onboarding, not a blank screen', async ({ page }) => {
  await mockBackend(page);
  await page.goto('/builder');
  await expect(page.getByText('Добро пожаловать в HomeFit')).toBeVisible();
});
