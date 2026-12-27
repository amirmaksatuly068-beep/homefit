// Видео с техникой на YouTube.
import { LIMITS, YOUTUBE_API_KEY } from './env.ts';
import { type Lang, type Video, isCacheFresh, parseYoutubeItems } from './logic.ts';
import { type Admin, takeQuota } from './store.ts';

const VIDEO_CACHE_DAYS = 30;

/**
 * Ищет видео с техникой на YouTube. Результат кэшируется в таблице video_cache на 30 дней,
 * чтобы не тратить бесплатный лимит YouTube API (~100 поисков в сутки).
 * Без ключа или при ошибке возвращает [] — приложение покажет ссылку на поиск YouTube.
 * cacheOnly — нагрузочный тест: читаем кэш, но в YouTube не ходим.
 */
export async function findVideos(
  admin: Admin,
  userId: string,
  key: string,
  query: string,
  lang: Lang = 'ru',
  cacheOnly = false,
): Promise<Video[]> {
  const cacheKey = key.slice(0, 100);
  const { data: cached } = await admin.from('video_cache').select('videos, updated_at').eq('key', cacheKey).maybeSingle();
  if (cached && isCacheFresh(cached.updated_at, Date.now(), VIDEO_CACHE_DAYS)) return cached.videos as Video[];
  if (!YOUTUBE_API_KEY || cacheOnly) return [];
  // Квота YouTube общая на весь проект: ограничиваем поиски в сутки (всего и на человека)
  if ((await takeQuota(admin, userId, 'yt', LIMITS.userYoutube, LIMITS.projectYoutube)) !== 'ok') return [];
  const params = new URLSearchParams({
    part: 'snippet',
    type: 'video',
    maxResults: '3',
    videoEmbeddable: 'true',
    safeSearch: 'strict',
    relevanceLanguage: lang,
    q: query.slice(0, 120),
    key: YOUTUBE_API_KEY,
  });
  try {
    const res = await fetch(`https://www.googleapis.com/youtube/v3/search?${params}`);
    if (!res.ok) {
      console.warn('YouTube', res.status, (await res.text()).slice(0, 300));
      return [];
    }
    const videos = parseYoutubeItems(await res.json());
    if (videos.length) await admin.from('video_cache').upsert({ key: cacheKey, videos, updated_at: new Date().toISOString() });
    return videos;
  } catch (e) {
    console.warn('YouTube failed', e);
    return [];
  }
}
