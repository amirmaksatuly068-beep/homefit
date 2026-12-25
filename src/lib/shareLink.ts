/** Sharing a custom workout as a link: the phone's share sheet, or copy to clipboard in a desktop browser. */
import { Platform, Share } from 'react-native';
import { shareUrl } from '../domain/share';
import { CustomTemplate } from '../domain/types';
import { t } from '../i18n/core';
import { notify } from './dialog';

const SITE = process.env.EXPO_PUBLIC_SITE_URL ?? 'https://homefit-ai-coach.netlify.app';

export function workoutLink(tpl: Pick<CustomTemplate, 'title' | 'exercises'>): string {
  const origin = Platform.OS === 'web' && typeof window !== 'undefined' ? window.location.origin : SITE;
  return shareUrl(origin, tpl);
}

export async function shareWorkout(tpl: Pick<CustomTemplate, 'title' | 'exercises'>): Promise<void> {
  const url = workoutLink(tpl);
  const text = t('share.message', { title: tpl.title });
  try {
    if (Platform.OS !== 'web') {
      await Share.share({ message: `${text}\n${url}` });
      return;
    }
    if (typeof navigator.share === 'function' && /android|iphone|ipad/i.test(navigator.userAgent)) {
      await navigator.share({ title: tpl.title, text, url });
      return;
    }
    await navigator.clipboard.writeText(url);
    notify(t('share.copiedTitle'), t('share.copiedText'));
  } catch (e) {
    // The person closed the share sheet: not an error
    if ((e as Error)?.name === 'AbortError') return;
    notify(t('share.copyFailTitle'), url);
  }
}
