export type Level = 'beginner' | 'intermediate' | 'advanced';

export type Goal = 'strength' | 'muscle' | 'endurance' | 'fatloss' | 'skills';

export type EquipmentType = 'kettlebell' | 'dumbbell' | 'pullup_bar' | 'dip_bars' | 'bodyweight';

export type Muscle =
  'chest' | 'back' | 'shoulders' | 'biceps' | 'triceps' | 'forearms' | 'core' | 'glutes' | 'quads' | 'hamstrings' | 'calves' | 'full_body';

/** Зоны ограничений по здоровью. Используются для фильтрации упражнений. */
export type HealthArea = 'knee' | 'lower_back' | 'shoulder' | 'elbow' | 'wrist' | 'neck' | 'hip' | 'ankle' | 'heart' | 'hypertension';

export type Category = 'push' | 'pull' | 'legs' | 'core' | 'full' | 'skill';

export interface Exercise {
  id: string;
  name: string;
  equipment: EquipmentType;
  category: Category;
  muscles: Muscle[];
  level: Level;
  mode: 'reps' | 'time';
  /** Ограничения, при которых упражнение не назначается. */
  contraindications: HealthArea[];
  /** Секунд на одно повторение (для оценки длительности). */
  secPerRep?: number;
  description: string;
  steps: string[];
  tips?: string[];
  easier?: string;
  harder?: string;
}

export interface UserEquipment {
  kettlebells: number[];
  dumbbells: number[];
  pullupBar: boolean;
  dipBars: boolean;
}

export interface Profile {
  name: string;
  level: Level;
  goals: Goal[];
  age: number | null;
  weightKg: number | null;
  heightCm: number | null;
  daysPerWeek: number;
  minutesPerSession: number;
  equipment: UserEquipment;
  healthAreas: HealthArea[];
  healthNotes: string;
  test: { pullups: number; pushups: number; squats: number };
  createdAt: string;
}

export interface PlannedExercise {
  exerciseId: string;
  sets: number;
  reps?: number;
  seconds?: number;
  weightKg?: number;
  restSec: number;
  note?: string;
}

export type WorkoutStatus = 'planned' | 'done' | 'skipped';

export interface PlannedWorkout {
  id: string;
  /** YYYY-MM-DD */
  date: string;
  title: string;
  focus: Category[];
  warmup: string[];
  exercises: PlannedExercise[];
  estMinutes: number;
  /** custom — тренировка, которую пользователь собрал сам (тренер её не перестраивает). */
  source: 'ai' | 'rules' | 'custom';
  /** Для своих тренировок — из какого сохранённого шаблона. */
  templateId?: string;
  explanation?: string;
  status: WorkoutStatus;
  adapted?: boolean;
  recovery?: boolean;
}

export interface CheckIn {
  date: string;
  sleep: number; // 1-5
  energy: number; // 1-5
  stress: number; // 1-5 (5 = сильный стресс)
  soreness: number; // 0-10
  painAreas: HealthArea[];
  painLevel: number; // 0-10
  minutesAvailable: number;
  note: string;
}

export interface LoggedSet {
  reps?: number;
  seconds?: number;
  weightKg?: number;
  done: boolean;
}

export interface LoggedExercise {
  exerciseId: string;
  target: PlannedExercise;
  sets: LoggedSet[];
}

/** Своя тренировка, собранная пользователем в конструкторе. */
export interface CustomTemplate {
  id: string;
  title: string;
  exercises: PlannedExercise[];
  warmup: string[];
  createdAt: string;
  updatedAt: string;
}

export type Difficulty = 'easy' | 'ok' | 'hard' | 'too_hard';

export interface WorkoutLog {
  id: string;
  planId: string;
  date: string;
  title: string;
  startedAt: string;
  finishedAt: string;
  durationMin: number;
  exercises: LoggedExercise[];
  rpe: number;
  difficulty: Difficulty;
  failedExerciseIds: string[];
  comment: string;
  volumeKg: number;
  totalReps: number;
}
