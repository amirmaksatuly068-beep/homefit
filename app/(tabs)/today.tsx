import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';
import { useEffect, useMemo, useRef, useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import { confirmAction } from '../../src/lib/dialog';
import { shareWorkout } from '../../src/lib/shareLink';
import { ExerciseList } from '../../src/components/ExerciseList';
import { ProposalCard } from '../../src/components/coach';
import { Badge, Button, Card, Chip, H1, H2, P, Row, Screen, Section } from '../../src/components/ui';
import { PlannedWorkout } from '../../src/domain/types';
import { generatePlan } from '../../src/lib/ai';
import { cloudEnabled } from '../../src/lib/supabase';
import { addDays, formatDay, todayStr } from '../../src/lib/utils';
import { estimateMinutes } from '../../src/domain/planner';
import { useAppStore } from '../../src/store/useAppStore';
import { colors } from '../../src/theme';
import { weekStreak } from '../../src/domain/stats';
import { countOf, useT } from '../../src/i18n';

export default function Today() {
  const { t } = useT();
  const profile = useAppStore((s) => s.profile);
  const plan = useAppStore((s) => s.plan);
  const logs = useAppStore((s) => s.logs);
  const session = useAppStore((s) => s.session);
  const coachNote = useAppStore((s) => s.coachNote);
  const setPlan = useAppStore((s) => s.setPlan);
  const skipWorkout = useAppStore((s) => s.skipWorkout);
  const pendingProposal = useAppStore((s) => s.proposals.find((p) => p.status === 'pending'));
  const templates = useAppStore((s) => s.templates);
  const startTemplateToday = useAppStore((s) => s.startTemplateToday);
  const scheduleTemplate = useAppStore((s) => s.scheduleTemplate);
  const deleteTemplate = useAppStore((s) => s.deleteTemplate);
  const pendingShare = useAppStore((s) => s.pendingShare);
  const setPendingShare = useAppStore((s) => s.setPendingShare);
  const [scheduling, setScheduling] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  const today = todayStr();
  const upcoming = useMemo(() => plan.filter((w) => w.date >= today).sort((a, b) => a.date.localeCompare(b.date)), [plan, today]);
  const current: PlannedWorkout | undefined =
    upcoming.find((w) => w.date === today && w.status === 'planned') ?? upcoming.find((w) => w.status === 'planned');
  const doneToday = plan.some((w) => w.date === today && w.status === 'done');

  const regenerate = async () => {
    if (!profile) return;
    setLoading(true);
    const res = await generatePlan(profile, logs);
    setPlan(res.plan, res.note);
    setLoading(false);
  };

  // Ссылку на чужую тренировку открыли до анкеты — показываем её теперь, когда анкета есть
  useEffect(() => {
    if (!profile || !pendingShare) return;
    setPendingShare(null);
    router.push(`/import?w=${pendingShare}`);
  }, [profile, pendingShare, setPendingShare]);

  // Если запланированных тренировок больше нет — новая неделя.
  // Состояние меняем только в колбэке запроса; ref защищает от двойного запуска.
  const autoBusy = useRef(false);
  const needNewWeek = !!profile && !upcoming.some((w) => w.status === 'planned') && !doneToday;
  useEffect(() => {
    if (!needNewWeek || !profile || autoBusy.current) return;
    autoBusy.current = true;
    generatePlan(profile, logs)
      .then((res) => setPlan(res.plan, res.note))
      .finally(() => {
        autoBusy.current = false;
      });
  }, [needNewWeek]); // eslint-disable-line react-hooks/exhaustive-deps

  if (!profile) return null;
  const streak = weekStreak(logs);
  const nextDays = Array.from({ length: 7 }, (_, i) => addDays(today, i));

  /** Ставит свою тренировку на день; если там тренировка тренера — спрашиваем. */
  const schedule = (templateId: string, date: string) => {
    const busy = plan.find((w) => w.date === date && w.status === 'planned');
    const doIt = () => {
      scheduleTemplate(templateId, date);
      setScheduling(null);
    };
    if (busy)
      confirmAction(
        t('today.replaceTitle'),
        t('today.replaceText', { day: formatDay(date), title: busy.title }),
        t('common.replace'),
        doIt,
        false,
      );
    else doIt();
  };
  const sessionWorkout = session ? plan.find((w) => w.id === session.workoutId) : undefined;

  return (
    <Screen>
      <Row style={{ justifyContent: 'space-between' }}>
        <View style={{ flex: 1 }}>
          <P muted>{formatDay(today)}</P>
          <H1>{t('today.hello', { name: profile.name })}</H1>
        </View>
        <View style={{ alignItems: 'center' }} accessible accessibilityLabel={t('today.streakLabel', { n: streak })}>
          <Ionicons name="flame" size={28} color={streak ? colors.accent : colors.muted} />
          <Text style={{ color: colors.text, fontWeight: '800' }}>{t('today.streak', { n: streak })}</Text>
        </View>
      </Row>

      {sessionWorkout ? (
        <Card style={{ marginTop: 20, borderColor: colors.primary }} onPress={() => router.push(`/workout?id=${sessionWorkout.id}`)}>
          <Row>
            <Ionicons name="play-circle" size={28} color={colors.primary} />
            <View style={{ flex: 1 }}>
              <Text style={{ color: colors.text, fontWeight: '700', fontSize: 16 }}>{t('today.inProgress')}</Text>
              <P muted>{t('today.continue', { title: sessionWorkout.title })}</P>
            </View>
          </Row>
        </Card>
      ) : null}

      {coachNote ? (
        <Card style={{ marginTop: 16, backgroundColor: colors.cardAlt }}>
          <Row style={{ marginBottom: 6 }}>
            <Ionicons name="sparkles" size={18} color={colors.primary} />
            <Text style={{ color: colors.primary, fontWeight: '700' }}>{t('today.coach')}</Text>
          </Row>
          <P>{coachNote}</P>
        </Card>
      ) : null}

      {pendingProposal ? <ProposalCard proposal={pendingProposal} /> : null}

      <Card style={{ marginTop: 16 }} onPress={() => router.push('/coach')}>
        <Row>
          <Ionicons name="chatbubbles" size={24} color={colors.primary} />
          <View style={{ flex: 1 }}>
            <Text style={{ color: colors.text, fontWeight: '700', fontSize: 16 }}>{t('today.askCoach')}</Text>
            <P muted style={{ fontSize: 13 }}>
              {t('today.askCoachHint')}
            </P>
          </View>
          <Ionicons name="chevron-forward" size={20} color={colors.muted} />
        </Row>
      </Card>

      {doneToday && (!current || current.date !== today) ? (
        <Card style={{ marginTop: 20, alignItems: 'center', paddingVertical: 28 }}>
          <Ionicons name="trophy" size={44} color={colors.warning} />
          <H2 style={{ marginTop: 10 }}>{t('today.doneTitle')}</H2>
          <P muted style={{ textAlign: 'center', marginTop: 6 }}>
            {t('today.doneText')}
          </P>
        </Card>
      ) : null}

      {current ? (
        <Card style={{ marginTop: 20 }}>
          <Row style={{ justifyContent: 'space-between', marginBottom: 4 }}>
            <Badge text={formatDay(current.date)} color={current.date === today ? colors.primary : colors.info} />
            <Row gap={6}>
              {current.adapted ? <Badge text={t('today.adapted')} color={colors.accent} /> : null}
              <Badge
                text={t(current.source === 'custom' ? 'source.custom' : current.source === 'ai' ? 'source.ai' : 'source.rules')}
                color={current.source === 'custom' ? colors.info : colors.muted}
              />
            </Row>
          </Row>
          <H2 style={{ marginTop: 8 }}>{current.title}</H2>
          <Row gap={14} style={{ marginTop: 6, marginBottom: 8 }}>
            <Row gap={4}>
              <Ionicons name="time-outline" size={16} color={colors.muted} />
              <P muted>
                ~{current.estMinutes} {t('common.min')}
              </P>
            </Row>
            <Row gap={4}>
              <Ionicons name="list-outline" size={16} color={colors.muted} />
              <P muted>{countOf(current.exercises.length, 'unit.exercises')}</P>
            </Row>
          </Row>
          {current.explanation ? (
            <P muted style={{ marginBottom: 6 }}>
              {current.explanation}
            </P>
          ) : null}
          <ExerciseList items={current.exercises} />
          {current.date === today ? (
            <>
              <Button
                title={t('today.start')}
                icon="play"
                style={{ marginTop: 14 }}
                onPress={() => router.push(`/checkin?id=${current.id}`)}
              />
              <Pressable
                onPress={() => confirmAction(t('today.skipTitle'), t('today.skipText'), t('today.skip'), () => skipWorkout(current.id))}
                style={{ alignItems: 'center', paddingTop: 14 }}
              >
                <Text style={{ color: colors.muted }}>{t('today.skipToday')}</Text>
              </Pressable>
            </>
          ) : (
            <Button
              title={t('today.trainToday')}
              variant="secondary"
              icon="play"
              style={{ marginTop: 14 }}
              onPress={() => router.push(`/checkin?id=${current.id}`)}
            />
          )}
        </Card>
      ) : null}

      <Section title={t('today.myWorkouts')}>
        <P muted style={{ fontSize: 13, marginBottom: 10 }}>
          {t('today.myWorkoutsHint')}
        </P>
        {templates.map((tpl) => (
          <Card key={tpl.id} style={{ marginBottom: 10 }}>
            <Text style={{ color: colors.text, fontWeight: '700', fontSize: 16 }}>{tpl.title}</Text>
            <P muted style={{ fontSize: 13, marginTop: 2 }}>
              {t('today.templateMeta', { n: tpl.exercises.length, min: estimateMinutes(tpl.exercises) })}
            </P>
            {scheduling === tpl.id ? (
              <>
                <P style={{ marginTop: 10, fontSize: 13 }}>{t('today.whichDay')}</P>
                <Row gap={8} style={{ flexWrap: 'wrap', marginTop: 8 }}>
                  {nextDays.map((d) => (
                    <Chip key={d} label={formatDay(d)} onPress={() => schedule(tpl.id, d)} />
                  ))}
                </Row>
                <Pressable onPress={() => setScheduling(null)} style={{ paddingTop: 10 }}>
                  <Text style={{ color: colors.muted }}>{t('common.cancel')}</Text>
                </Pressable>
              </>
            ) : (
              <Row gap={8} style={{ marginTop: 12, flexWrap: 'wrap' }}>
                <Button
                  title={t('common.start')}
                  icon="play"
                  style={{ flex: 1, height: 44, minWidth: 110 }}
                  onPress={() => {
                    const wid = startTemplateToday(tpl.id);
                    if (wid) router.push(`/checkin?id=${wid}`);
                  }}
                />
                <SmallIcon name="calendar-outline" label={t('today.toPlan')} onPress={() => setScheduling(tpl.id)} />
                <SmallIcon name="share-social-outline" label={t('share.button')} onPress={() => shareWorkout(tpl)} />
                <SmallIcon name="create-outline" label={t('today.edit')} onPress={() => router.push(`/builder?id=${tpl.id}`)} />
                <SmallIcon
                  name="trash-outline"
                  label={t('common.delete')}
                  onPress={() =>
                    confirmAction(t('today.deleteTitle'), t('today.deleteText', { title: tpl.title }), t('common.delete'), () =>
                      deleteTemplate(tpl.id),
                    )
                  }
                />
              </Row>
            )}
          </Card>
        ))}
        <Button title={t('today.build')} icon="add" variant="ghost" onPress={() => router.push('/builder')} />
      </Section>

      <Section
        title={t('today.weekPlan')}
        right={
          <Pressable onPress={regenerate} disabled={loading} accessibilityRole="button" accessibilityLabel={t('today.refreshLabel')}>
            <Row gap={4}>
              <Ionicons name="refresh" size={16} color={colors.primary} />
              <Text style={{ color: colors.primary, fontWeight: '600' }}>{loading ? t('today.refreshing') : t('today.refresh')}</Text>
            </Row>
          </Pressable>
        }
      >
        {plan
          .slice()
          .sort((a, b) => a.date.localeCompare(b.date))
          .map((w) => (
            <Row key={w.id} style={{ paddingVertical: 10, borderBottomWidth: 1, borderBottomColor: colors.border }}>
              <Ionicons
                name={w.status === 'done' ? 'checkmark-circle' : w.status === 'skipped' ? 'close-circle' : 'ellipse-outline'}
                size={22}
                accessibilityLabel={t(`today.status.${w.status}`)}
                color={w.status === 'done' ? colors.success : w.status === 'skipped' ? colors.danger : colors.muted}
              />
              <View style={{ flex: 1 }}>
                <Text style={{ color: colors.text, fontWeight: '600' }}>{w.title}</Text>
                <P muted style={{ fontSize: 13 }}>
                  {t('today.planRow', { day: formatDay(w.date), min: w.estMinutes })}
                </P>
              </View>
            </Row>
          ))}
        {!cloudEnabled ? (
          <P muted style={{ marginTop: 12, fontSize: 13 }}>
            {t('today.offline')}
          </P>
        ) : null}
      </Section>
    </Screen>
  );
}

function SmallIcon({ name, label, onPress }: { name: keyof typeof Ionicons.glyphMap; label: string; onPress: () => void }) {
  return (
    <Pressable
      onPress={onPress}
      hitSlop={6}
      accessibilityRole="button"
      style={{ alignItems: 'center', paddingHorizontal: 8, paddingVertical: 4 }}
    >
      <Ionicons name={name} size={20} color={colors.text} />
      <Text style={{ color: colors.muted, fontSize: 11 }}>{label}</Text>
    </Pressable>
  );
}
