import { json } from '../http.ts';
import type { Admin } from '../store.ts';

/**
 * Удаление аккаунта: пользователь удаляет сам себя. Анкета, тренировки и журнал ИИ
 * удаляются каскадом (on delete cascade). Нужно явное подтверждение в запросе.
 */
// deno-lint-ignore no-explicit-any
export async function deleteAccount(admin: Admin, userId: string, body: Record<string, any>): Promise<Response> {
  if (body.confirm !== 'DELETE') return json({ error: 'confirm required' }, 400);
  const { error } = await admin.auth.admin.deleteUser(userId);
  if (error) {
    console.warn('delete_account failed', error.message);
    return json({ error: 'delete_failed' }, 500);
  }
  return json({ deleted: true });
}
