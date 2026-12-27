/**
 * README screenshots and GIF frames, taken on the LIVE site in a clean browser with the real AI (≈ 4 AI requests
 * per language): a brand-new user fills the questionnaire, gets a plan, adapts today's workout, asks the coach and
 * gets a personal technique variant. Only the progress screen uses sample history (a new user has none).
 *
 * Run: PORTFOLIO=1 E2E_BASE_URL=https://homefit-ai-coach.netlify.app npx playwright test e2e/portfolio.spec.ts
 * Then: node tools/make-gif.mjs  (frames → docs/screens/<lang>/demo.gif)
 */
import fs from 'node:fs';
import { expect, test, type Page } from '@playwright/test';
import { en } from '../src/i18n/en';
import { ru } from '../src/i18n/ru';

test.skip(!process.env.PORTFOLIO || !process.env.E2E_BASE_URL, 'set PORTFOLIO=1 and E2E_BASE_URL to refresh the README pictures');
test.setTimeout(300_000);

for (const lang of ['en', 'ru'] as const) {
  test.describe(lang, () => {
    test.use({ locale: lang === 'en' ? 'en-US' : 'ru-RU', viewport: { width: 390, height: 844 }, deviceScaleFactor: 2 });

    test(`pictures (${lang})`, async ({ page }) => {
      const T = lang === 'en' ? en : ru;
      const shotDir = `docs/screens/${lang}`;
      const frameDir = `test-results/portfolio-frames/${lang}`;
      fs.mkdirSync(shotDir, { recursive: true });
      fs.rmSync(frameDir, { recursive: true, force: true });
      fs.mkdirSync(frameDir, { recursive: true });
      let frameNo = 0;
      const frame = async () => {
        await page.waitForTimeout(400);
        await page.screenshot({ path: `${frameDir}/${String(++frameNo).padStart(2, '0')}.png`, scale: 'css' });
      };
      const shot = async (name: string) => {
        await page.waitForTimeout(600);
        await page.screenshot({ path: `${shotDir}/${name}.jpg`, type: 'jpeg', quality: 80 });
        await frame();
      };
      const btn = (key: keyof typeof ru) => page.getByText(T[key], { exact: true });

      // ── questionnaire ──
      await page.goto('/');
      await page.getByPlaceholder(T['onb.namePlaceholder']).fill(lang === 'en' ? 'Alex' : 'Амир');
      await frame();
      await btn('common.next').click();
      await btn('common.next').click();
      await btn('common.next').click();
      await btn('common.next').click();
      await page.getByText('16', { exact: true }).first().click();
      await shot('onboarding');
      await btn('common.next').click();
      await btn('onb.agree').click();
      await btn('common.next').click();
      await btn('onb.build').click();

      // ── weekly plan (AI, or the rule-based fallback if Gemini is busy) ──
      await expect(btn('today.weekPlan')).toBeVisible({ timeout: 90_000 });
      await shot('today');

      // ── check-in → the AI adapts today's workout → workout screen ──
      await btn('today.start').first().click();
      await frame();
      await btn('checkin.pick').click();
      await expect(
        page
          .getByText(T['workout.finish'])
          .or(page.getByText(/\(\d+\/\d+\)/))
          .first(),
      ).toBeVisible({ timeout: 90_000 });
      await shot('workout');

      // ── «Adapt to me»: a personal technique variant ──
      await page.goto('/exercise/kb_swing');
      await btn('ex.adapt').first().click();
      await btn('tech.reason.heavy').click();
      await frame();
      await btn('tech.pick').click();
      await expect(page.getByText(T['ex.myVariant']).first()).toBeVisible({ timeout: 90_000 });
      await shot('technique');

      // ── coach chat ──
      await page.goto('/coach');
      const input = page.getByPlaceholder(T['coach.inputPlaceholder']);
      await input.fill(lang === 'en' ? 'How do I do kettlebell swings correctly?' : 'Как правильно делать махи гирей?');
      await page.getByRole('button', { name: T['coach.send'] }).click();
      // the coach's answer is a new message after ours
      await expect(input).toHaveValue('');
      await page.waitForTimeout(15_000);
      await shot('coach');

      // ── progress: sample history (a new user has none yet) ──
      await seedHistory(page, lang);
      await page.goto('/progress');
      await page.waitForTimeout(1000);
      await shot('progress');
    });
  });
}

/** Five weeks of finished workouts, so the progress screen has charts, records and badges. */
async function seedHistory(page: Page, lang: 'en' | 'ru') {
  await page.evaluate(
    (title) => {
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
          title,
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
      saved.state.logs = [...logs, ...(saved.state.logs ?? [])];
      localStorage.setItem(key, JSON.stringify(saved));
    },
    lang === 'en' ? 'Full body: basics' : 'Всё тело: база',
  );
}
