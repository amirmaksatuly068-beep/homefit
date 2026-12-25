import { router, useLocalSearchParams } from 'expo-router';
import React, { useState } from 'react';
import { Text, View } from 'react-native';
import { Button, Card, Chip, H2, Input, Label, P, Row, Scale, Screen } from '../src/components/ui';
import { getExercise } from '../src/domain/exercises';
import { computeTotals } from '../src/domain/stats';
import { Difficulty, WorkoutLog } from '../src/domain/types';
import { DIFFICULTY_LABEL } from '../src/i18n/ru';
import { reviewWorkout } from '../src/lib/ai';
import { pushLog } from '../src/lib/sync';
import { todayStr, uid } from '../src/lib/utils';
import { useAppStore } from '../src/store/useAppStore';
import { colors } from '../src/theme';

const RPE_HINT: Record<number, string> = {
  1: 'Совсем легко',
  2: 'Очень легко',
  3: 'Легко',
  4: 'Комфортно',
  5: 'Умеренно',
  6: 'Ощутимо, но запас большой',
  7: 'Тяжело, оставалось 3 повтора в запасе',
  8: 'Очень тяжело, 2 повтора в запасе',
  9: 'Почти максимум, 1 повтор в запасе',
  10: 'Предел, больше не мог',
};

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
    finishWorkout(log);
    pushLog(log);
    router.replace('/today');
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
    <Screen edges={['bottom']} footer={<Button title="Сохранить" icon="checkmark-done" onPress={save} />}>
      <Card style={{ alignItems: 'center', paddingVertical: 20 }}>
        <H2>Тренировка завершена!</H2>
        <Row gap={24} style={{ marginTop: 14 }}>
          <Stat value={`${durationMin}`} label="минут" />
          <Stat value={`${totals.totalReps}`} label="повторов" />
          <Stat value={`${totals.volumeKg}`} label="кг объём" />
        </Row>
      </Card>

      <View style={{ marginTop: 24 }}>
        <Label>Насколько тяжело было в целом? (RPE)</Label>
        <Scale value={rpe} onChange={setRpe} from={1} to={10} />
        <P style={{ marginTop: 8, color: colors.primary }}>{RPE_HINT[rpe]}</P>
      </View>

      <View style={{ marginTop: 24 }}>
        <Label>Ощущения</Label>
        <Row gap={8} style={{ flexWrap: 'wrap' }}>
          {(Object.keys(DIFFICULTY_LABEL) as Difficulty[]).map((d) => (
            <Chip key={d} label={DIFFICULTY_LABEL[d]} selected={difficulty === d} onPress={() => setDifficulty(d)} />
          ))}
        </Row>
      </View>

      {!workout.recovery && session.exercises.length ? (
        <View style={{ marginTop: 24 }}>
          <Label>Что не получилось или было с плохой техникой?</Label>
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
        <Label>Комментарий для тренера</Label>
        <Input
          value={comment}
          onChangeText={setComment}
          placeholder="Что понравилось, что нет?"
          multiline
          maxLength={300}
          style={{ minHeight: 70 }}
        />
      </View>
      <P muted style={{ marginTop: 12, fontSize: 13 }}>
        По этим ответам тренер скорректирует следующие тренировки: прибавит нагрузку, если было легко, или снизит, если было слишком тяжело.
      </P>
    </Screen>
  );
}

function Stat({ value, label }: { value: string; label: string }) {
  return (
    <View style={{ alignItems: 'center' }}>
      <Text style={{ color: colors.primary, fontSize: 26, fontWeight: '800' }}>{value}</Text>
      <Text style={{ color: colors.muted, fontSize: 12 }}>{label}</Text>
    </View>
  );
}
