import { VideoLink, withFallback } from '../../domain/coach';
import { getExercise } from '../../domain/exercises';
import { supabase } from '../supabase';
import { callCoach } from './client';

/** Видео с техникой для экрана упражнения. Без ИИ — только ссылка на поиск. */
export async function findVideos(exerciseId: string): Promise<VideoLink[]> {
  const name = getExercise(exerciseId)?.name ?? exerciseId;
  if (!supabase) return withFallback([], name);
  try {
    // Название сервер берёт из своего списка по id (нельзя подменить видео для всех)
    const res = await callCoach<{ videos?: VideoLink[] }>({ action: 'videos', exerciseId });
    return withFallback(res.videos, name);
  } catch {
    return withFallback([], name);
  }
}
