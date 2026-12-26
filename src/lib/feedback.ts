/** Sends in-app feedback to the app_feedback table (Row Level Security: each user sees only their own). */
import Constants from 'expo-constants';
import { Platform } from 'react-native';
import { FeedbackInput, normalizeFeedback } from '../domain/feedback';
import { getLang } from '../i18n/lang';
import { track } from './analytics';
import { ensureSession, supabase } from './supabase';

export type SendResult = 'sent' | 'invalid' | 'offline' | 'limit' | 'failed';

export async function sendFeedback(input: FeedbackInput): Promise<SendResult> {
  const row = normalizeFeedback(input, { lang: getLang(), platform: Platform.OS, version: Constants.expoConfig?.version ?? '1.0.0' });
  if (!row) return 'invalid';
  if (!supabase) return 'offline';
  try {
    const userId = await ensureSession();
    if (!userId) return 'offline';
    const { error } = await supabase.from('app_feedback').insert({ ...row, user_id: userId });
    if (error) return /feedback_limit/.test(error.message ?? '') ? 'limit' : 'failed';
    track('feedback_sent');
    return 'sent';
  } catch {
    return 'offline';
  }
}
