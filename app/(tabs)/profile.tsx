import { Ionicons } from '@expo/vector-icons';
import Constants from 'expo-constants';
import { router } from 'expo-router';
import React, { useState, useSyncExternalStore } from 'react';
import { Platform, Text, View } from 'react-native';
import { REMINDER_TIMES } from '../../src/domain/reminders';
import { installState, promptInstall, subscribeInstall } from '../../src/lib/pwa';
import { Permission, reminderPermission, requestReminderPermission } from '../../src/lib/reminders';
import { confirmAction, notify } from '../../src/lib/dialog';
import { buildExport, deleteCloudAccount, exportFileName, fetchCloudData, saveJson } from '../../src/lib/privacy';
import { Badge, Button, Card, Chip, H1, Label, P, Row, Screen, Section } from '../../src/components/ui';
import { medicalDisclaimer } from '../../src/domain/safety';
import { GOAL_LABEL, HEALTH_LABEL, Lang, LANGS, LEVEL_LABEL, plural, t as tNow, useT } from '../../src/i18n';
import { generatePlan } from '../../src/lib/ai';
import { cloudEnabled } from '../../src/lib/supabase';
import { browserOptOut, resetAnalyticsId } from '../../src/lib/analytics';
import { useAppStore } from '../../src/store/useAppStore';
import { colors, THEME_MODES } from '../../src/theme';

export default function ProfileScreen() {
  const profile = useAppStore((s) => s.profile);
  const resetAll = useAppStore((s) => s.resetAll);
  const setLanguage = useAppStore((s) => s.setLanguage);
  const setPlan = useAppStore((s) => s.setPlan);
  const { t, lang } = useT();
  const [busy, setBusy] = useState<'export' | 'delete' | 'plan' | null>(null);
  const theme = useAppStore((s) => s.theme);
  const setTheme = useAppStore((s) => s.setTheme);
  const reminders = useAppStore((s) => s.reminders);
  const setReminders = useAppStore((s) => s.setReminders);
  const [permission, setPermission] = useState<Permission>(() => reminderPermission());
  const install = useSyncExternalStore(subscribeInstall, installState, installState);
  const analytics = useAppStore((s) => s.analytics);
  const setAnalytics = useAppStore((s) => s.setAnalytics);
  if (!profile) return null;

  /** Напоминания включаются только с разрешения браузера/телефона на уведомления. */
  const toggleReminders = async () => {
    if (reminders.enabled) return setReminders({ ...reminders, enabled: false });
    const p = await requestReminderPermission();
    setPermission(p);
    if (p === 'granted') setReminders({ ...reminders, enabled: true });
    else notify(t('reminder.deniedTitle'), p === 'unsupported' ? t('reminder.unsupported') : t('reminder.blocked'));
  };

  /** Сменить язык и предложить перестроить план, чтобы тексты тренировок тоже стали на новом языке. */
  const changeLang = (l: Lang) => {
    if (l === lang) return;
    setLanguage(l);
    // tNow — уже на новом языке (t из хука ещё на старом до перерисовки)
    confirmAction(
      tNow('lang.rebuildTitle'),
      tNow('lang.rebuildText'),
      tNow('lang.rebuild'),
      async () => {
        setBusy('plan');
        const { logs } = useAppStore.getState();
        const res = await generatePlan(profile, logs);
        setPlan(res.plan, res.note);
        setBusy(null);
      },
      false,
    );
  };

  const exportData = async () => {
    setBusy('export');
    const cloud = cloudEnabled ? await fetchCloudData() : null;
    await saveJson(exportFileName(), buildExport(useAppStore.getState() as unknown as Record<string, unknown>, cloud)).catch(() =>
      notify(t('profile.exportFailTitle'), t('profile.exportFailText')),
    );
    setBusy(null);
  };

  const deleteEverything = () =>
    confirmAction(
      t('profile.deleteTitle'),
      cloudEnabled ? t('profile.deleteCloud') : t('profile.deleteLocal'),
      t('profile.deleteForever'),
      async () => {
        setBusy('delete');
        const r = await deleteCloudAccount();
        setBusy(null);
        if (r === 'failed') {
          notify(t('profile.deleteFailTitle'), t('profile.deleteFailText'));
          return;
        }
        resetAll();
        await resetAnalyticsId();
        router.replace('/onboarding');
      },
    );
  const eq = profile.equipment;
  const eqText = [
    eq.kettlebells.length ? t('profile.kettlebells', { list: [...eq.kettlebells].sort((a, b) => a - b).join(', ') }) : null,
    eq.dumbbells.length ? t('profile.dumbbells', { list: [...eq.dumbbells].sort((a, b) => a - b).join(', ') }) : null,
    eq.pullupBar ? t('profile.bar') : null,
    eq.dipBars ? t('profile.dips') : null,
  ].filter(Boolean);

  return (
    <Screen>
      <Row style={{ justifyContent: 'space-between' }}>
        <H1>{profile.name}</H1>
        <Badge text={LEVEL_LABEL[profile.level]} />
      </Row>

      <Card style={{ marginTop: 16 }}>
        <Label>{t('profile.goals')}</Label>
        <P>{profile.goals.map((g) => GOAL_LABEL[g]).join(', ')}</P>
        <Label style={{ marginTop: 12 }}>{t('profile.schedule')}</Label>
        <P>
          {t('profile.scheduleText', {
            n: profile.daysPerWeek,
            unit: plural(profile.daysPerWeek, t('unit.workouts')),
            min: profile.minutesPerSession,
          })}
        </P>
        <Label style={{ marginTop: 12 }}>{t('profile.equipment')}</Label>
        <P>{eqText.length ? eqText.join(' · ') : t('profile.bodyweightOnly')}</P>
        <Label style={{ marginTop: 12 }}>{t('profile.health')}</Label>
        <P>{profile.healthAreas.length ? profile.healthAreas.map((h) => HEALTH_LABEL[h]).join(', ') : t('profile.none')}</P>
        {profile.healthNotes ? <P muted>{profile.healthNotes}</P> : null}
        <Button
          title={t('profile.edit')}
          variant="secondary"
          icon="create-outline"
          style={{ marginTop: 16 }}
          onPress={() => router.push('/onboarding?edit=1')}
        />
      </Card>

      <Section title={t('lang.title')}>
        <Row gap={8}>
          {LANGS.map((l) => (
            <Chip key={l} label={t(`lang.${l}`)} selected={lang === l} onPress={() => changeLang(l)} />
          ))}
        </Row>
        {busy === 'plan' ? (
          <P muted style={{ marginTop: 8, fontSize: 13 }}>
            {t('today.refreshing')}
          </P>
        ) : null}
      </Section>

      <Section title={t('theme.title')}>
        <Row gap={8} style={{ flexWrap: 'wrap' }}>
          {THEME_MODES.map((m) => (
            <Chip key={m} label={t(`theme.${m}`)} selected={theme === m} onPress={() => setTheme(m)} />
          ))}
        </Row>
      </Section>

      <Section title={t('reminder.section')}>
        <Card>
          <Row style={{ justifyContent: 'space-between' }}>
            <Text style={{ color: colors.text, fontWeight: '700', flex: 1 }}>{t('reminder.toggle')}</Text>
            <Chip label={reminders.enabled ? t('reminder.on') : t('reminder.off')} selected={reminders.enabled} onPress={toggleReminders} />
          </Row>
          {reminders.enabled ? (
            <>
              <Label style={{ marginTop: 14 }}>{t('reminder.time')}</Label>
              <Row gap={8} style={{ flexWrap: 'wrap' }}>
                {REMINDER_TIMES.map((time) => (
                  <Chip key={time} label={time} selected={reminders.time === time} onPress={() => setReminders({ ...reminders, time })} />
                ))}
              </Row>
            </>
          ) : null}
          <P muted style={{ marginTop: 10, fontSize: 13 }}>
            {permission === 'denied'
              ? t('reminder.blocked')
              : permission === 'unsupported'
                ? t('reminder.unsupported')
                : Platform.OS === 'web'
                  ? t('reminder.webHint')
                  : t('reminder.appHint')}
          </P>
        </Card>
      </Section>

      {install !== 'unavailable' ? (
        <Section title={t('pwa.title')}>
          <Card>
            <P muted>{install === 'installed' ? t('pwa.installed') : install === 'ios' ? t('pwa.ios') : t('pwa.text')}</P>
            {install === 'available' ? (
              <Button title={t('pwa.install')} icon="download-outline" style={{ marginTop: 12 }} onPress={() => void promptInstall()} />
            ) : null}
          </Card>
        </Section>
      ) : null}

      <Section title={t('profile.aiCloud')}>
        <Card>
          <Row>
            <Ionicons name={cloudEnabled ? 'cloud-done' : 'cloud-offline'} size={22} color={cloudEnabled ? colors.success : colors.muted} />
            <Text style={{ color: colors.text, fontWeight: '700', flex: 1 }}>
              {cloudEnabled ? t('profile.connected') : t('profile.offline')}
            </Text>
          </Row>
          <P muted style={{ marginTop: 6 }}>
            {cloudEnabled ? t('profile.connectedText') : t('profile.offlineText')}
          </P>
          {cloudEnabled ? (
            <Button
              title={t('profile.account')}
              variant="ghost"
              icon="person-circle-outline"
              style={{ marginTop: 12 }}
              onPress={() => router.push('/account')}
            />
          ) : null}
        </Card>
      </Section>

      <Section title={t('profile.myData')}>
        <Card>
          <P muted>{cloudEnabled ? t('profile.dataCloud') : t('profile.dataLocal')}</P>
          <Button
            title={t('profile.export')}
            variant="secondary"
            icon="download-outline"
            style={{ marginTop: 12 }}
            loading={busy === 'export'}
            disabled={busy !== null}
            onPress={exportData}
          />
          <Button
            title={t('profile.deleteAll')}
            variant="ghost"
            icon="trash-outline"
            style={{ marginTop: 8 }}
            loading={busy === 'delete'}
            disabled={busy !== null}
            onPress={deleteEverything}
          />
        </Card>
      </Section>

      {cloudEnabled ? (
        <Section title={t('stats.title')}>
          <Card>
            <Row style={{ justifyContent: 'space-between' }}>
              <Text style={{ color: colors.text, fontWeight: '700', flex: 1 }}>{t('stats.title')}</Text>
              <Chip label={analytics ? t('stats.on') : t('stats.off')} selected={analytics} onPress={() => setAnalytics(!analytics)} />
            </Row>
            <P muted style={{ marginTop: 8, fontSize: 13 }}>
              {browserOptOut() ? t('stats.dnt') : t('stats.text')}
            </P>
          </Card>
        </Section>
      ) : null}

      <Section title={t('profile.aboutApp')}>
        <Card>
          <Button
            title={t('fb.open')}
            variant="secondary"
            icon="chatbubble-ellipses-outline"
            onPress={() => router.push('/send-feedback')}
          />
          <Button
            title={t('rv.open')}
            variant="ghost"
            icon="star-outline"
            style={{ marginTop: 8 }}
            onPress={() => router.push('/reviews')}
          />
          <Button
            title={t('screen.about')}
            variant="ghost"
            icon="information-circle-outline"
            style={{ marginTop: 8 }}
            onPress={() => router.push('/about')}
          />
        </Card>
      </Section>

      <Section title={t('profile.important')}>
        <P muted>{medicalDisclaimer()}</P>
      </Section>

      <View style={{ marginTop: 24 }}>
        <P muted style={{ textAlign: 'center', marginTop: 16, fontSize: 12 }}>
          {t('profile.version', { v: Constants.expoConfig?.version ?? '1.0.0' })}
        </P>
      </View>
    </Screen>
  );
}
