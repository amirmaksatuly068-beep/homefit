import AsyncStorage from '@react-native-async-storage/async-storage';
import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';
import { applyProposalToPlan, ChatMessage, isProposalFresh, PlanProposal, swapInExercises, TechniqueVariant } from '../domain/coach';
import { templateToWorkout } from '../domain/custom';
import { getExercise } from '../domain/exercises';
import { applyProgression, estimateMinutes } from '../domain/planner';
import { CheckIn, CustomTemplate, LoggedExercise, PlannedWorkout, Profile, WorkoutLog } from '../domain/types';
import { detectLang, Lang, setLang } from '../i18n/lang';
import { setThemeMode, ThemeMode } from '../theme';
import { DEFAULT_REMINDERS, ReminderSettings } from '../domain/reminders';
import { todayStr } from '../lib/utils';
import { setAnalyticsEnabled, track } from '../lib/analytics';

export interface ActiveSession {
  workoutId: string;
  startedAt: string;
  exercises: LoggedExercise[];
}

interface AppState {
  hydrated: boolean;
  profile: Profile | null;
  plan: PlannedWorkout[];
  logs: WorkoutLog[];
  checkIns: CheckIn[];
  session: ActiveSession | null;
  /** Последнее объяснение от ИИ-тренера — показываем на главной. */
  coachNote: string | null;
  /** Переписка с ИИ-тренером (хранится на устройстве). */
  chat: ChatMessage[];
  /** Предложения тренера по изменению плана. */
  proposals: PlanProposal[];
  /** Свои тренировки, собранные в конструкторе. */
  templates: CustomTemplate[];
  /** Личные варианты техники: id упражнения → вариант. */
  techniqueNotes: Record<string, TechniqueVariant>;
  /** Язык, выбранный в профиле (null — как в браузере/телефоне). */
  lang: Lang | null;
  /** Тема: как в системе, светлая или тёмная. */
  theme: ThemeMode;
  /** Напоминания о тренировке. */
  reminders: ReminderSettings;
  /** День, за который напоминание уже показано (чтобы не повторять). */
  reminderShownOn: string | null;
  /** Ссылка на чужую тренировку, открытая до анкеты: покажем её после анкеты. */
  pendingShare: string | null;
  /** Когда менялись профиль и свои тренировки (для синхронизации между устройствами). */
  profileUpdatedAt: string | null;
  templatesUpdatedAt: string | null;
  /** Anonymous usage statistics (src/lib/analytics.ts); the user can switch it off in Profile. */
  analytics: boolean;

  setHydrated: () => void;
  setProfile: (p: Profile) => void;
  setPlan: (plan: PlannedWorkout[], note?: string | null) => void;
  replaceWorkout: (w: PlannedWorkout) => void;
  skipWorkout: (id: string) => void;
  addCheckIn: (c: CheckIn) => void;
  startSession: (w: PlannedWorkout) => void;
  updateSession: (exercises: LoggedExercise[]) => void;
  cancelSession: () => void;
  finishWorkout: (log: WorkoutLog) => void;
  importData: (d: Partial<Pick<AppState, 'profile' | 'plan' | 'logs' | 'checkIns'>>) => void;
  resetAll: () => void;
  addChat: (...msgs: ChatMessage[]) => void;
  clearChat: () => void;
  addProposal: (p: PlanProposal) => void;
  applyProposal: (id: string) => void;
  dismissProposal: (id: string) => void;
  saveTemplate: (t: CustomTemplate) => void;
  deleteTemplate: (id: string) => void;
  /** Добавляет свою тренировку на сегодня и возвращает её id (для запуска). */
  startTemplateToday: (templateId: string) => string | null;
  /** Ставит свою тренировку на день плана (заменяет запланированную на этот день). */
  scheduleTemplate: (templateId: string, date: string) => void;
  setTechniqueNote: (exerciseId: string, v: TechniqueVariant | null) => void;
  /** Заменяет упражнение в тренировке на личный вариант. Возвращает true, если заменено. */
  applyVariantToWorkout: (workoutId: string, v: TechniqueVariant) => boolean;
  setLanguage: (lang: Lang) => void;
  setTheme: (mode: ThemeMode) => void;
  setReminders: (r: ReminderSettings) => void;
  setAnalytics: (on: boolean) => void;
  markReminderShown: (day: string) => void;
  setPendingShare: (code: string | null) => void;
  /** Данные после синхронизации с аккаунтом. */
  applySync: (d: Pick<AppState, 'profile' | 'profileUpdatedAt' | 'logs' | 'templates' | 'templatesUpdatedAt'>) => void;
}

export const useAppStore = create<AppState>()(
  persist(
    (set, get) => ({
      hydrated: false,
      profile: null,
      plan: [],
      logs: [],
      checkIns: [],
      session: null,
      coachNote: null,
      chat: [],
      proposals: [],
      templates: [],
      techniqueNotes: {},
      lang: null,
      theme: 'system',
      reminders: DEFAULT_REMINDERS,
      reminderShownOn: null,
      pendingShare: null,
      profileUpdatedAt: null,
      templatesUpdatedAt: null,
      analytics: true,

      setHydrated: () => set({ hydrated: true }),
      setProfile: (profile) => {
        if (!get().profile) track('onboarding_done');
        set({ profile, profileUpdatedAt: new Date().toISOString() });
      },
      // Новый план — старые предложения тренера к нему уже не относятся
      setPlan: (plan, note) =>
        set({
          plan: keepCustom(get().plan, plan),
          coachNote: note ?? null,
          proposals: get().proposals.map((x) => (x.status === 'pending' ? { ...x, status: 'dismissed' as const } : x)),
        }),
      replaceWorkout: (w) =>
        set({
          plan: get().plan.map((x) => (x.id === w.id ? w : x)),
          proposals: staleFor(get().proposals, [w.id]),
        }),
      skipWorkout: (id) => set({ plan: get().plan.map((x) => (x.id === id ? { ...x, status: 'skipped' } : x)) }),
      addCheckIn: (c) => set({ checkIns: [...get().checkIns.filter((x) => x.date !== c.date), c].slice(-60) }),

      startSession: (w) => {
        track('workout_started');
        set({
          session: {
            workoutId: w.id,
            startedAt: new Date().toISOString(),
            exercises: w.exercises.map((pe) => ({
              exerciseId: pe.exerciseId,
              target: pe,
              sets: Array.from({ length: pe.sets }, () => ({
                reps: pe.reps,
                seconds: pe.seconds,
                weightKg: pe.weightKg,
                done: false,
              })),
            })),
          },
        });
      },
      updateSession: (exercises) => {
        const s = get().session;
        if (s) set({ session: { ...s, exercises } });
      },
      cancelSession: () => set({ session: null }),

      finishWorkout: (log) => {
        const { plan, logs, profile } = get();
        const newLogs = [...logs, log];
        const today = todayStr();
        // Пересчитываем будущие тренировки с учётом результата (прогрессия)
        const newPlan = plan.map((w) => {
          if (w.id === log.planId) return { ...w, status: 'done' as const };
          // Свою тренировку пользователь собрал сам — автопрогрессия её не меняет
          if (w.status !== 'planned' || w.date <= today || !profile || w.source === 'custom') return w;
          const exercises = w.exercises.map((pe) => applyProgression(pe, profile, newLogs));
          return { ...w, exercises, estMinutes: estimateMinutes(exercises) };
        });
        track('workout_finished');
        // План изменился — старые предложения тренера к нему больше не подходят
        set({
          logs: newLogs,
          plan: newPlan,
          session: null,
          proposals: staleFor(
            get().proposals,
            plan.map((w) => w.id),
          ),
        });
      },

      importData: (d) => set({ ...d }),
      resetAll: () =>
        set({
          profile: null,
          plan: [],
          logs: [],
          checkIns: [],
          session: null,
          coachNote: null,
          chat: [],
          proposals: [],
          templates: [],
          techniqueNotes: {},
          profileUpdatedAt: null,
          templatesUpdatedAt: null,
        }),

      addChat: (...msgs) => set({ chat: [...get().chat, ...msgs].slice(-100) }),
      clearChat: () => set({ chat: [] }),
      // Новое предложение заменяет старое, ещё не рассмотренное
      addProposal: (p) =>
        set({
          proposals: [...get().proposals.map((x) => (x.status === 'pending' ? { ...x, status: 'dismissed' as const } : x)), p].slice(-20),
        }),
      applyProposal: (id) => {
        const p = get().proposals.find((x) => x.id === id);
        if (!p || p.status !== 'pending') return;
        // План успел измениться — не затираем новые изменения
        if (!isProposalFresh(get().plan, p)) {
          set({ proposals: get().proposals.map((x) => (x.id === id ? { ...x, status: 'stale' as const } : x)) });
          return;
        }
        track('ai_applied');
        set({
          plan: applyProposalToPlan(get().plan, p),
          proposals: get().proposals.map((x) => (x.id === id ? { ...x, status: 'applied' as const } : x)),
        });
      },
      dismissProposal: (id) =>
        set({
          proposals: get().proposals.map((x) => (x.id === id && x.status === 'pending' ? { ...x, status: 'dismissed' as const } : x)),
        }),

      saveTemplate: (t) => {
        const others = get().templates.filter((x) => x.id !== t.id);
        set({ templates: [...others, t].slice(-30), templatesUpdatedAt: new Date().toISOString() });
      },
      deleteTemplate: (id) => set({ templates: get().templates.filter((x) => x.id !== id), templatesUpdatedAt: new Date().toISOString() }),
      startTemplateToday: (templateId) => {
        const { templates, profile, plan } = get();
        const t = templates.find((x) => x.id === templateId);
        if (!t || !profile) return null;
        const w = templateToWorkout(t, todayStr(), profile, getExercise);
        set({ plan: [...plan, w] });
        return w.id;
      },
      scheduleTemplate: (templateId, date) => {
        const { templates, profile, plan } = get();
        const t = templates.find((x) => x.id === templateId);
        if (!t || !profile) return;
        const w = templateToWorkout(t, date, profile, getExercise);
        const replaced = plan.filter((x) => x.date === date && x.status === 'planned').map((x) => x.id);
        set({
          plan: [...plan.filter((x) => !replaced.includes(x.id)), w],
          proposals: staleFor(get().proposals, replaced),
        });
      },
      setTechniqueNote: (exerciseId, v) => {
        const notes = { ...get().techniqueNotes };
        if (v) notes[exerciseId] = v;
        else delete notes[exerciseId];
        set({ techniqueNotes: notes });
      },
      setLanguage: (lang) => {
        setLang(lang);
        set({ lang });
      },
      setTheme: (theme) => {
        setThemeMode(theme);
        set({ theme });
      },
      setReminders: (reminders) => set({ reminders }),
      setAnalytics: (analytics) => {
        setAnalyticsEnabled(analytics);
        set({ analytics });
      },
      markReminderShown: (day) => set({ reminderShownOn: day }),
      setPendingShare: (pendingShare) => set({ pendingShare }),
      applySync: (d) => set({ ...d }),
      applyVariantToWorkout: (workoutId, v) => {
        const { plan, session } = get();
        const w = plan.find((x) => x.id === workoutId);
        if (!w || !w.exercises.some((pe) => pe.exerciseId === v.exerciseId)) return false;
        const exercises = swapInExercises(w.exercises, v.exerciseId, v);
        const updated = { ...w, exercises, estMinutes: estimateMinutes(exercises) };
        let newSession = session;
        // Идёт тренировка — меняем упражнение и в ней (если по нему ещё не отмечено подходов)
        if (session && session.workoutId === workoutId) {
          newSession = {
            ...session,
            exercises: session.exercises.map((le) =>
              le.exerciseId === v.exerciseId && !le.sets.some((s) => s.done)
                ? {
                    exerciseId: v.prescription.exerciseId,
                    target: v.prescription,
                    sets: Array.from({ length: v.prescription.sets }, () => ({
                      reps: v.prescription.reps,
                      seconds: v.prescription.seconds,
                      weightKg: v.prescription.weightKg,
                      done: false,
                    })),
                  }
                : le,
            ),
          };
        }
        track('ai_applied');
        set({
          plan: plan.map((x) => (x.id === workoutId ? updated : x)),
          session: newSession,
          proposals: staleFor(get().proposals, [workoutId]),
        });
        return true;
      },
    }),
    {
      name: 'homefit-store-v1',
      storage: createJSONStorage(() => AsyncStorage),
      partialize: (s) => ({
        profile: s.profile,
        plan: s.plan,
        logs: s.logs,
        checkIns: s.checkIns,
        session: s.session,
        coachNote: s.coachNote,
        chat: s.chat,
        proposals: s.proposals,
        templates: s.templates,
        techniqueNotes: s.techniqueNotes,
        lang: s.lang,
        theme: s.theme,
        reminders: s.reminders,
        reminderShownOn: s.reminderShownOn,
        pendingShare: s.pendingShare,
        profileUpdatedAt: s.profileUpdatedAt,
        templatesUpdatedAt: s.templatesUpdatedAt,
        analytics: s.analytics,
      }),
      // Даже если хранилище недоступно (приватный режим браузера) — не зависаем на загрузке
      onRehydrateStorage: () => (state) => {
        // Язык ставим до первого показа экранов, чтобы не мигал русский текст
        setLang(state?.lang ?? detectLang());
        setThemeMode(state?.theme ?? 'system');
        setAnalyticsEnabled(state?.analytics ?? true);
        useAppStore.setState({ hydrated: true });
      },
    },
  ),
);

/** Предложения тренера, которые касаются изменённых тренировок, больше применять нельзя. */
function staleFor(proposals: PlanProposal[], workoutIds: string[]): PlanProposal[] {
  return proposals.map((p) =>
    p.status === 'pending' && p.changes.some((c) => workoutIds.includes(c.workoutId)) ? { ...p, status: 'stale' as const } : p,
  );
}

/** Новый план от тренера + свои тренировки, которые пользователь поставил на будущие дни. */
function keepCustom(oldPlan: PlannedWorkout[], newPlan: PlannedWorkout[]): PlannedWorkout[] {
  const today = todayStr();
  const custom = oldPlan.filter((w) => w.source === 'custom' && w.status === 'planned' && w.date >= today);
  if (!custom.length) return newPlan;
  const days = new Set(custom.map((w) => w.date));
  return [...newPlan.filter((w) => !days.has(w.date)), ...custom];
}
