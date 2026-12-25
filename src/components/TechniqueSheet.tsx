import { Ionicons } from '@expo/vector-icons';
import { useState } from 'react';
import { ActivityIndicator, Modal, Pressable, ScrollView, Text, View } from 'react-native';
import { TECHNIQUE_REASONS, TechniqueReason, TechniqueVariant } from '../domain/coach';
import { getExercise } from '../domain/exercises';
import { adaptTechnique } from '../lib/ai';
import { confirmAction, notify } from '../lib/dialog';
import { cloudEnabled } from '../lib/supabase';
import { todayStr } from '../lib/utils';
import { useAppStore } from '../store/useAppStore';
import { colors, radius } from '../theme';
import { VideoList } from './coach';
import { prescriptionText } from './ExerciseList';
import { Button, Card, Chip, H2, Input, Label, P, Row } from './ui';

/**
 * «Подстроить под меня»: пользователь выбирает, что мешает, а ИИ (или справочник без ИИ)
 * предлагает личный вариант упражнения — например, на диване или с меньшей амплитудой.
 */
export function TechniqueSheet({
  exerciseId,
  visible,
  onClose,
  workoutId,
  onResult,
}: {
  exerciseId: string;
  visible: boolean;
  onClose: () => void;
  /** Если открыто во время тренировки — замена будет в ней. */
  workoutId?: string;
  /** Вызывается, когда вариант подобран (например, чтобы добавить его в чат). */
  onResult?: (v: TechniqueVariant) => void;
}) {
  const profile = useAppStore((s) => s.profile);
  const setTechniqueNote = useAppStore((s) => s.setTechniqueNote);
  const applyVariantToWorkout = useAppStore((s) => s.applyVariantToWorkout);
  const [reasons, setReasons] = useState<TechniqueReason[]>([]);
  const [note, setNote] = useState('');
  const [loading, setLoading] = useState(false);
  // Окно монтируется заново при каждом открытии (см. места вызова), поэтому начальное
  // состояние берём сразу: если вариант уже сохранён — показываем его, его можно поставить одной кнопкой.
  const [variant, setVariant] = useState<TechniqueVariant | null>(() => useAppStore.getState().techniqueNotes[exerciseId] ?? null);
  const [notice, setNotice] = useState<string | undefined>();
  const ex = getExercise(exerciseId);

  if (!ex || !profile) return null;

  const toggle = (r: TechniqueReason) => setReasons(reasons.includes(r) ? reasons.filter((x) => x !== r) : [...reasons, r]);

  const run = async () => {
    setLoading(true);
    const res = await adaptTechnique(exerciseId, reasons, note, profile, useAppStore.getState().logs);
    setLoading(false);
    setVariant(res.variant);
    setNotice(res.notice);
    if (res.variant) onResult?.(res.variant);
  };

  /** Куда подставить вариант: в текущую тренировку или в ближайшую, где есть это упражнение. */
  const targetWorkoutId = (): string | undefined => {
    const plan = useAppStore.getState().plan;
    if (workoutId) return workoutId;
    const today = todayStr();
    return plan
      .filter((w) => w.status === 'planned' && w.date >= today && w.exercises.some((pe) => pe.exerciseId === exerciseId))
      .sort((a, b) => a.date.localeCompare(b.date))[0]?.id;
  };

  const replace = () => {
    if (!variant) return;
    const wid = targetWorkoutId();
    if (!wid) return notify('Нет тренировки', `«${ex.name}» нет в ближайших тренировках. Вариант можно сохранить для себя.`);
    const doIt = () => {
      const ok = applyVariantToWorkout(wid, variant);
      setTechniqueNote(exerciseId, variant);
      if (ok) {
        notify('Готово', 'Упражнение заменено на твой вариант.');
        onClose();
      }
    };
    const w = useAppStore.getState().plan.find((x) => x.id === wid);
    if (w?.source === 'custom') {
      confirmAction('Своя тренировка', 'Заменить упражнение в этой тренировке? Сохранённый шаблон не изменится.', 'Заменить', doIt, false);
    } else doIt();
  };

  const swap = variant?.swapExerciseId ? getExercise(variant.swapExerciseId) : undefined;

  return (
    <Modal visible={visible} animationType="slide" transparent onRequestClose={onClose}>
      <View style={{ flex: 1, backgroundColor: '#000a', justifyContent: 'flex-end' }}>
        <View
          style={{
            maxHeight: '92%',
            width: '100%',
            maxWidth: 520,
            alignSelf: 'center',
            backgroundColor: colors.bg,
            borderTopLeftRadius: 24,
            borderTopRightRadius: 24,
            borderWidth: 1,
            borderColor: colors.border,
          }}
        >
          <Row style={{ padding: 20, paddingBottom: 8, justifyContent: 'space-between' }}>
            <View style={{ flex: 1 }}>
              <H2>Подстроить под меня</H2>
              <P muted style={{ fontSize: 13 }}>
                {ex.name}
              </P>
            </View>
            <Pressable onPress={onClose} hitSlop={12}>
              <Ionicons name="close" size={26} color={colors.text} />
            </Pressable>
          </Row>

          <ScrollView contentContainerStyle={{ padding: 20, paddingTop: 8, paddingBottom: 32 }} keyboardShouldPersistTaps="handled">
            {!variant ? (
              <>
                <Label>Что мешает?</Label>
                <Row gap={8} style={{ flexWrap: 'wrap' }}>
                  {TECHNIQUE_REASONS.map((r) => (
                    <Chip key={r.id} label={r.label} selected={reasons.includes(r.id)} onPress={() => toggle(r.id)} />
                  ))}
                </Row>
                <Label style={{ marginTop: 18 }}>Своими словами (необязательно)</Label>
                <Input
                  value={note}
                  onChangeText={setNote}
                  placeholder="Например: гиря 16 кг тяжёлая, тянет поясницу"
                  multiline
                  maxLength={300}
                  style={{ minHeight: 60 }}
                />
                <Button
                  title={loading ? (cloudEnabled ? 'Тренер подбирает…' : 'Подбираю…') : 'Подобрать мой вариант'}
                  icon="sparkles"
                  loading={loading}
                  disabled={!reasons.length && !note.trim()}
                  style={{ marginTop: 18 }}
                  onPress={run}
                />
                {loading ? <ActivityIndicator color={colors.primary} style={{ marginTop: 12 }} /> : null}
              </>
            ) : (
              <>
                {notice ? (
                  <P muted style={{ marginBottom: 10, fontSize: 13 }}>
                    {notice}
                  </P>
                ) : null}
                <Card style={{ borderColor: colors.primary }}>
                  <Row style={{ marginBottom: 6 }}>
                    <Ionicons name="sparkles" size={18} color={colors.primary} />
                    <Text style={{ color: colors.primary, fontWeight: '700', flex: 1 }}>Твой вариант</Text>
                  </Row>
                  <Text style={{ color: colors.text, fontSize: 18, fontWeight: '800' }}>{variant.variantName}</Text>
                  {variant.why ? (
                    <P muted style={{ marginTop: 4 }}>
                      {variant.why}
                    </P>
                  ) : null}
                  <View style={{ marginTop: 10, padding: 10, borderRadius: radius.md, backgroundColor: colors.cardAlt }}>
                    <Text style={{ color: colors.text, fontWeight: '700' }}>
                      {swap ? `${swap.name}: ` : ''}
                      {prescriptionText(variant.prescription)}
                    </Text>
                  </View>
                </Card>
                <VariantDetails v={variant} />
                {variant.videos?.length ? (
                  <>
                    <Label style={{ marginTop: 16 }}>Видео</Label>
                    <VideoList videos={variant.videos} />
                  </>
                ) : null}

                <Button title="Заменить в тренировке" icon="swap-horizontal" style={{ marginTop: 20 }} onPress={replace} />
                <Button
                  title="Сохранить для меня"
                  icon="bookmark-outline"
                  variant="secondary"
                  style={{ marginTop: 10 }}
                  onPress={() => {
                    setTechniqueNote(exerciseId, variant);
                    notify('Сохранено', 'Твой вариант будет показываться у этого упражнения.');
                    onClose();
                  }}
                />
                <Button title="Другой вариант" variant="ghost" icon="refresh" style={{ marginTop: 10 }} onPress={() => setVariant(null)} />
              </>
            )}
          </ScrollView>
        </View>
      </View>
    </Modal>
  );
}

/** Подготовка, амплитуда, шаги, подсказки и безопасность варианта. */
export function VariantDetails({ v }: { v: TechniqueVariant }) {
  return (
    <View>
      {v.setup ? (
        <>
          <Label style={{ marginTop: 16 }}>Что подготовить</Label>
          <P>{v.setup}</P>
        </>
      ) : null}
      {v.amplitude ? (
        <>
          <Label style={{ marginTop: 14 }}>Амплитуда</Label>
          <P>{v.amplitude}</P>
        </>
      ) : null}
      <Label style={{ marginTop: 14 }}>Техника</Label>
      {v.steps.map((s, i) => (
        <Row key={i} gap={10} style={{ alignItems: 'flex-start', marginBottom: 8 }}>
          <View
            style={{
              width: 24,
              height: 24,
              borderRadius: 12,
              backgroundColor: colors.primary,
              alignItems: 'center',
              justifyContent: 'center',
            }}
          >
            <Text style={{ color: colors.primaryText, fontWeight: '800', fontSize: 12 }}>{i + 1}</Text>
          </View>
          <P style={{ flex: 1 }}>{s}</P>
        </Row>
      ))}
      {v.cues.length ? (
        <>
          <Label style={{ marginTop: 8 }}>Подсказки</Label>
          {v.cues.map((c, i) => (
            <P key={i} style={{ marginBottom: 4 }}>
              • {c}
            </P>
          ))}
        </>
      ) : null}
      <Row style={{ marginTop: 12, alignItems: 'flex-start' }}>
        <Ionicons name="medkit-outline" size={18} color={colors.accent} />
        <P style={{ flex: 1, color: colors.accent, fontSize: 13 }}>{v.safety}</P>
      </Row>
    </View>
  );
}
