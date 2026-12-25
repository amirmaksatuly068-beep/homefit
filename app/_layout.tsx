import { router, Stack, useSegments } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import React, { useEffect } from 'react';
import { useAppStore } from '../src/store/useAppStore';
import { Platform, View } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { colors } from '../src/theme';
import { initMonitoring, setMonitoringUser } from '../src/lib/monitoring';
import { supabase } from '../src/lib/supabase';

// Ошибки сайта уходят в Sentry (если задан EXPO_PUBLIC_SENTRY_DSN), без личных данных — см. src/lib/monitoring.ts.
// Анонимный id берём из уже сохранённой сессии (без запроса к серверу и без создания нового аккаунта).
void initMonitoring().then(() =>
  supabase?.auth
    .getSession()
    .then(({ data }) => data.session && setMonitoringUser(data.session.user.id))
    .catch(() => {}),
);

export default function RootLayout() {
  const hydrated = useAppStore((s) => s.hydrated);
  const hasProfile = useAppStore((s) => !!s.profile);
  const segments = useSegments();
  const first = segments[0] as string | undefined;

  // Новый человек открыл ссылку на внутреннюю страницу (например, /builder) — сначала анкета
  useEffect(() => {
    if (hydrated && !hasProfile && first && first !== 'onboarding') router.replace('/onboarding');
  }, [hydrated, hasProfile, first]);

  return (
    <SafeAreaProvider>
      <StatusBar style="light" />
      {/* В браузере на ноутбуке — колонка шириной с телефон по центру */}
      <View style={{ flex: 1, backgroundColor: '#05060A' }}>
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
              headerBackTitle: 'Назад',
              contentStyle: { backgroundColor: colors.bg },
            }}
          >
            <Stack.Screen name="index" options={{ headerShown: false }} />
            <Stack.Screen name="(tabs)" options={{ headerShown: false }} />
            <Stack.Screen name="onboarding" options={{ headerShown: false }} />
            <Stack.Screen name="checkin" options={{ title: 'Самочувствие' }} />
            <Stack.Screen name="workout" options={{ title: 'Тренировка', gestureEnabled: false }} />
            <Stack.Screen name="feedback" options={{ title: 'Как прошло?', gestureEnabled: false, headerBackVisible: false }} />
            <Stack.Screen name="exercise/[id]" options={{ title: 'Упражнение' }} />
            <Stack.Screen name="account" options={{ title: 'Аккаунт' }} />
            <Stack.Screen name="builder" options={{ title: 'Моя тренировка' }} />
          </Stack>
        </View>
      </View>
    </SafeAreaProvider>
  );
}
