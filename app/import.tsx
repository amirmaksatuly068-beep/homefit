import { Ionicons } from '@expo/vector-icons';
import { router, useLocalSearchParams } from 'expo-router';
import React, { useMemo } from 'react';
import { Text, View } from 'react-native';
import { Button, Card, H2, P, Row, Screen } from '../src/components/ui';
import { getExercise } from '../src/domain/exercises';
import { estimateMinutes } from '../src/domain/planner';
import { decodeTemplate, prepareImport, toTemplate } from '../src/domain/share';
import { useT } from '../src/i18n';
import { confirmAction } from '../src/lib/dialog';
import { uid } from '../src/lib/utils';
import { prescriptionText } from '../src/components/ExerciseList';
import { useAppStore } from '../src/store/useAppStore';
import { colors } from '../src/theme';

/**
 * Чужая тренировка по ссылке (/import?w=…). Ничего не сохраняется само: человек видит упражнения,
 * предупреждения для своего здоровья и инвентаря, и сам решает, добавлять ли неподходящие.
 */
export default function ImportScreen() {
  const { w } = useLocalSearchParams<{ w?: string }>();
  const { t, lang } = useT();
  const profile = useAppStore((s) => s.profile);
  const saveTemplate = useAppStore((s) => s.saveTemplate);
  const setPendingShare = useAppStore((s) => s.setPendingShare);
  const code = typeof w === 'string' ? w : '';

  // lang — названия упражнений на языке интерфейса
  const shared = useMemo(() => decodeTemplate(code, (id) => getExercise(id)), [code, lang]); // eslint-disable-line react-hooks/exhaustive-deps

  if (!shared) {
    return (
      <Screen edges={['bottom']}>
        <Card style={{ alignItems: 'center', paddingVertical: 28 }}>
          <Ionicons name="link-outline" size={40} color={colors.muted} />
          <H2 style={{ marginTop: 10 }}>{t('share.brokenTitle')}</H2>
          <P muted style={{ textAlign: 'center', marginTop: 6 }}>
            {t('share.brokenText')}
          </P>
        </Card>
        <Button title={t('share.toApp')} style={{ marginTop: 16 }} onPress={() => router.replace('/')} />
      </Screen>
    );
  }

  const title = shared.title || t('builder.defaultTitle');

  // Анкеты ещё нет: показываем тренировку, а сохранить предложим после анкеты (подбор под здоровье и инвентарь)
  if (!profile) {
    return (
      <Screen edges={['bottom']}>
        <H2>{title}</H2>
        <P muted style={{ marginTop: 4 }}>
          {t('today.templateMeta', { n: shared.exercises.length, min: estimateMinutes(shared.exercises) })}
        </P>
        <Card style={{ marginTop: 14 }}>
          {shared.exercises.map((pe, i) => (
            <Text key={i} style={{ color: colors.text, paddingVertical: 4 }}>
              {i + 1}. {getExercise(pe.exerciseId)?.name}
            </Text>
          ))}
        </Card>
        <P style={{ marginTop: 16 }}>{t('share.needProfile')}</P>
        <Button
          title={t('share.startOnboarding')}
          icon="arrow-forward"
          style={{ marginTop: 14 }}
          onPress={() => {
            setPendingShare(code);
            router.replace('/onboarding');
          }}
        />
      </Screen>
    );
  }

  const items = prepareImport(shared, profile, (id) => getExercise(id));
  const unsuitable = items.filter((i) => i.warnings.length);
  const minutes = estimateMinutes(items.map((i) => i.exercise));

  const save = (withUnsuitable: boolean) => {
    const tpl = toTemplate(title, items, withUnsuitable, uid());
    if (!tpl) return;
    saveTemplate(tpl);
    router.replace('/today');
  };

  const saveAll = () =>
    confirmAction(
      t('share.allTitle'),
      t('share.allText', { list: unsuitable.map((i) => `• ${i.name}: ${i.warnings.join(' ')}`).join('\n') }),
      t('share.addAnyway'),
      () => save(true),
    );

  return (
    <Screen
      edges={['bottom']}
      footer={
        <View style={{ gap: 10 }}>
          {unsuitable.length < items.length ? (
            <Button
              title={unsuitable.length ? t('share.saveSuitable', { n: items.length - unsuitable.length }) : t('share.save')}
              icon="download-outline"
              onPress={() => save(false)}
            />
          ) : null}
          {unsuitable.length ? (
            <Button title={t('share.saveAll')} variant={unsuitable.length < items.length ? 'ghost' : 'primary'} onPress={saveAll} />
          ) : null}
        </View>
      }
    >
      <P muted>{t('share.intro')}</P>
      <H2 style={{ marginTop: 10 }}>{title}</H2>
      <P muted style={{ marginTop: 4 }}>
        {t('today.templateMeta', { n: items.length, min: minutes })}
      </P>
      {shared.skipped ? (
        <P style={{ color: colors.warning, marginTop: 8, fontSize: 13 }}>{t('share.skipped', { n: shared.skipped })}</P>
      ) : null}

      {items.map((it, i) => (
        <Card key={i} style={{ marginTop: 10, borderColor: it.warnings.length ? colors.warning : colors.border }}>
          <Row>
            <Text style={{ color: colors.text, fontWeight: '700', fontSize: 16, flex: 1 }}>{it.name}</Text>
            {it.warnings.length ? <Text accessibilityLabel={t('builder.warnBadge')}>⚠️</Text> : null}
          </Row>
          <P muted style={{ fontSize: 13, marginTop: 2 }}>
            {prescriptionText(it.exercise)}
          </P>
          {it.warnings.length ? <P style={{ color: colors.warning, fontSize: 12, marginTop: 4 }}>{it.warnings.join(' ')}</P> : null}
        </Card>
      ))}
      {unsuitable.length ? (
        <P muted style={{ marginTop: 14, fontSize: 13 }}>
          {t('share.consentHint')}
        </P>
      ) : null}
    </Screen>
  );
}
