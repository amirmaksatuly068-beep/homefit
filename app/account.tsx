import { router } from 'expo-router';
import React, { useEffect, useState } from 'react';
import { Pressable, Text } from 'react-native';
import { Button, Card, Input, Label, P, Screen } from '../src/components/ui';
import { useT } from '../src/i18n';
import { completeSignIn } from '../src/lib/account';
import { notify } from '../src/lib/dialog';
import { authRedirectUrl, ensureSession, supabase } from '../src/lib/supabase';
import { syncNow } from '../src/lib/sync';
import { colors } from '../src/theme';

type Current = { id: string; email?: string; anonymous: boolean } | null;
/** link — guest saves progress to an email (same user, data stays); signin — sign in to an existing account. */
type Mode = 'link' | 'signin';

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/**
 * Аккаунт. По умолчанию пользователь — анонимный гость (данные привязаны к устройству).
 * Вход по почте без пароля: приходит письмо со ссылкой и кодом. Ссылка работает на сайте,
 * код — везде (в том числе в установленном приложении). После входа данные объединяются с аккаунтом.
 */
export default function Account() {
  const { t } = useT();
  const [current, setCurrent] = useState<Current>(null);
  const [email, setEmail] = useState('');
  const [code, setCode] = useState('');
  const [sentTo, setSentTo] = useState<{ email: string; mode: Mode } | null>(null);
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [busy, setBusy] = useState<'send' | 'verify' | 'sync' | 'password' | null>(null);

  useEffect(() => {
    if (!supabase) return;
    const read = (u: { id: string; email?: string | null; is_anonymous?: boolean } | null | undefined) =>
      setCurrent(u ? { id: u.id, email: u.email ?? undefined, anonymous: !!u.is_anonymous } : null);
    supabase.auth.getSession().then(({ data }) => read(data.session?.user));
    // Вход по ссылке из письма (сайт подхватывает токен из адреса) или по коду — обновляем экран
    const { data } = supabase.auth.onAuthStateChange((_e, session) => read(session?.user));
    return () => data.subscription.unsubscribe();
  }, []);

  if (!supabase) return null;
  const sb = supabase;
  const valid = EMAIL.test(email.trim());

  const errorText = (message: string) => {
    if (/rate limit|too many/i.test(message)) return t('account.rateLimit');
    if (/already|registered|exists/i.test(message)) return t('account.exists');
    return message;
  };

  const send = async (mode: Mode) => {
    const addr = email.trim().toLowerCase();
    setBusy('send');
    const emailRedirectTo = authRedirectUrl();
    let error: { message: string } | null;
    if (mode === 'link') {
      // Гость → постоянный аккаунт: тот же пользователь, все данные остаются
      await ensureSession();
      ({ error } = await sb.auth.updateUser({ email: addr }, { emailRedirectTo }));
    } else {
      ({ error } = await sb.auth.signInWithOtp({ email: addr, options: { emailRedirectTo, shouldCreateUser: true } }));
    }
    setBusy(null);
    if (error) return notify(t('account.error'), errorText(error.message));
    setSentTo({ email: addr, mode });
    setCode('');
  };

  const verify = async () => {
    if (!sentTo) return;
    setBusy('verify');
    const { data, error } = await sb.auth.verifyOtp({
      email: sentTo.email,
      token: code.trim(),
      type: sentTo.mode === 'link' ? 'email_change' : 'email',
    });
    if (error || !data.user) {
      setBusy(null);
      return notify(t('account.error'), error ? (/expired|invalid/i.test(error.message) ? t('account.badCode') : error.message) : '');
    }
    const ok = await completeSignIn(data.user.id);
    setBusy(null);
    setSentTo(null);
    notify(t('account.savedTitle'), ok ? t('account.syncedText') : t('account.syncLater'));
    if (sentTo.mode === 'signin') router.replace('/today');
  };

  const signInWithPassword = async () => {
    setBusy('password');
    const { data, error } = await sb.auth.signInWithPassword({ email: email.trim(), password });
    if (error || !data.user) {
      setBusy(null);
      return notify(t('account.signInError'), error?.message ?? '');
    }
    await completeSignIn(data.user.id);
    setBusy(null);
    router.replace('/today');
  };

  const syncAgain = async () => {
    setBusy('sync');
    const r = await syncNow();
    setBusy(null);
    notify(t('account.syncTitle'), r ? t('account.syncedText') : t('account.syncLater'));
  };

  const signOut = async () => {
    await sb.auth.signOut();
    setSentTo(null);
  };

  const signedIn = current && !current.anonymous;

  return (
    <Screen edges={['bottom']}>
      <Card>
        <Label>{t('account.current')}</Label>
        <P>{current ? (current.anonymous ? t('account.guest') : current.email) : t('account.notSigned')}</P>
        {signedIn ? (
          <>
            <P muted style={{ marginTop: 8, fontSize: 13 }}>
              {t('account.syncInfo')}
            </P>
            <Button
              title={t('account.syncNow')}
              variant="secondary"
              icon="sync-outline"
              style={{ marginTop: 12 }}
              loading={busy === 'sync'}
              onPress={syncAgain}
            />
            <Button title={t('account.signOut')} variant="ghost" style={{ marginTop: 10 }} onPress={signOut} />
          </>
        ) : null}
      </Card>

      {!signedIn && !sentTo ? (
        <>
          <P muted style={{ marginTop: 20, marginBottom: 12 }}>
            {t('account.hint')}
          </P>
          <Label>{t('account.email')}</Label>
          <Input
            value={email}
            onChangeText={setEmail}
            autoCapitalize="none"
            autoComplete="email"
            keyboardType="email-address"
            placeholder="you@example.com"
            accessibilityLabel={t('account.email')}
          />
          <Button
            title={t('account.saveToEmail')}
            icon="mail-outline"
            style={{ marginTop: 20 }}
            disabled={!valid}
            loading={busy === 'send'}
            onPress={() => send('link')}
          />
          <Button
            title={t('account.signIn')}
            variant="secondary"
            icon="log-in-outline"
            style={{ marginTop: 10 }}
            disabled={!valid || busy !== null}
            onPress={() => send('signin')}
          />
          <P muted style={{ marginTop: 10, fontSize: 12 }}>
            {t('account.modesHint')}
          </P>

          <Pressable
            accessibilityRole="button"
            onPress={() => setShowPassword(!showPassword)}
            style={{ marginTop: 18, paddingVertical: 6 }}
          >
            <Text style={{ color: colors.muted, textDecorationLine: 'underline' }}>{t('account.withPassword')}</Text>
          </Pressable>
          {showPassword ? (
            <>
              <Label style={{ marginTop: 8 }}>{t('account.password')}</Label>
              <Input
                value={password}
                onChangeText={setPassword}
                secureTextEntry
                autoComplete="current-password"
                placeholder="••••••"
                accessibilityLabel={t('account.password')}
              />
              <Button
                title={t('account.signInPassword')}
                variant="ghost"
                style={{ marginTop: 10 }}
                disabled={!valid || password.length < 6}
                loading={busy === 'password'}
                onPress={signInWithPassword}
              />
            </>
          ) : null}
        </>
      ) : null}

      {!signedIn && sentTo ? (
        <Card style={{ marginTop: 20 }}>
          <P>{t('account.sent', { email: sentTo.email })}</P>
          <Label style={{ marginTop: 16 }}>{t('account.code')}</Label>
          <Input
            value={code}
            onChangeText={(v) => setCode(v.replace(/\D/g, '').slice(0, 10))}
            keyboardType="number-pad"
            autoComplete="one-time-code"
            placeholder="123456"
            accessibilityLabel={t('account.code')}
          />
          <Button
            title={t('account.confirm')}
            icon="checkmark"
            style={{ marginTop: 14 }}
            disabled={code.trim().length < 6}
            loading={busy === 'verify'}
            onPress={verify}
          />
          <Button title={t('account.changeEmail')} variant="ghost" style={{ marginTop: 10 }} onPress={() => setSentTo(null)} />
          <P muted style={{ marginTop: 10, fontSize: 12 }}>
            {t('account.noEmail')}
          </P>
        </Card>
      ) : null}
    </Screen>
  );
}
