import { router, Stack, useSegments } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import React, { useEffect } from 'react';
import { useAppStore } from '../src/store/useAppStore';
import { Platform, View } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { colors, getScheme } from '../src/theme';
import { initMonitoring, setMonitoringUser } from '../src/lib/monitoring';
import { supabase } from '../src/lib/supabase';
import { useT } from '../src/i18n';
import { setupPwa } from '../src/lib/pwa';
import { startReminderLoop, syncReminders } from '../src/lib/reminders';
import { startAutoSync } from '../src/lib/sync';
import { completeSignIn } from '../src/lib/account';
import { trackDailyOpen } from '../src/lib/analytics';
import { todayStr } from '../src/lib/utils';

// Ошибки сайта уходят в Sentry (если задан EXPO_PUBLIC_SENTRY_DSN), без личных данных — см. src/lib/monitoring.ts.
// Анонимный id берём из уже сохранённой сессии (без запроса к серверу и без создания нового аккаунта).
void initMonitoring().then(() =>
  supabase?.auth
    .getSession()
    .then(({ data }) => data.session && setMonitoringUser(data.session.user.id))
    .catch(() => {}),
);
// Сайт можно установить на телефон как приложение (офлайн-оболочка, иконка)
setupPwa();
// Профиль и свои тренировки сразу уходят в облако после изменения
startAutoSync();
// Вошли по почте (код, ссылка из письма или уже были входом при запуске) — объединяем данные с аккаунтом
supabase?.auth.onAuthStateChange((event, session) => {
  const u = session?.user;
  if (!u || u.is_anonymous) return;
  if (event === 'SIGNED_IN' || event === 'INITIAL_SESSION' || event === 'USER_UPDATED') {
    // вызов из колбэка откладываем: так рекомендует supabase-js (иначе запросы внутри могут зависнуть)
    setTimeout(() => {
      const run = () => void completeSignIn(u.id).catch(() => {});
      if (useAppStore.getState().hydrated) run();
      else {
        const off = useAppStore.subscribe((s) => {
          if (s.hydrated) {
            off();
            run();
          }
        });
      }
    }, 0);
  }
});

/** Страницы, которые можно открыть до анкеты: ссылка на чужую тренировку, вход в аккаунт, лендинг и отзыв. */
const OPEN_WITHOUT_PROFILE = ['onboarding', 'import', 'account', 'about', 'send-feedback', 'reviews'];

export default function RootLayout() {
  const { t } = useT();
  const hydrated = useAppStore((s) => s.hydrated);
  const hasProfile = useAppStore((s) => !!s.profile);
  const reminders = useAppStore((s) => s.reminders);
  const plan = useAppStore((s) => s.plan);
  const segments = useSegments();
  const first = segments[0] as string | undefined;

  // Новый человек открыл ссылку на внутреннюю страницу (например, /builder) — сначала анкета
  useEffect(() => {
    if (hydrated && !hasProfile && first && !OPEN_WITHOUT_PROFILE.includes(first)) router.replace('/onboarding');
  }, [hydrated, hasProfile, first]);

  // Напоминания: в браузере — проверка раз в минуту, в приложении — расписание на две недели вперёд
  useEffect(() => (hydrated ? startReminderLoop() : undefined), [hydrated]);
  // Анонимная статистика: «открыл приложение сегодня» — не чаще раза в день (выключается в Профиле)
  useEffect(() => {
    if (hydrated) void trackDailyOpen(todayStr());
  }, [hydrated]);
  useEffect(() => {
    if (hydrated) void syncReminders(reminders, plan);
  }, [hydrated, reminders, plan]);

  return (
    <SafeAreaProvider>
      <StatusBar style={getScheme() === 'light' ? 'dark' : 'light'} />
      {/* В браузере на ноутбуке — колонка шириной с телефон по центру */}
      <View style={{ flex: 1, backgroundColor: colors.outer }}>
        <View
          style={
            Platform.OS === 'web'
              ? {
                  flex: 1,
                  width: '100%',
                  maxWidth: 520,
                  alignSelf: 'center',
                  borderLeftWidth: 1,
                  borderRightWidth: 1,
                  borderColor: colors.border,
                }
              : { flex: 1 }
          }
        >
          <Stack
            screenOptions={{
              headerStyle: { backgroundColor: colors.bg },
              headerTintColor: colors.text,
              headerTitleStyle: { fontWeight: '700' },
              headerShadowVisible: false,
              headerBackTitle: t('common.back'),
              contentStyle: { backgroundColor: colors.bg },
            }}
          >
            <Stack.Screen name="index" options={{ headerShown: false }} />
            <Stack.Screen name="(tabs)" options={{ headerShown: false }} />
            <Stack.Screen name="onboarding" options={{ headerShown: false }} />
            <Stack.Screen name="checkin" options={{ title: t('screen.checkin') }} />
            <Stack.Screen name="workout" options={{ title: t('screen.workout'), gestureEnabled: false }} />
            <Stack.Screen name="feedback" options={{ title: t('screen.feedback'), gestureEnabled: false, headerBackVisible: false }} />
            <Stack.Screen name="exercise/[id]" options={{ title: t('screen.exercise') }} />
            <Stack.Screen name="account" options={{ title: t('screen.account') }} />
            <Stack.Screen name="builder" options={{ title: t('screen.builder') }} />
            <Stack.Screen name="import" options={{ title: t('screen.import') }} />
            <Stack.Screen name="about" options={{ title: t('screen.about'), headerShown: false }} />
            <Stack.Screen name="send-feedback" options={{ title: t('screen.sendFeedback') }} />
            <Stack.Screen name="reviews" options={{ title: t('screen.reviews') }} />
          </Stack>
        </View>
      </View>
    </SafeAreaProvider>
  );
}
