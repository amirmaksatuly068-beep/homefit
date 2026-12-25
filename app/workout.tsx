import { Ionicons } from '@expo/vector-icons';
import { router, useLocalSearchParams, useNavigation } from 'expo-router';
import { useKeepAwake } from 'expo-keep-awake';
import React, { useEffect, useLayoutEffect, useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import { confirmAction } from '../src/lib/dialog';
import { EQUIPMENT_ICON } from '../src/components/ExerciseList';
import { RestTimer } from '../src/components/RestTimer';
import { TechniqueSheet } from '../src/components/TechniqueSheet';
import { secondsFromNow, useNow } from '../src/lib/useNow';
import { Button, Card, H2, P, ProgressBar, Row, Screen, tap } from '../src/components/ui';
import { isVariantNote } from '../src/domain/coach';
import { getExercise } from '../src/domain/exercises';
import { t as tr, useT } from '../src/i18n';
import { LoggedSet } from '../src/domain/types';
import { useAppStore } from '../src/store/useAppStore';
import { colors, radius } from '../src/theme';

function MiniStepper({
  value,
  onChange,
  step = 1,
  suffix,
  label,
}: {
  value: number;
  onChange: (v: number) => void;
  step?: number;
  suffix: string;
  /** Для экранного диктора: «Подход 1, Повторы». */
  label: string;
}) {
  return (
    <Row gap={4}>
      <Pressable
        hitSlop={6}
        accessibilityRole="button"
        accessibilityLabel={`${label}: ${tr('common.decrease')}`}
        onPress={() => {
          tap();
          onChange(Math.max(0, +(value - step).toFixed(2)));
        }}
        style={stepStyle}
      >
        <Ionicons name="remove" size={16} color={colors.text} />
      </Pressable>
      <Text
        style={{ color: colors.text, fontWeight: '700', minWidth: 48, textAlign: 'center' }}
        accessibilityLabel={`${label}: ${value} ${suffix}`}
      >
        {value}
        <Text style={{ color: colors.muted, fontSize: 11 }}> {suffix}</Text>
      </Text>
      <Pressable
        hitSlop={6}
        accessibilityRole="button"
        accessibilityLabel={`${label}: ${tr('common.increase')}`}
        onPress={() => {
          tap();
          onChange(+(value + step).toFixed(2));
        }}
        style={stepStyle}
      >
        <Ionicons name="add" size={16} color={colors.text} />
      </Pressable>
    </Row>
  );
}
const stepStyle = {
  width: 30,
  height: 30,
  borderRadius: 15,
  backgroundColor: colors.cardAlt,
  alignItems: 'center' as const,
  justifyContent: 'center' as const,
};

function Elapsed({ since }: { since: string }) {
  const now = useNow(1000);
  const sec = Math.max(0, Math.floor((now - new Date(since).getTime()) / 1000));
  const m = Math.floor(sec / 60);
  return (
    <Text style={{ color: colors.text, fontWeight: '700', fontVariant: ['tabular-nums'] }} accessibilityLabel={tr('workout.elapsed')}>
      {m}:{String(sec % 60).padStart(2, '0')}
    </Text>
  );
}

export default function WorkoutScreen() {
  useKeepAwake();
  const { id } = useLocalSearchParams<{ id: string }>();
  const navigation = useNavigation();
  const workout = useAppStore((s) => s.plan.find((w) => w.id === id));
  const session = useAppStore((s) => s.session);
  const startSession = useAppStore((s) => s.startSession);
  const updateSession = useAppStore((s) => s.updateSession);
  const cancelSession = useAppStore((s) => s.cancelSession);
  const [restEnd, setRestEnd] = useState<number | null>(null);
  const [checked, setChecked] = useState<Record<number, boolean>>({});
  const [sheetFor, setSheetFor] = useState<string | null>(null);
  const notes = useAppStore((s) => s.techniqueNotes);
  const { t } = useT();

  useEffect(() => {
    if (workout && (!session || session.workoutId !== workout.id)) startSession(workout);
  }, [workout?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  useLayoutEffect(() => {
    navigation.setOptions({
      headerRight: () => (session ? <Elapsed since={session.startedAt} /> : null),
    });
  }, [navigation, session?.startedAt]); // eslint-disable-line react-hooks/exhaustive-deps

  if (!workout || !session || session.workoutId !== workout.id) return null;

  const total = session.exercises.reduce((n, e) => n + e.sets.length, 0);
  const done = session.exercises.reduce((n, e) => n + e.sets.filter((s) => s.done).length, 0);

  const setField = (ei: number, si: number, patch: Partial<LoggedSet>) => {
    const exercises = session.exercises.map((e, i) =>
      i !== ei ? e : { ...e, sets: e.sets.map((s, j) => (j === si ? { ...s, ...patch } : s)) },
    );
    updateSession(exercises);
    if (patch.done) {
      const rest = session.exercises[ei].target.restSec;
      const isLast = exercises.every((e) => e.sets.every((s) => s.done));
      if (!isLast) setRestEnd(secondsFromNow(rest));
    }
  };

  const addSet = (ei: number) => {
    const e = session.exercises[ei];
    const last = e.sets[e.sets.length - 1];
    updateSession(session.exercises.map((x, i) => (i === ei ? { ...x, sets: [...x.sets, { ...last, done: false }] } : x)));
  };

  const finish = () => {
    if (!workout.recovery && done === 0) {
      confirmAction(t('workout.noSetsTitle'), t('workout.noSetsText'), t('workout.cancel'), () => {
        cancelSession();
        router.replace('/today');
      });
      return;
    }
    router.replace(`/feedback?id=${workout.id}`);
  };

  // ───── Восстановительная тренировка (при боли/симптомах) ─────
  if (workout.recovery) {
    return (
      <Screen edges={['bottom']} footer={<Button title={t('common.done')} icon="checkmark" onPress={finish} />}>
        <Card style={{ borderColor: colors.accent, marginBottom: 16 }}>
          <Row style={{ marginBottom: 6 }}>
            <Ionicons name="medkit" size={20} color={colors.accent} />
            <Text style={{ color: colors.accent, fontWeight: '700' }}>{t('workout.recovery')}</Text>
          </Row>
          <P>{workout.explanation}</P>
        </Card>
        {workout.warmup.map((item, i) => (
          <Pressable
            key={i}
            onPress={() => setChecked({ ...checked, [i]: !checked[i] })}
            accessibilityRole="checkbox"
            aria-checked={!!checked[i]}
            accessibilityLabel={item}
          >
            <Row style={{ paddingVertical: 12, borderBottomWidth: 1, borderBottomColor: colors.border }}>
              <Ionicons
                name={checked[i] ? 'checkmark-circle' : 'ellipse-outline'}
                size={24}
                color={checked[i] ? colors.success : colors.muted}
              />
              <P style={{ flex: 1 }}>{item}</P>
            </Row>
          </Pressable>
        ))}
      </Screen>
    );
  }

  return (
    <Screen
      edges={['bottom']}
      footer={
        <View style={{ gap: 10 }}>
          {restEnd ? <RestTimer endAt={restEnd} onDone={() => setRestEnd(null)} onAdd={(s) => setRestEnd(restEnd + s * 1000)} /> : null}
          <Button title={done === total ? t('workout.finish') : t('workout.finishCount', { done, total })} icon="flag" onPress={finish} />
        </View>
      }
    >
      <ProgressBar value={total ? done / total : 0} label={`${done}/${total}`} />
      <H2 style={{ marginTop: 14 }}>{workout.title}</H2>
      {workout.adapted && workout.explanation ? (
        <Card style={{ marginTop: 12, backgroundColor: colors.cardAlt }}>
          <Row style={{ marginBottom: 4 }}>
            <Ionicons name="sparkles" size={16} color={colors.primary} />
            <Text style={{ color: colors.primary, fontWeight: '700' }}>{t('workout.adapted')}</Text>
          </Row>
          <P>{workout.explanation}</P>
        </Card>
      ) : null}

      <Card style={{ marginTop: 12 }}>
        <Text style={{ color: colors.muted, fontWeight: '700', marginBottom: 6 }}>{t('workout.warmup')}</Text>
        {workout.warmup.map((w, i) => (
          <P key={i} style={{ marginBottom: 4 }}>
            • {w}
          </P>
        ))}
      </Card>

      {session.exercises.map((e, ei) => {
        const ex = getExercise(e.exerciseId);
        if (!ex) return null;
        const allDone = e.sets.every((s) => s.done);
        return (
          <Card key={e.exerciseId + ei} style={{ marginTop: 12, borderColor: allDone ? colors.success : colors.border }}>
            <Row>
              <Pressable
                onPress={() => router.push(`/exercise/${ex.id}`)}
                style={{ flex: 1 }}
                accessibilityRole="button"
                accessibilityLabel={t('ex.info', { name: ex.name })}
              >
                <Row>
                  <Ionicons name={EQUIPMENT_ICON[ex.equipment]} size={22} color={colors.primary} />
                  <Text style={{ color: colors.text, fontSize: 17, fontWeight: '700', flex: 1 }}>{ex.name}</Text>
                  <Ionicons name="information-circle-outline" size={22} color={colors.muted} />
                </Row>
              </Pressable>
              {/* Тяжело или неудобно — подобрать облегчённый вариант прямо во время тренировки */}
              <Pressable
                onPress={() => setSheetFor(ex.id)}
                hitSlop={8}
                style={{ paddingLeft: 6 }}
                accessibilityRole="button"
                accessibilityLabel={t('workout.adaptLabel', { name: ex.name })}
              >
                <Ionicons name="options-outline" size={22} color={colors.primary} />
              </Pressable>
            </Row>
            {notes[ex.id] && !isVariantNote(e.target.note) ? (
              <Pressable onPress={() => setSheetFor(ex.id)} accessibilityRole="button">
                <P style={{ color: colors.primary, fontSize: 12, marginTop: 4 }}>
                  {t('workout.savedVariant', { name: notes[ex.id].variantName })}
                </P>
              </Pressable>
            ) : null}
            <P muted style={{ marginTop: 4, fontSize: 13 }}>
              {t('workout.rest', { sec: e.target.restSec })}
              {e.target.note ? ` · ${e.target.note}` : ''}
            </P>
            {e.sets.map((s, si) => (
              <Row
                key={si}
                style={{
                  marginTop: 10,
                  paddingVertical: 8,
                  paddingHorizontal: 10,
                  borderRadius: radius.md,
                  backgroundColor: s.done ? colors.success + '18' : colors.bg,
                  justifyContent: 'space-between',
                }}
              >
                <Text
                  style={{ color: colors.muted, fontWeight: '700', width: 20 }}
                  accessibilityLabel={t('workout.setLabel', { n: si + 1 })}
                >
                  {si + 1}
                </Text>
                {ex.mode === 'time' ? (
                  <MiniStepper
                    value={s.seconds ?? 0}
                    step={5}
                    suffix={t('common.sec')}
                    label={`${t('workout.setLabel', { n: si + 1 })}, ${t('builder.seconds')}`}
                    onChange={(v) => setField(ei, si, { seconds: v })}
                  />
                ) : (
                  <MiniStepper
                    value={s.reps ?? 0}
                    suffix={t('common.reps')}
                    label={`${t('workout.setLabel', { n: si + 1 })}, ${t('builder.reps')}`}
                    onChange={(v) => setField(ei, si, { reps: v })}
                  />
                )}
                {s.weightKg != null ? (
                  <MiniStepper
                    value={s.weightKg}
                    step={ex.equipment === 'dumbbell' ? 1 : 2}
                    suffix={t('common.kg')}
                    label={`${t('workout.setLabel', { n: si + 1 })}, ${t('builder.weight')}`}
                    onChange={(v) => setField(ei, si, { weightKg: v })}
                  />
                ) : (
                  <View style={{ width: 20 }} />
                )}
                <Pressable
                  hitSlop={8}
                  accessibilityRole="checkbox"
                  aria-checked={!!s.done}
                  accessibilityLabel={t('workout.markDone', { n: si + 1 })}
                  onPress={() => {
                    tap();
                    setField(ei, si, { done: !s.done });
                  }}
                >
                  <Ionicons
                    name={s.done ? 'checkmark-circle' : 'ellipse-outline'}
                    size={32}
                    color={s.done ? colors.success : colors.muted}
                  />
                </Pressable>
              </Row>
            ))}
            <Pressable onPress={() => addSet(ei)} style={{ alignItems: 'center', paddingTop: 10 }} accessibilityRole="button">
              <Text style={{ color: colors.muted, fontWeight: '600' }}>{t('workout.addSet')}</Text>
            </Pressable>
          </Card>
        );
      })}
      {sheetFor ? <TechniqueSheet exerciseId={sheetFor} workoutId={workout.id} visible onClose={() => setSheetFor(null)} /> : null}
    </Screen>
  );
}
