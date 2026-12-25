/**
 * Stage 4 features in a real browser, backend mocked: installable app (offline), light/dark theme,
 * sharing a workout by link, reminders, and email sign-in with sync between two devices.
 */
import { expect, test, type Browser, type Page } from '@playwright/test';
import { EMAIL, mockBackend, newDb, OTP, type MockDb } from './mock-backend';

test.skip(!!process.env.E2E_BASE_URL, 'mocked suite runs against the local e2e build only');

const btn = (page: Page, text: string) => page.getByText(text, { exact: true });

/** The shortest Russian onboarding: name, defaults, no equipment. */
async function onboard(page: Page, name = 'E2E') {
  await page.goto('/');
  await expect(page.getByText('Добро пожаловать в HomeFit')).toBeVisible();
  await page.getByPlaceholder('Имя').fill(name);
  for (let i = 0; i < 5; i++) await btn(page, 'Далее').click();
  await btn(page, 'Я понимаю').click();
  await btn(page, 'Далее').click();
  await btn(page, 'Составить план').click();
  await expect(page.getByText('План на неделю')).toBeVisible();
}

/** A link code exactly as the app builds it: base64url of compact JSON. */
const linkCode = (o: unknown) => Buffer.from(JSON.stringify(o)).toString('base64url');

test.describe('installable app', () => {
  test.use({ serviceWorkers: 'allow' });

  test('has a manifest with icons and opens offline after the first visit', async ({ page, context }) => {
    await mockBackend(page);
    await page.goto('/');
    await expect(page.getByText('Добро пожаловать в HomeFit')).toBeVisible();

    const manifest = await page.evaluate(async () => {
      const href = document.querySelector('link[rel="manifest"]')?.getAttribute('href');
      const m = await (await fetch(href!)).json();
      const icons = await Promise.all(m.icons.map(async (i: { src: string }) => (await fetch(i.src)).status));
      return { name: m.short_name, display: m.display, icons };
    });
    expect(manifest).toEqual({ name: 'HomeFit', display: 'standalone', icons: [200, 200, 200, 200] });

    // the service worker takes control and caches the app
    await page.evaluate(() => navigator.serviceWorker.ready.then(() => true));
    await page.reload();
    await expect.poll(() => page.evaluate(() => !!navigator.serviceWorker.controller)).toBe(true);
    await expect.poll(() => page.evaluate(async () => (await (await caches.open('homefit-v1')).keys()).length)).toBeGreaterThan(5);

    await context.setOffline(true);
    await page.reload();
    await expect(page.getByText('Добро пожаловать в HomeFit')).toBeVisible();
    await context.setOffline(false);
  });
});

test('theme: light and dark switch at once and are remembered', async ({ page }) => {
  await mockBackend(page);
  await onboard(page);
  await page.goto('/profile');
  const heading = page.getByText('Мои данные', { exact: true });
  const color = () => heading.evaluate((el) => getComputedStyle(el).color);

  await btn(page, 'Светлая').click();
  await expect.poll(color).toBe('rgb(17, 21, 28)');
  expect(await page.evaluate(() => document.documentElement.style.colorScheme)).toBe('light');
  await page.reload();
  await expect.poll(color).toBe('rgb(17, 21, 28)');

  await btn(page, 'Тёмная').click();
  await expect.poll(color).toBe('rgb(242, 244, 248)');
  expect(await page.evaluate(() => document.documentElement.style.colorScheme)).toBe('dark');
});

test('share link: a new person sees the workout, answers the questions, saves only what suits them, shares it on', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('dialog', (d) => void d.accept());
  // capture the phone share sheet
  await page.addInitScript(() => {
    (window as unknown as { __shared: unknown[] }).__shared = [];
    Object.defineProperty(navigator, 'share', {
      value: async (d: unknown) => void (window as unknown as { __shared: unknown[] }).__shared.push(d),
      configurable: true,
    });
  });
  await mockBackend(page);

  // broken link
  await page.goto('/import?w=broken!!');
  await expect(page.getByText('Ссылка не работает')).toBeVisible();

  // squats are fine, pull-ups need a bar this person does not have
  const code = linkCode({
    v: 1,
    t: 'Тренировка друга',
    e: [
      ['bw_squat', 3, 15, 0, 60],
      ['bar_pullup', 4, 8, 0, 90],
    ],
  });
  await page.goto(`/import?w=${code}`);
  await expect(page.getByText('Тренировка друга')).toBeVisible();
  await btn(page, 'Пройти анкету').click();
  await page.getByPlaceholder('Имя').fill('Друг');
  for (let i = 0; i < 5; i++) await btn(page, 'Далее').click();
  await btn(page, 'Я понимаю').click();
  await btn(page, 'Далее').click();
  await btn(page, 'Составить план').click();

  // after the questions the shared workout opens again, with a warning for pull-ups
  await expect(page.getByText('С тобой поделились тренировкой', { exact: false })).toBeVisible();
  await expect(page.getByText('У тебя в анкете нет', { exact: false }).first()).toBeVisible();
  await btn(page, 'Сохранить подходящие (1)').click();
  // (the earlier Today screen stays hidden in the navigation stack: look at the visible one)
  await expect(page.getByText('Тренировка друга').filter({ visible: true })).toBeVisible();
  await expect(page.getByText('1 упр.', { exact: false }).filter({ visible: true })).toBeVisible();

  // share it further: the link carries the same workout
  await page.getByRole('button', { name: 'Поделиться' }).filter({ visible: true }).click();
  const shared = await page.evaluate(() => (window as unknown as { __shared: { url: string }[] }).__shared);
  expect(shared).toHaveLength(1);
  const sent = JSON.parse(Buffer.from(new URL(shared[0].url).searchParams.get('w')!, 'base64url').toString());
  expect(sent).toMatchObject({ v: 1, t: 'Тренировка друга', e: [['bw_squat', 3, 15, 0, 60]] });
  expect(errors).toEqual([]);
});

test('reminders: asks for permission and reminds about today’s workout once', async ({ page }) => {
  // fake notifications (records what would be shown)
  await page.addInitScript(() => {
    const shown: { title: string; body?: string }[] = [];
    (window as unknown as { __notes: typeof shown }).__notes = shown;
    class FakeNotification {
      static permission = 'default';
      static requestPermission = async () => (FakeNotification.permission = 'granted');
      onclick: unknown = null;
      constructor(title: string, opts?: { body?: string }) {
        shown.push({ title, body: opts?.body });
      }
      close() {}
    }
    Object.defineProperty(window, 'Notification', { value: FakeNotification, configurable: true });
  });
  // a fixed evening: today's workout is still ahead and every reminder time has passed
  const evening = new Date();
  evening.setHours(21, 0, 0, 0);
  await page.clock.install({ time: evening });
  await mockBackend(page);
  await onboard(page);

  await page.goto('/profile');
  await btn(page, 'Выключено').click();
  await expect(btn(page, 'Включено')).toBeVisible();
  await btn(page, '07:00').click();

  await page.clock.runFor(61_000);
  await expect.poll(() => page.evaluate(() => (window as unknown as { __notes: unknown[] }).__notes.length)).toBe(1);
  const [note] = await page.evaluate(() => (window as unknown as { __notes: { title: string; body: string }[] }).__notes);
  expect(note.title).toBe('Пора на тренировку 💪');
  expect(note.body).toMatch(/^Сегодня: «.+», около \d+ мин\.$/);

  // once a day, even after a reload
  await page.reload();
  await page.clock.runFor(61_000);
  await page.waitForTimeout(300);
  expect(await page.evaluate(() => (window as unknown as { __notes: unknown[] }).__notes.length)).toBe(0); // fresh page, nothing new
});

/** Opens a new "device": its own browser storage, the same cloud. */
async function device(browser: Browser, db: MockDb) {
  const context = await browser.newContext({ locale: 'ru-RU', viewport: { width: 412, height: 839 }, isMobile: true, hasTouch: true });
  const page = await context.newPage();
  page.on('dialog', (d) => void d.accept());
  await mockBackend(page, db);
  return { context, page };
}

test('email sign-in: save progress on one device, sign in on another, everything is there', async ({ browser }) => {
  const db = newDb();

  // Device A: a guest builds a workout, then saves progress to an email with the code from the email
  const a = await device(browser, db);
  await onboard(a.page, 'Первое устройство');
  await a.page.goto('/builder');
  await a.page.getByLabel('Название').fill('Моя утренняя');
  await btn(a.page, 'Добавить упражнение').click();
  await a.page.getByText('Отжимания от пола').first().click();
  await btn(a.page, 'Сохранить').click();
  await expect(a.page.getByText('Моя утренняя')).toBeVisible();

  await a.page.goto('/account');
  await a.page.getByLabel('Email').fill(EMAIL);
  await btn(a.page, 'Сохранить прогресс на почту').click();
  await expect(a.page.getByText(`Письмо отправлено на ${EMAIL}`, { exact: false })).toBeVisible();
  await a.page.getByLabel('Код из письма').fill('000000');
  await btn(a.page, 'Подтвердить').click(); // wrong code: an error dialog (auto-accepted), still on the code screen
  await expect(a.page.getByLabel('Код из письма')).toBeVisible();
  await a.page.getByLabel('Код из письма').fill(OTP);
  await btn(a.page, 'Подтвердить').click();
  await expect(a.page.getByText(EMAIL)).toBeVisible();
  await expect.poll(() => db.profiles.length).toBe(1);
  await expect.poll(() => JSON.stringify(db.profiles[0].templates ?? null)).toContain('Моя утренняя');

  // Device B: no questionnaire, straight to "I already have an account"
  const b = await device(browser, db);
  await b.page.goto('/');
  await btn(b.page, 'У меня уже есть аккаунт — войти').click();
  await b.page.getByLabel('Email').fill(EMAIL);
  await btn(b.page, 'Войти в аккаунт').click();
  await b.page.getByLabel('Код из письма').fill(OTP);
  await btn(b.page, 'Подтвердить').click();
  await expect(b.page.getByText('План на неделю')).toBeVisible();
  await expect(b.page.getByText('Моя утренняя')).toBeVisible();
  await b.page.goto('/profile');
  await expect(b.page.getByText('Первое устройство')).toBeVisible();

  await a.context.close();
  await b.context.close();
});
