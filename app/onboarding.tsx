import { router, useLocalSearchParams } from 'expo-router';
import React, { useState } from 'react';
import { Text, View } from 'react-native';
import { Button, Chip, ChoiceCard, H1, Input, Label, P, ProgressBar, Row, Screen, Stepper } from '../src/components/ui';
import { MEDICAL_DISCLAIMER } from '../src/domain/safety';
import { Goal, HealthArea, Level, Profile } from '../src/domain/types';
import { GOAL_LABEL, HEALTH_LABEL, LEVEL_HINT, LEVEL_LABEL } from '../src/i18n/ru';
import { generatePlan } from '../src/lib/ai';
import { pushProfile } from '../src/lib/sync';
import { useAppStore } from '../src/store/useAppStore';
import { colors } from '../src/theme';

const KB_WEIGHTS = [6, 8, 10, 12, 14, 16, 20, 24, 28, 32, 40];
const DB_WEIGHTS = [1, 2, 3, 4, 5, 6, 8, 10, 12, 15, 17.5, 20, 22.5, 25, 30];
const MINUTES = [15, 20, 30, 45, 60, 75, 90];
const HEALTH: HealthArea[] = ['knee', 'lower_back', 'shoulder', 'elbow', 'wrist', 'neck', 'hip', 'ankle', 'heart', 'hypertension'];

const DEFAULT: Profile = {
  name: '',
  level: 'beginner',
  goals: ['muscle'],
  age: null,
  weightKg: null,
  heightCm: null,
  daysPerWeek: 3,
  minutesPerSession: 45,
  equipment: { kettlebells: [], dumbbells: [], pullupBar: false, dipBars: false },
  healthAreas: [],
  healthNotes: '',
  test: { pullups: 0, pushups: 0, squats: 0 },
  createdAt: new Date().toISOString(),
};

const STEPS = 7;

function toggle<T>(list: T[], v: T): T[] {
  return list.includes(v) ? list.filter((x) => x !== v) : [...list, v];
}

function numOrNull(s: string): number | null {
  const n = Number(s.replace(',', '.'));
  return s.trim() && Number.isFinite(n) && n > 0 ? n : null;
}

export default function Onboarding() {
  const { edit } = useLocalSearchParams<{ edit?: string }>();
  const existing = useAppStore((s) => s.profile);
  const logs = useAppStore((s) => s.logs);
  const setProfile = useAppStore((s) => s.setProfile);
  const setPlan = useAppStore((s) => s.setPlan);

  const [step, setStep] = useState(0);
  const [p, setP] = useState<Profile>(edit && existing ? existing : DEFAULT);
  const [agreed, setAgreed] = useState(!!(edit && existing));
  const [loading, setLoading] = useState(false);
  const update = (patch: Partial<Profile>) => setP((prev) => ({ ...prev, ...patch }));
  const eq = p.equipment;
  const setEq = (patch: Partial<Profile['equipment']>) => update({ equipment: { ...eq, ...patch } });

  const canNext =
    (step === 0 && p.name.trim().length > 0) ||
    step === 1 ||
    step === 2 ||
    (step === 3 && p.goals.length > 0) ||
    step === 4 ||
    (step === 5 && agreed) ||
    step === 6;

  const finish = async () => {
    setLoading(true);
    const profile = { ...p, name: p.name.trim() };
    setProfile(profile);
    pushProfile(profile);
    const res = await generatePlan(profile, logs);
    setPlan(res.plan, res.note);
    setLoading(false);
    router.replace('/today');
  };

  const next = () => (step < STEPS - 1 ? setStep(step + 1) : finish());

  return (
    <Screen
      edges={['top', 'bottom']}
      footer={
        <Row gap={10}>
          {step > 0 ? <Button title="Назад" variant="ghost" onPress={() => setStep(step - 1)} style={{ flex: 1 }} /> : null}
          <Button
            title={step === STEPS - 1 ? 'Составить план' : 'Далее'}
            onPress={next}
            disabled={!canNext}
            loading={loading}
            style={{ flex: 2 }}
            icon={step === STEPS - 1 ? 'sparkles' : undefined}
          />
        </Row>
      }
    >
      <ProgressBar value={(step + 1) / STEPS} />
      <View style={{ height: 24 }} />

      {step === 0 && (
        <>
          <H1>Добро пожаловать в HomeFit</H1>
          <P muted style={{ marginTop: 8, marginBottom: 24 }}>
            Персональные тренировки дома и на турнике. ИИ-тренер подстроит план под твой уровень, инвентарь, самочувствие и время.
          </P>
          <Label>Как тебя зовут?</Label>
          <Input value={p.name} onChangeText={(name) => update({ name })} placeholder="Имя" autoFocus maxLength={30} />
        </>
      )}

      {step === 1 && (
        <>
          <H1>Твой уровень</H1>
          <P muted style={{ marginTop: 8, marginBottom: 20 }}>
            Честный ответ — безопасный и эффективный план.
          </P>
          {(['beginner', 'intermediate', 'advanced'] as Level[]).map((l) => (
            <ChoiceCard
              key={l}
              title={LEVEL_LABEL[l]}
              subtitle={LEVEL_HINT[l]}
              selected={p.level === l}
              onPress={() => update({ level: l })}
              icon={l === 'beginner' ? 'leaf-outline' : l === 'intermediate' ? 'flame-outline' : 'trophy-outline'}
            />
          ))}
        </>
      )}

      {step === 2 && (
        <>
          <H1>Мини-тест</H1>
          <P muted style={{ marginTop: 8, marginBottom: 20 }}>
            Сколько раз подряд ты можешь сделать с правильной техникой? Если не знаешь — оставь 0, план подстроится после первых тренировок.
          </P>
          {(
            [
              ['pullups', 'Подтягивания'],
              ['pushups', 'Отжимания от пола'],
              ['squats', 'Приседания'],
            ] as const
          ).map(([key, label]) => (
            <View key={key} style={{ marginBottom: 20 }}>
              <Label>{label}</Label>
              <Stepper value={p.test[key]} onChange={(v) => update({ test: { ...p.test, [key]: v } })} max={200} />
            </View>
          ))}
        </>
      )}

      {step === 3 && (
        <>
          <H1>Цели</H1>
          <P muted style={{ marginTop: 8, marginBottom: 20 }}>
            Можно выбрать несколько. Первая — главная.
          </P>
          <Row gap={8} style={{ flexWrap: 'wrap' }}>
            {(Object.keys(GOAL_LABEL) as Goal[]).map((g) => (
              <Chip
                key={g}
                label={(p.goals[0] === g ? '★ ' : '') + GOAL_LABEL[g]}
                selected={p.goals.includes(g)}
                onPress={() => update({ goals: toggle(p.goals, g) })}
              />
            ))}
          </Row>
        </>
      )}

      {step === 4 && (
        <>
          <H1>Инвентарь</H1>
          <P muted style={{ marginTop: 8, marginBottom: 20 }}>
            Отметь, что у тебя есть. Без инвентаря тоже можно — будем работать с весом тела.
          </P>
          <Label>Турник и брусья</Label>
          <Row gap={8} style={{ flexWrap: 'wrap', marginBottom: 20 }}>
            <Chip label="Турник" selected={eq.pullupBar} onPress={() => setEq({ pullupBar: !eq.pullupBar })} />
            <Chip label="Брусья" selected={eq.dipBars} onPress={() => setEq({ dipBars: !eq.dipBars })} />
          </Row>
          <Label>Гири (кг)</Label>
          <Row gap={8} style={{ flexWrap: 'wrap', marginBottom: 20 }}>
            {KB_WEIGHTS.map((w) => (
              <Chip
                key={w}
                label={`${w}`}
                selected={eq.kettlebells.includes(w)}
                onPress={() => setEq({ kettlebells: toggle(eq.kettlebells, w) })}
              />
            ))}
          </Row>
          <Label>Гантели (кг, вес одной)</Label>
          <Row gap={8} style={{ flexWrap: 'wrap' }}>
            {DB_WEIGHTS.map((w) => (
              <Chip
                key={w}
                label={`${w}`}
                selected={eq.dumbbells.includes(w)}
                onPress={() => setEq({ dumbbells: toggle(eq.dumbbells, w) })}
              />
            ))}
          </Row>
        </>
      )}

      {step === 5 && (
        <>
          <H1>Здоровье</H1>
          <P muted style={{ marginTop: 8, marginBottom: 20 }}>
            Отметь, где есть травмы или ограничения. Упражнения, нагружающие эти зоны, не попадут в план.
          </P>
          <Row gap={8} style={{ flexWrap: 'wrap', marginBottom: 20 }}>
            {HEALTH.map((h) => (
              <Chip
                key={h}
                label={HEALTH_LABEL[h]}
                color={colors.accent}
                selected={p.healthAreas.includes(h)}
                onPress={() => update({ healthAreas: toggle(p.healthAreas, h) })}
              />
            ))}
          </Row>
          <Label>Комментарий (необязательно)</Label>
          <Input
            value={p.healthNotes}
            onChangeText={(healthNotes) => update({ healthNotes })}
            placeholder="Например: старая травма правого колена"
            multiline
            maxLength={300}
            style={{ minHeight: 70, marginBottom: 20 }}
          />
          <Row gap={10} style={{ marginBottom: 12 }}>
            <View style={{ flex: 1 }}>
              <Label>Возраст</Label>
              <Input keyboardType="numeric" value={p.age?.toString() ?? ''} onChangeText={(s) => update({ age: numOrNull(s) })} />
            </View>
            <View style={{ flex: 1 }}>
              <Label>Вес, кг</Label>
              <Input keyboardType="numeric" value={p.weightKg?.toString() ?? ''} onChangeText={(s) => update({ weightKg: numOrNull(s) })} />
            </View>
            <View style={{ flex: 1 }}>
              <Label>Рост, см</Label>
              <Input keyboardType="numeric" value={p.heightCm?.toString() ?? ''} onChangeText={(s) => update({ heightCm: numOrNull(s) })} />
            </View>
          </Row>
          <ChoiceCard
            title="Я понимаю"
            subtitle={MEDICAL_DISCLAIMER}
            selected={agreed}
            onPress={() => setAgreed(!agreed)}
            icon="medkit-outline"
          />
        </>
      )}

      {step === 6 && (
        <>
          <H1>Расписание</H1>
          <P muted style={{ marginTop: 8, marginBottom: 20 }}>
            Сколько раз в неделю и сколько времени готов тренироваться?
          </P>
          <Label>Тренировок в неделю</Label>
          <Row gap={8} style={{ flexWrap: 'wrap', marginBottom: 24 }}>
            {[2, 3, 4, 5, 6].map((d) => (
              <Chip key={d} label={`${d}`} selected={p.daysPerWeek === d} onPress={() => update({ daysPerWeek: d })} />
            ))}
          </Row>
          <Label>Минут на тренировку</Label>
          <Row gap={8} style={{ flexWrap: 'wrap' }}>
            {MINUTES.map((m) => (
              <Chip key={m} label={`${m}`} selected={p.minutesPerSession === m} onPress={() => update({ minutesPerSession: m })} />
            ))}
          </Row>
          {loading ? <Text style={{ color: colors.primary, marginTop: 24, textAlign: 'center' }}>ИИ-тренер составляет план…</Text> : null}
        </>
      )}
    </Screen>
  );
}
