import { router } from 'expo-router';
import React, { useEffect, useState } from 'react';
import { notify } from '../src/lib/dialog';
import { Button, Card, Input, Label, P, Screen } from '../src/components/ui';
import { generatePlan } from '../src/lib/ai';
import { supabase } from '../src/lib/supabase';
import { pullAll, pushLog, pushProfile } from '../src/lib/sync';
import { useAppStore } from '../src/store/useAppStore';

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
    if (error) return notify('Ошибка', error.message);
    if (store.profile) await pushProfile(store.profile);
    await Promise.all(store.logs.map(pushLog));
    notify('Готово', 'Проверь почту и подтверди адрес. После этого сможешь войти с любого телефона.');
    refresh();
  };

  const signIn = async () => {
    setLoading(true);
    const { error } = await sb.auth.signInWithPassword({ email, password });
    if (error) {
      setLoading(false);
      return notify('Ошибка входа', error.message);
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
        <Label>Текущий аккаунт</Label>
        <P>{current ? (current.anonymous ? 'Гость (данные привязаны к этому телефону)' : current.email) : 'Не выполнен вход'}</P>
        {current && !current.anonymous ? <Button title="Выйти" variant="ghost" style={{ marginTop: 12 }} onPress={signOut} /> : null}
      </Card>

      {!current || current.anonymous ? (
        <>
          <P muted style={{ marginTop: 20, marginBottom: 12 }}>
            Сохрани прогресс на email, чтобы не потерять его при смене телефона, или войди в существующий аккаунт.
          </P>
          <Label>Email</Label>
          <Input value={email} onChangeText={setEmail} autoCapitalize="none" keyboardType="email-address" placeholder="you@example.com" />
          <Label style={{ marginTop: 12 }}>Пароль (от 6 символов)</Label>
          <Input value={password} onChangeText={setPassword} secureTextEntry placeholder="••••••" />
          <Button
            title="Сохранить прогресс на email"
            icon="save-outline"
            style={{ marginTop: 20 }}
            disabled={!valid}
            loading={loading}
            onPress={saveToEmail}
          />
          <Button
            title="Войти в аккаунт"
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
