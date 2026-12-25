import { router, useLocalSearchParams } from 'expo-router';
import React, { useState } from 'react';
import { Text, View } from 'react-native';
import { Button, Card, Chip, H2, Input, Label, P, Row, Scale, Screen } from '../src/components/ui';
import { getExercise } from '../src/domain/exercises';
import { computeTotals } from '../src/domain/stats';
import { newlyEarned } from '../src/domain/achievements';
import { notify } from '../src/lib/dialog';
import { Difficulty, WorkoutLog } from '../src/domain/types';
import { DIFFICULTY_LABEL, Key, useT } from '../src/i18n';
import { reviewWorkout } from '../src/lib/ai';
import { pushLog } from '../src/lib/sync';
import { todayStr, uid } from '../src/lib/utils';
import { useAppStore } from '../src/store/useAppStore';
import { colors } from '../src/theme';

export default function Feedback() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const workout = useAppStore((s) => s.plan.find((w) => w.id === id));
  const session = useAppStore((s) => s.session);
  const finishWorkout = useAppStore((s) => s.finishWorkout);

  const [rpe, setRpe] = useState(7);
  const [difficulty, setDifficulty] = useState<Difficulty>('ok');
  const [failed, setFailed] = useState<string[]>([]);
  const [comment, setComment] = useState('');
  // Время окончания фиксируем один раз, когда открылся экран отзыва
  const [endedAt] = useState(() => Date.now());
  const { t } = useT();

  if (!workout || !session) return null;

  const totals = computeTotals(session.exercises);
  const durationMin = Math.max(1, Math.round((endedAt - new Date(session.startedAt).getTime()) / 60000));

  const save = () => {
    const log: WorkoutLog = {
      id: uid(),
      planId: workout.id,
      date: todayStr(),
      title: workout.title,
      startedAt: session.startedAt,
      finishedAt: new Date().toISOString(),
      durationMin,
      exercises: session.exercises,
      rpe,
      difficulty,
      failedExerciseIds: failed,
      comment: comment.trim(),
      ...totals,
    };
    const before = useAppStore.getState();
    finishWorkout(log);
    pushLog(log);
    router.replace('/today');
    const after = useAppStore.getState();
    const earned = newlyEarned(before, after);
    if (earned.length) {
      notify(t('ach.newTitle'), earned.map((a) => `🏅 ${t(a.titleKey)} — ${t(a.textKey)}`).join('\n'));
    }
    // ИИ-тренер разбирает отзыв в фоне и предлагает изменения (применяются только после «Применить»)
    const st = useAppStore.getState();
    if (st.profile) {
      reviewWorkout(log, st.profile, st.logs, st.plan).then((res) => {
        if (!res) return;
        const s = useAppStore.getState();
        if (res.proposal) s.addProposal(res.proposal);
        const text = res.message || res.proposal?.summary || '';
        if (text) s.addChat({ id: uid(), role: 'coach', text, at: new Date().toISOString(), proposalId: res.proposal?.id });
      });
    }
  };

  return (
    <Screen edges={['bottom']} footer={<Button title={t('common.save')} icon="checkmark-done" onPress={save} />}>
      <Card style={{ alignItems: 'center', paddingVertical: 20 }}>
        <H2>{t('feedback.done')}</H2>
        <Row gap={24} style={{ marginTop: 14 }}>
          <Stat value={`${durationMin}`} label={t('feedback.minutes')} />
          <Stat value={`${totals.totalReps}`} label={t('feedback.reps')} />
          <Stat value={`${totals.volumeKg}`} label={t('feedback.volume')} />
        </Row>
      </Card>

      <View style={{ marginTop: 24 }}>
        <Label>{t('feedback.rpe')}</Label>
        <Scale value={rpe} onChange={setRpe} from={1} to={10} label={t('feedback.rpe')} />
        <P style={{ marginTop: 8, color: colors.primary }}>{t(`feedback.rpe.${rpe}` as Key)}</P>
      </View>

      <View style={{ marginTop: 24 }}>
        <Label>{t('feedback.feel')}</Label>
        <Row gap={8} style={{ flexWrap: 'wrap' }}>
          {(Object.keys(DIFFICULTY_LABEL) as Difficulty[]).map((d) => (
            <Chip key={d} label={DIFFICULTY_LABEL[d]} selected={difficulty === d} onPress={() => setDifficulty(d)} />
          ))}
        </Row>
      </View>

      {!workout.recovery && session.exercises.length ? (
        <View style={{ marginTop: 24 }}>
          <Label>{t('feedback.failed')}</Label>
          <Row gap={8} style={{ flexWrap: 'wrap' }}>
            {session.exercises.map((e) => (
              <Chip
                key={e.exerciseId}
                label={getExercise(e.exerciseId)?.name ?? e.exerciseId}
                color={colors.accent}
                selected={failed.includes(e.exerciseId)}
                onPress={() =>
                  setFailed(failed.includes(e.exerciseId) ? failed.filter((x) => x !== e.exerciseId) : [...failed, e.exerciseId])
                }
              />
            ))}
          </Row>
        </View>
      ) : null}

      <View style={{ marginTop: 24 }}>
        <Label>{t('feedback.comment')}</Label>
        <Input
          value={comment}
          onChangeText={setComment}
          placeholder={t('feedback.commentPlaceholder')}
          accessibilityLabel={t('feedback.comment')}
          multiline
          maxLength={300}
          style={{ minHeight: 70 }}
        />
      </View>
      <P muted style={{ marginTop: 12, fontSize: 13 }}>
        {t('feedback.hint')}
      </P>
    </Screen>
  );
}

function Stat({ value, label }: { value: string; label: string }) {
  return (
    <View style={{ alignItems: 'center' }} accessible accessibilityLabel={`${value} ${label}`}>
      <Text style={{ color: colors.primary, fontSize: 26, fontWeight: '800' }}>{value}</Text>
      <Text style={{ color: colors.muted, fontSize: 12 }}>{label}</Text>
    </View>
  );
}
