import { router } from 'expo-router';
import React, { useEffect, useState } from 'react';
import { notify } from '../src/lib/dialog';
import { Button, Card, Input, Label, P, Screen } from '../src/components/ui';
import { generatePlan } from '../src/lib/ai';
import { supabase } from '../src/lib/supabase';
import { pullAll, pushLog, pushProfile } from '../src/lib/sync';
import { useAppStore } from '../src/store/useAppStore';
import { useT } from '../src/i18n';

/**
 * Аккаунт: по умолчанию пользователь — анонимный гость (данные привязаны к телефону).
 * Можно сохранить прогресс на email и войти с другого телефона.
 */
export default function Account() {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [current, setCurrent] = useState<{ email?: string; anonymous: boolean } | null>(null);
  const [loading, setLoading] = useState(false);
  const store = useAppStore();
  const { t } = useT();

  const refresh = async () => {
    const { data } = (await supabase?.auth.getUser()) ?? { data: { user: null } };
    const u = data.user;
    setCurrent(u ? { email: u.email ?? undefined, anonymous: !!u.is_anonymous } : null);
  };
  useEffect(() => {
    let alive = true;
    supabase?.auth.getUser().then(({ data }) => {
      const u = data.user;
      if (alive) setCurrent(u ? { email: u.email ?? undefined, anonymous: !!u.is_anonymous } : null);
    });
    return () => {
      alive = false;
    };
  }, []);

  if (!supabase) return null;
  const sb = supabase;

  const valid = /\S+@\S+\.\S+/.test(email) && password.length >= 6;

  const saveToEmail = async () => {
    setLoading(true);
    // Гость → постоянный аккаунт (данные сохраняются под тем же пользователем)
    const { error } = current?.anonymous ? await sb.auth.updateUser({ email, password }) : await sb.auth.signUp({ email, password });
    setLoading(false);
    if (error) return notify(t('account.error'), error.message);
    if (store.profile) await pushProfile(store.profile);
    await Promise.all(store.logs.map(pushLog));
    notify(t('account.savedTitle'), t('account.savedText'));
    refresh();
  };

  const signIn = async () => {
    setLoading(true);
    const { error } = await sb.auth.signInWithPassword({ email, password });
    if (error) {
      setLoading(false);
      return notify(t('account.signInError'), error.message);
    }
    const data = await pullAll();
    if (data?.profile) {
      const res = await generatePlan(data.profile, data.logs);
      store.importData({ profile: data.profile, logs: data.logs, plan: res.plan });
    }
    setLoading(false);
    router.replace('/today');
  };

  const signOut = async () => {
    await sb.auth.signOut();
    refresh();
  };

  return (
    <Screen edges={['bottom']}>
      <Card>
        <Label>{t('account.current')}</Label>
        <P>{current ? (current.anonymous ? t('account.guest') : current.email) : t('account.notSigned')}</P>
        {current && !current.anonymous ? (
          <Button title={t('account.signOut')} variant="ghost" style={{ marginTop: 12 }} onPress={signOut} />
        ) : null}
      </Card>

      {!current || current.anonymous ? (
        <>
          <P muted style={{ marginTop: 20, marginBottom: 12 }}>
            {t('account.hint')}
          </P>
          <Label>{t('account.email')}</Label>
          <Input
            value={email}
            onChangeText={setEmail}
            autoCapitalize="none"
            keyboardType="email-address"
            placeholder="you@example.com"
            accessibilityLabel={t('account.email')}
          />
          <Label style={{ marginTop: 12 }}>{t('account.password')}</Label>
          <Input
            value={password}
            onChangeText={setPassword}
            secureTextEntry
            placeholder="••••••"
            accessibilityLabel={t('account.password')}
          />
          <Button
            title={t('account.saveToEmail')}
            icon="save-outline"
            style={{ marginTop: 20 }}
            disabled={!valid}
            loading={loading}
            onPress={saveToEmail}
          />
          <Button
            title={t('account.signIn')}
            variant="secondary"
            icon="log-in-outline"
            style={{ marginTop: 10 }}
            disabled={!valid || loading}
            onPress={signIn}
          />
        </>
      ) : null}
    </Screen>
  );
}
