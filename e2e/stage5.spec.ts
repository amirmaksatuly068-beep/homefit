/**
 * Stage 5: landing page, in-app feedback and anonymous statistics (backend mocked, see mock-backend.ts).
 * With SCREENSHOTS=1 it also refreshes the landing page screenshots in assets/screens/.
 */
import { expect, test, type Page } from '@playwright/test';
import { mockBackend, newDb } from './mock-backend';

test.skip(!!process.env.E2E_BASE_URL, 'mocked suite runs against the local e2e build only');

const btn = (page: Page, text: string) => page.getByText(text, { exact: true });

async function onboard(page: Page) {
  await page.goto('/');
  await page.getByPlaceholder('Имя').fill('Аня');
  await btn(page, 'Далее').click();
  await btn(page, 'Новичок').click();
  await btn(page, 'Далее').click();
  await btn(page, 'Далее').click();
  await btn(page, 'Далее').click();
  await btn(page, '16').first().click();
  await btn(page, 'Далее').click();
  await btn(page, 'Я понимаю').click();
  await btn(page, 'Далее').click();
  await btn(page, 'Составить план').click();
  await expect(page.getByText('План на неделю')).toBeVisible();
}

test('landing page opens for a new visitor and leads to the app', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => {
    if (/Content Security Policy|Refused to/i.test(m.text())) errors.push(`CSP: ${m.text()}`);
  });
  await mockBackend(page);
  await page.goto('/about');
  await expect(page.getByText('Домашний тренер с ИИ, который думает о безопасности')).toBeVisible();
  await expect(page).toHaveURL(/\/about$/); // not redirected to the questionnaire
  await expect(btn(page, 'GitHub')).toBeVisible();
  await expect(page.getByText('Как ИИ держат в рамках')).toBeVisible();
  // screenshots are real images, not broken links
  const loaded = await page.locator('img').evaluateAll((imgs) => imgs.filter((i) => (i as HTMLImageElement).naturalWidth > 100).length);
  expect(loaded).toBeGreaterThanOrEqual(3);
  await btn(page, 'Начать бесплатно').click();
  await expect(page.getByText('Добро пожаловать в HomeFit')).toBeVisible();
  expect(errors).toEqual([]);
});

test('feedback is sent with stars, text and quote permission, and nothing personal', async ({ page }) => {
  const db = newDb();
  await mockBackend(page, db);
  await onboard(page);
  await page.goto('/profile');
  await btn(page, 'Оставить отзыв').click();
  await expect(page.getByText('Как тебе HomeFit?')).toBeVisible();
  const send = page.getByRole('button', { name: 'Отправить' });
  await expect(send).toBeDisabled(); // no stars yet
  await page.getByRole('radio', { name: '4 из 5' }).click();
  await page.getByLabel('Что понравилось, что мешает, чего не хватает?').fill('Удобно, но хочу больше гантелей');
  await btn(page, 'Нет').filter({ visible: true }).click(); // → «Да»: may be quoted (Profile below in the stack also has «Нет»)
  await send.click();
  await expect(page.getByText('Спасибо!')).toBeVisible();

  expect(db.app_feedback).toHaveLength(1);
  const row = db.app_feedback[0];
  expect(row).toMatchObject({ rating: 4, message: 'Удобно, но хочу больше гантелей', can_quote: true, lang: 'ru', platform: 'web' });
  expect(JSON.stringify(row)).not.toContain('Аня');
});

test('anonymous statistics: only device number + event name, and it can be switched off', async ({ page }) => {
  const db = newDb();
  await mockBackend(page, db);
  await onboard(page);
  await expect.poll(() => db.events.map((e) => e.name)).toEqual(expect.arrayContaining(['app_open', 'onboarding_done']));
  for (const e of db.events) {
    expect(Object.keys(e).sort()).toEqual(['anon_id', 'name', 'platform']);
    expect(String(e.anon_id)).toMatch(/^[0-9a-f-]{36}$/);
  }
  expect(new Set(db.events.map((e) => e.anon_id)).size).toBe(1);

  // switch off in Profile → starting a workout sends nothing
  await page.goto('/profile');
  await expect(page.getByText('Анонимная статистика').first()).toBeVisible();
  await btn(page, 'Вкл').click();
  await expect(btn(page, 'Выкл')).toBeVisible();
  const before = db.events.length;
  await page.goto('/today');
  await page.getByText('Начать тренировку').first().click();
  await page.waitForTimeout(3000); // events are sent in batches every 2 s
  expect(db.events.length).toBe(before);
});

test('landing screenshots', async ({ page }) => {
  test.skip(!process.env.SCREENSHOTS, 'run with SCREENSHOTS=1 to refresh assets/screens/');
  await page.setViewportSize({ width: 390, height: 844 });
  await page.emulateMedia({ colorScheme: 'dark' }); // the brand look: dark with lime accents
  await mockBackend(page);
  // Realistic AI texts for the pictures (the default mock answers are marked «E2E:»); added later, so matched first
  await page.route('https://mock-backend.homefit.test/functions/v1/ai-coach', async (route) => {
    const body = (route.request().postDataJSON() ?? {}) as { action?: string; draft?: { date: string; exercises: unknown[] }[] };
    const json = (b: unknown) =>
      route.fulfill({
        status: 200,
        headers: { 'access-control-allow-origin': '*', 'content-type': 'application/json' },
        body: JSON.stringify(b),
      });
    if (body.action === 'plan')
      return json({
        coachNote: 'Первая неделя — осваиваем технику: умеренный вес, полный контроль движения и отдых 60–90 секунд.',
        workouts: (body.draft ?? []).map((d) => ({
          date: d.date,
          title: 'Всё тело: база',
          warmup: ['Вращения суставами', 'Лёгкие приседания'],
          explanation: 'Базовые движения на всё тело, чтобы освоить технику.',
          exercises: d.exercises,
        })),
      });
    if (body.action === 'chat')
      return json({
        reply:
          'Махи гирей — это движение тазом, а не руками. Отведи таз назад, спина прямая, затем резко выпрями ноги и бёдра — гиря поднимется по инерции до уровня груди. Начни с 3 подходов по 10 повторений с гирей 16 кг.',
        videos: [],
        changes: [],
      });
    return route.fallback();
  });
  await onboard(page);
  const shot = (name: string) => page.screenshot({ path: `assets/screens/${name}.jpg`, type: 'jpeg', quality: 82 });
  await page.waitForTimeout(500);
  await shot('today');
  await page.goto('/coach');
  await page.getByPlaceholder('Или напиши свой вопрос…').fill('Как правильно делать махи гирей?');
  await page.getByRole('button', { name: 'Отправить' }).click();
  await expect(page.getByText(/движение тазом/).first()).toBeVisible();
  await page.waitForTimeout(500);
  await shot('coach');
  // Five weeks of workouts so the progress screen has charts, records and badges
  await page.evaluate(() => {
    const key = 'homefit-store-v1';
    const saved = JSON.parse(localStorage.getItem(key) ?? '{}');
    const day = (n: number) => new Date(Date.now() - n * 86400000).toISOString().slice(0, 10);
    const ex = (id: string, reps: number, kg: number | undefined, sets: number) => ({
      exerciseId: id,
      target: { exerciseId: id, sets, reps, weightKg: kg, restSec: 90 },
      sets: Array.from({ length: sets }, () => ({ reps, weightKg: kg, done: true })),
    });
    const logs = [33, 31, 28, 26, 24, 21, 19, 17, 14, 12, 10, 7, 5, 3].map((n, i) => {
      const kg = i < 7 ? 16 : 20;
      const exercises = [ex('kb_swing', 15, kg, 4), ex('kb_goblet_squat', 10, kg, 3), ex('kb_row', 10, kg, 3), ex('kb_press', 8, 12, 3)];
      const reps = exercises.reduce((s, e) => s + e.sets.length * (e.sets[0].reps ?? 0), 0);
      const vol = exercises.reduce((s, e) => s + e.sets.length * (e.sets[0].reps ?? 0) * (e.sets[0].weightKg ?? 0), 0);
      return {
        id: `demo-${i}`,
        planId: `demo-plan-${i}`,
        date: day(n),
        title: 'Всё тело: база',
        startedAt: `${day(n)}T18:00:00.000Z`,
        finishedAt: `${day(n)}T18:40:00.000Z`,
        durationMin: 36 + (i % 4) * 3,
        exercises,
        rpe: [7, 8, 7, 6, 8, 7, 9, 7, 8, 7, 6, 8, 7, 8][i],
        difficulty: 'ok',
        failedExerciseIds: [],
        comment: '',
        volumeKg: vol,
        totalReps: reps,
      };
    });
    saved.state.logs = logs;
    localStorage.setItem(key, JSON.stringify(saved));
  });
  await page.goto('/progress');
  await page.waitForTimeout(1000);
  await shot('progress');
});
