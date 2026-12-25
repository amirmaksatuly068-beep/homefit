/**
 * What happens after a sign-in by email (code typed in the app, or the link from the email opened on the site):
 * this device's data and the account's data are merged; if the profile came from the account, the plan is rebuilt for it.
 */
import { useAppStore } from '../store/useAppStore';
import { generatePlan } from './ai';
import { syncNow } from './sync';

let inflight: Promise<boolean> | null = null;
let lastDone: { user: string; at: number } | null = null;

/** Merges data with the account. Several calls at once (or within a minute for the same user) do the work once. */
export function completeSignIn(userId: string): Promise<boolean> {
  if (inflight) return inflight;
  if (lastDone && lastDone.user === userId && Date.now() - lastDone.at < 60_000) return Promise.resolve(true);
  inflight = (async () => {
    const r = await syncNow();
    if (!r) return false;
    const { profile, logs, setPlan } = useAppStore.getState();
    if (r.profileFromCloud && profile) {
      const res = await generatePlan(profile, logs);
      setPlan(res.plan, res.note);
    }
    lastDone = { user: userId, at: Date.now() };
    return true;
  })().finally(() => {
    inflight = null;
  });
  return inflight;
}
