import { Category, Difficulty, EquipmentType, Goal, HealthArea, Level, Muscle } from '../domain/types';

export const LEVEL_LABEL: Record<Level, string> = {
  beginner: 'Новичок',
  intermediate: 'Средний',
  advanced: 'Профи',
};

export const LEVEL_HINT: Record<Level, string> = {
  beginner: 'Тренируюсь меньше полугода или начинаю с нуля',
  intermediate: 'Регулярно тренируюсь, подтягиваюсь 5+ раз',
  advanced: 'Много лет опыта, работаю с весом и элементами',
};

export const GOAL_LABEL: Record<Goal, string> = {
  strength: 'Сила',
  muscle: 'Мышечная масса',
  endurance: 'Выносливость',
  fatloss: 'Похудение / рельеф',
  skills: 'Элементы street workout',
};

export const EQUIPMENT_LABEL: Record<EquipmentType, string> = {
  kettlebell: 'Гиря',
  dumbbell: 'Гантели',
  pullup_bar: 'Турник',
  dip_bars: 'Брусья',
  bodyweight: 'Свой вес',
};

export const CATEGORY_LABEL: Record<Category, string> = {
  push: 'Жим',
  pull: 'Тяга',
  legs: 'Ноги',
  core: 'Кор / пресс',
  full: 'Всё тело',
  skill: 'Элементы',
};

export const MUSCLE_LABEL: Record<Muscle, string> = {
  chest: 'грудь',
  back: 'спина',
  shoulders: 'плечи',
  biceps: 'бицепс',
  triceps: 'трицепс',
  forearms: 'предплечья',
  core: 'кор',
  glutes: 'ягодицы',
  quads: 'квадрицепс',
  hamstrings: 'бицепс бедра',
  calves: 'икры',
  full_body: 'всё тело',
};

export const HEALTH_LABEL: Record<HealthArea, string> = {
  knee: 'Колени',
  lower_back: 'Поясница',
  shoulder: 'Плечи',
  elbow: 'Локти',
  wrist: 'Запястья',
  neck: 'Шея',
  hip: 'Тазобедренный',
  ankle: 'Голеностоп',
  heart: 'Сердце',
  hypertension: 'Давление',
};

export const PAIN_AREAS: HealthArea[] = ['knee', 'lower_back', 'shoulder', 'elbow', 'wrist', 'neck', 'hip', 'ankle'];

export const DIFFICULTY_LABEL: Record<Difficulty, string> = {
  easy: 'Легко',
  ok: 'Нормально',
  hard: 'Тяжело',
  too_hard: 'Слишком тяжело',
};
