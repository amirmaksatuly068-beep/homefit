import { router, useLocalSearchParams } from 'expo-router';
import React, { useState } from 'react';
import { Text, View } from 'react-native';
import { Button, Chip, Input, Label, P, Row, Scale, Screen, Stepper } from '../src/components/ui';
import { CheckIn, HealthArea } from '../src/domain/types';
import { HEALTH_LABEL, PAIN_AREAS, useT } from '../src/i18n';
import { painConflicts } from '../src/domain/custom';
import { getExercise } from '../src/domain/exercises';
import { recoveryWorkout } from '../src/domain/planner';
import { checkRedFlags } from '../src/domain/safety';
import { adaptWorkout } from '../src/lib/ai';
import { cloudEnabled } from '../src/lib/supabase';
import { todayStr } from '../src/lib/utils';
import { useAppStore } from '../src/store/useAppStore';
import { colors } from '../src/theme';

export default function CheckInScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const profile = useAppStore((s) => s.profile)!;
  const logs = useAppStore((s) => s.logs);
  const workout = useAppStore((s) => s.plan.find((w) => w.id === id));
  const addCheckIn = useAppStore((s) => s.addCheckIn);
  const replaceWorkout = useAppStore((s) => s.replaceWorkout);
  const startSession = useAppStore((s) => s.startSession);

  const [c, setC] = useState<CheckIn>({
    date: todayStr(),
    sleep: 4,
    energy: 4,
    stress: 2,
    soreness: 2,
    painAreas: [],
    painLevel: 0,
    minutesAvailable: profile?.minutesPerSession ?? 45,
    note: '',
  });
  const [loading, setLoading] = useState(false);
  const up = (patch: Partial<CheckIn>) => setC((prev) => ({ ...prev, ...patch }));
  const { t } = useT();

  if (!workout || !profile) return null;
  const isCustom = workout.source === 'custom';
  const conflicts = isCustom ? painConflicts(workout, c.painAreas, getExercise) : [];

  const submit = async () => {
    setLoading(true);
    addCheckIn(c);
    // Тренировка переносится на сегодня (если начинаем заранее)
    const base = { ...workout, date: todayStr() };
    let adapted;
    if (workout.source === 'custom') {
      // Свою тренировку не перестраиваем — только защита при сильной боли или опасных симптомах
      const flags = checkRedFlags(c);
      adapted = flags.stop ? recoveryWorkout(base, flags.reason!) : base;
    } else adapted = await adaptWorkout(base, c, profile, logs);
    replaceWorkout(adapted);
    startSession(adapted);
    setLoading(false);
    router.replace(`/workout?id=${adapted.id}`);
  };

  const togglePain = (a: HealthArea) =>
    up({
      painAreas: c.painAreas.includes(a) ? c.painAreas.filter((x) => x !== a) : [...c.painAreas, a],
      painLevel: c.painLevel || 3,
    });

  return (
    <Screen
      edges={['bottom']}
      footer={
        <Button
          title={
            isCustom ? t('common.start') : loading ? (cloudEnabled ? t('checkin.pickingAi') : t('checkin.picking')) : t('checkin.pick')
          }
          icon="sparkles"
          loading={loading}
          onPress={submit}
        />
      }
    >
      <P muted style={{ marginBottom: 20 }}>
        {isCustom ? t('checkin.customHint') : t('checkin.hint')}
      </P>

      <Label>{t('checkin.sleep')}</Label>
      <Scale
        value={c.sleep}
        onChange={(sleep) => up({ sleep })}
        labels={[t('checkin.sleepLow'), t('checkin.sleepHigh')]}
        label={t('checkin.sleep')}
      />
      <View style={{ height: 20 }} />

      <Label>{t('checkin.energy')}</Label>
      <Scale
        value={c.energy}
        onChange={(energy) => up({ energy })}
        labels={[t('checkin.energyLow'), t('checkin.energyHigh')]}
        label={t('checkin.energy')}
      />
      <View style={{ height: 20 }} />

      <Label>{t('checkin.stress')}</Label>
      <Scale
        value={c.stress}
        onChange={(stress) => up({ stress })}
        labels={[t('checkin.stressLow'), t('checkin.stressHigh')]}
        label={t('checkin.stress')}
      />
      <View style={{ height: 20 }} />

      <Label>{t('checkin.soreness')}</Label>
      <Scale
        value={c.soreness}
        onChange={(soreness) => up({ soreness })}
        from={0}
        to={10}
        labels={[t('checkin.sorenessLow'), t('checkin.sorenessHigh')]}
        label={t('checkin.soreness')}
      />
      <View style={{ height: 20 }} />

      <Label>{t('checkin.pain')}</Label>
      <Row gap={8} style={{ flexWrap: 'wrap' }}>
        {PAIN_AREAS.map((a) => (
          <Chip key={a} label={HEALTH_LABEL[a]} color={colors.accent} selected={c.painAreas.includes(a)} onPress={() => togglePain(a)} />
        ))}
      </Row>
      {c.painAreas.length ? (
        <View style={{ marginTop: 16 }}>
          <Label>{t('checkin.painLevel')}</Label>
          <Scale
            value={c.painLevel}
            onChange={(painLevel) => up({ painLevel })}
            from={0}
            to={10}
            labels={[t('checkin.painLow'), t('checkin.painHigh')]}
            label={t('checkin.painLevel')}
          />
          {c.painLevel >= 7 ? <Text style={{ color: colors.danger, marginTop: 8 }}>{t('checkin.painWarning')}</Text> : null}
        </View>
      ) : null}
      <View style={{ height: 20 }} />

      {conflicts.length ? (
        <Text style={{ color: colors.warning, marginBottom: 16 }}>{t('checkin.conflicts', { list: conflicts.join(', ') })}</Text>
      ) : null}

      <Label>{t('checkin.time')}</Label>
      <Stepper
        value={c.minutesAvailable}
        onChange={(m) => up({ minutesAvailable: m })}
        min={10}
        max={120}
        step={5}
        suffix={t('common.min')}
        label={t('checkin.time')}
      />
      <View style={{ height: 20 }} />

      <Label>{t('checkin.note')}</Label>
      <Input
        value={c.note}
        onChangeText={(note) => up({ note })}
        placeholder={t('checkin.notePlaceholder')}
        accessibilityLabel={t('checkin.note')}
        multiline
        maxLength={300}
        style={{ minHeight: 70 }}
      />
    </Screen>
  );
}
