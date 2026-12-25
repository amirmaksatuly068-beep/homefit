import 'react-native-url-polyfill/auto';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { createClient, SupabaseClient } from '@supabase/supabase-js';
import { setMonitoringUser } from './monitoring';

const url = process.env.EXPO_PUBLIC_SUPABASE_URL;
const anonKey = process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY;

/**
 * Если ключи Supabase не заданы (.env), приложение работает полностью офлайн:
 * данные хранятся на телефоне, план строится правилами без ИИ.
 */
export const supabase: SupabaseClient | null =
  url && anonKey
    ? createClient(url, anonKey, {
        auth: {
          storage: AsyncStorage,
          autoRefreshToken: true,
          persistSession: true,
          detectSessionInUrl: false,
        },
      })
    : null;

export const cloudEnabled = supabase != null;

/** Гарантирует сессию: если пользователь не вошёл — анонимный вход (нужно включить в Supabase). */
export async function ensureSession(): Promise<string | null> {
  if (!supabase) return null;
  const { data } = await supabase.auth.getSession();
  if (data.session) return track(data.session.user.id);
  const { data: anon, error } = await supabase.auth.signInAnonymously();
  if (error) return null;
  return track(anon.user?.id ?? null);
}

/** Ошибки в Sentry привязываются только к анонимному id (без почты и имени). */
function track(id: string | null): string | null {
  void setMonitoringUser(id).catch(() => {});
  return id;
}
