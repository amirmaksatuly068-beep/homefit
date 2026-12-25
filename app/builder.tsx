import { Ionicons } from '@expo/vector-icons';
import { router, useLocalSearchParams, useNavigation } from 'expo-router';
import React, { useLayoutEffect, useMemo, useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import { EQUIPMENT_ICON } from '../src/components/ExerciseList';
import { Button, Card, Chip, Input, Label, P, Row, Screen, tap } from '../src/components/ui';
import { defaultPrescription, exerciseWarnings, normalizeCustomExercise, usesWeight } from '../src/domain/custom';
import { getExercise, listExercises } from '../src/domain/exercises';
import { estimateMinutes } from '../src/domain/planner';
import { CustomTemplate, EquipmentType, PlannedExercise } from '../src/domain/types';
import { EQUIPMENT_LABEL, t as tr, useT } from '../src/i18n';
import { confirmAction } from '../src/lib/dialog';
import { uid } from '../src/lib/utils';
import { useAppStore } from '../src/store/useAppStore';
import { colors, radius } from '../src/theme';

const EQ: EquipmentType[] = ['kettlebell', 'dumbbell', 'pullup_bar', 'dip_bars', 'bodyweight'];

/** Конструктор своей тренировки: пользователь сам выбирает упражнения, подходы, повторы, вес и отдых. */
export default function Builder() {
  const { id } = useLocalSearchParams<{ id?: string }>();
  const navigation = useNavigation();
  const profile = useAppStore((s) => s.profile);
  const logs = useAppStore((s) => s.logs);
  const existing = useAppStore((s) => s.templates.find((t) => t.id === id));
  const saveTemplate = useAppStore((s) => s.saveTemplate);
  const startTemplateToday = useAppStore((s) => s.startTemplateToday);

  const [title, setTitle] = useState(existing?.title ?? '');
  const [items, setItems] = useState<PlannedExercise[]>(existing?.exercises ?? []);
  const [picking, setPicking] = useState(false);
  const [q, setQ] = useState('');
  const [eq, setEq] = useState<EquipmentType | null>(null);
  const { t, lang } = useT();

  useLayoutEffect(() => {
    navigation.setOptions({ title: picking ? tr('builder.addExercise') : existing ? tr('builder.editTitle') : tr('builder.defaultTitle') });
  }, [navigation, picking, existing, lang]);

  const list = useMemo(() => {
    const s = q.trim().toLowerCase().replace(/ё/g, 'е');
    return listExercises(lang).filter((e) => (!s || e.name.toLowerCase().replace(/ё/g, 'е').includes(s)) && (!eq || e.equipment === eq));
  }, [q, eq, lang]);

  if (!profile) return null;

  const add = (exId: string) => {
    const ex = getExercise(exId);
    if (!ex) return;
    const doAdd = () => {
      setItems((prev) => [...prev, defaultPrescription(ex, profile, logs)]);
      setPicking(false);
      setQ('');
    };
    if (items.some((x) => x.exerciseId === exId)) {
      confirmAction(t('builder.duplicateTitle'), t('builder.duplicateText', { name: ex.name }), t('common.add'), doAdd, false);
      return;
    }
    const warnings = exerciseWarnings(ex, profile);
    if (warnings.length) {
      // Неподходящее упражнение — только с согласия пользователя
      confirmAction(
        t('builder.warnTitle'),
        t('builder.warnText', { warnings: warnings.join('\n'), name: ex.name }),
        t('common.add'),
        doAdd,
      );
      return;
    }
    doAdd();
  };

  const update = (i: number, patch: Partial<PlannedExercise>) => setItems(items.map((x, j) => (j === i ? { ...x, ...patch } : x)));
  const move = (i: number, d: -1 | 1) => {
    const j = i + d;
    if (j < 0 || j >= items.length) return;
    const next = [...items];
    [next[i], next[j]] = [next[j], next[i]];
    setItems(next);
  };

  const build = (): CustomTemplate => {
    const now = new Date().toISOString();
    const exercises = items
      .map((pe) => {
        const ex = getExercise(pe.exerciseId);
        return ex ? normalizeCustomExercise(pe, ex, profile) : null;
      })
      .filter((x): x is PlannedExercise => !!x);
    return {
      id: existing?.id ?? uid(),
      title: title.trim() || t('builder.defaultTitle'),
      exercises,
      warmup: existing?.warmup ?? [],
      createdAt: existing?.createdAt ?? now,
      updatedAt: now,
    };
  };

  const save = () => {
    saveTemplate(build());
    // открыли конструктор прямой ссылкой — возвращаться некуда, идём на главную
    if (router.canGoBack()) router.back();
    else router.replace('/today');
  };

  const startNow = () => {
    const tpl = build();
    saveTemplate(tpl);
    const wid = startTemplateToday(tpl.id);
    if (wid) router.replace(`/checkin?id=${wid}`);
  };

  // ───── Выбор упражнения ─────
  if (picking) {
    return (
      <Screen edges={['bottom']}>
        <Input value={q} onChangeText={setQ} placeholder={t('coach.search')} accessibilityLabel={t('ex.search')} autoFocus />
        <Row gap={8} style={{ flexWrap: 'wrap', marginTop: 10, marginBottom: 6 }}>
          {EQ.map((x) => (
            <Chip key={x} label={EQUIPMENT_LABEL[x]} selected={eq === x} onPress={() => setEq(eq === x ? null : x)} />
          ))}
        </Row>
        <P muted style={{ fontSize: 12, marginBottom: 6 }}>
          {t('builder.warnLegend')}
        </P>
        {list.map((e) => {
          const warn = exerciseWarnings(e, profile).length > 0;
          return (
            <Pressable
              key={e.id}
              accessibilityRole="button"
              accessibilityLabel={warn ? `${e.name}. ${t('builder.warnBadge')}` : e.name}
              onPress={() => {
                tap();
                add(e.id);
              }}
              style={({ pressed }) => ({
                flexDirection: 'row',
                alignItems: 'center',
                gap: 12,
                paddingVertical: 12,
                borderBottomWidth: 1,
                borderBottomColor: colors.border,
                opacity: pressed ? 0.6 : 1,
              })}
            >
              <Ionicons name={EQUIPMENT_ICON[e.equipment]} size={20} color={warn ? colors.muted : colors.primary} />
              <Text style={{ color: warn ? colors.muted : colors.text, fontSize: 16, flex: 1 }}>{e.name}</Text>
              {warn ? <Text style={{ fontSize: 16 }}>⚠️</Text> : <Ionicons name="add-circle" size={22} color={colors.primary} />}
            </Pressable>
          );
        })}
        <Button title={t('common.back')} variant="ghost" style={{ marginTop: 16 }} onPress={() => setPicking(false)} />
      </Screen>
    );
  }

  // ───── Сама тренировка ─────
  const minutes = estimateMinutes(items);
  return (
    <Screen
      edges={['bottom']}
      footer={
        <View style={{ gap: 10 }}>
          <P muted style={{ textAlign: 'center', fontSize: 13 }}>
            {items.length ? t('builder.summary', { n: items.length, min: minutes }) : t('builder.empty')}
          </P>
          <Row gap={10}>
            <Button
              title={t('common.save')}
              variant="secondary"
              icon="save-outline"
              style={{ flex: 1 }}
              disabled={!items.length}
              onPress={save}
            />
            <Button title={t('builder.startNow')} icon="play" style={{ flex: 1 }} disabled={!items.length} onPress={startNow} />
          </Row>
        </View>
      }
    >
      <Label>{t('builder.name')}</Label>
      <Input
        value={title}
        onChangeText={setTitle}
        placeholder={t('builder.namePlaceholder')}
        accessibilityLabel={t('builder.name')}
        maxLength={60}
      />

      <Label style={{ marginTop: 20 }}>{t('builder.exercises')}</Label>
      {!items.length ? (
        <P muted style={{ marginBottom: 10 }}>
          {t('builder.emptyList')}
        </P>
      ) : null}

      {items.map((pe, i) => {
        const ex = getExercise(pe.exerciseId);
        if (!ex) return null;
        const warnings = exerciseWarnings(ex, profile);
        return (
          <Card key={`${pe.exerciseId}-${i}`} style={{ marginBottom: 10, borderColor: warnings.length ? colors.warning : colors.border }}>
            <Row>
              <Text style={{ color: colors.muted, fontWeight: '800', width: 18 }}>{i + 1}</Text>
              <Text style={{ color: colors.text, fontWeight: '700', fontSize: 16, flex: 1 }}>{ex.name}</Text>
              <IconBtn name="chevron-up" label={t('builder.moveUp', { name: ex.name })} onPress={() => move(i, -1)} disabled={i === 0} />
              <IconBtn
                name="chevron-down"
                label={t('builder.moveDown', { name: ex.name })}
                onPress={() => move(i, 1)}
                disabled={i === items.length - 1}
              />
              <IconBtn
                name="trash-outline"
                label={t('builder.remove', { name: ex.name })}
                color={colors.danger}
                onPress={() => setItems(items.filter((_, j) => j !== i))}
              />
            </Row>
            {warnings.length ? <P style={{ color: colors.warning, fontSize: 12, marginTop: 4 }}>⚠️ {warnings.join(' ')}</P> : null}
            <View style={{ marginTop: 10, gap: 8 }}>
              <Field label={t('builder.sets')} value={pe.sets} step={1} min={1} max={10} onChange={(v) => update(i, { sets: v })} />
              {ex.mode === 'time' ? (
                <Field
                  label={t('builder.seconds')}
                  value={pe.seconds ?? 30}
                  step={5}
                  min={5}
                  max={600}
                  onChange={(v) => update(i, { seconds: v })}
                />
              ) : (
                <Field
                  label={t('builder.reps')}
                  value={pe.reps ?? 10}
                  step={1}
                  min={1}
                  max={100}
                  onChange={(v) => update(i, { reps: v })}
                />
              )}
              {usesWeight(ex) ? (
                <Field
                  label={t('builder.weight')}
                  value={pe.weightKg ?? 0}
                  step={ex.equipment === 'dumbbell' ? 1 : 2}
                  min={0}
                  max={200}
                  onChange={(v) => update(i, { weightKg: v || undefined })}
                />
              ) : null}
              <Field
                label={t('builder.rest')}
                value={pe.restSec}
                step={15}
                min={15}
                max={300}
                onChange={(v) => update(i, { restSec: v })}
              />
            </View>
          </Card>
        );
      })}

      <Button title={t('builder.addExercise')} icon="add" variant="ghost" style={{ marginTop: 6 }} onPress={() => setPicking(true)} />
    </Screen>
  );
}

function IconBtn({
  name,
  onPress,
  disabled,
  color = colors.muted,
  label,
}: {
  name: keyof typeof Ionicons.glyphMap;
  onPress: () => void;
  disabled?: boolean;
  color?: string;
  /** Подпись для экранного диктора (у кнопки только значок). */
  label: string;
}) {
  return (
    <Pressable
      hitSlop={6}
      disabled={disabled}
      accessibilityRole="button"
      accessibilityLabel={label}
      onPress={() => {
        tap();
        onPress();
      }}
      style={{ padding: 4, opacity: disabled ? 0.3 : 1 }}
    >
      <Ionicons name={name} size={20} color={color} />
    </Pressable>
  );
}

function Field({
  label,
  value,
  onChange,
  step,
  min,
  max,
}: {
  label: string;
  value: number;
  onChange: (v: number) => void;
  step: number;
  min: number;
  max: number;
}) {
  const set = (v: number) => onChange(Math.min(max, Math.max(min, +v.toFixed(2))));
  return (
    <Row style={{ justifyContent: 'space-between' }}>
      <Text style={{ color: colors.muted, fontSize: 14 }}>{label}</Text>
      <Row gap={6}>
        <Pressable
          hitSlop={6}
          accessibilityRole="button"
          accessibilityLabel={`${label}: ${tr('common.decrease')}`}
          onPress={() => {
            tap();
            set(value - step);
          }}
          style={stepStyle()}
        >
          <Ionicons name="remove" size={16} color={colors.text} />
        </Pressable>
        <Text
          style={{ color: colors.text, fontWeight: '700', minWidth: 44, textAlign: 'center' }}
          accessibilityLabel={`${label}: ${value}`}
        >
          {value}
        </Text>
        <Pressable
          hitSlop={6}
          accessibilityRole="button"
          accessibilityLabel={`${label}: ${tr('common.increase')}`}
          onPress={() => {
            tap();
            set(value + step);
          }}
          style={stepStyle()}
        >
          <Ionicons name="add" size={16} color={colors.text} />
        </Pressable>
      </Row>
    </Row>
  );
}

// функция, а не константа: цвета читаются при отрисовке (светлая/тёмная тема)
const stepStyle = () => ({
  width: 32,
  height: 32,
  borderRadius: radius.pill,
  backgroundColor: colors.cardAlt,
  alignItems: 'center' as const,
  justifyContent: 'center' as const,
});
