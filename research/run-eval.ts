/**
 * Asks the real AI coach (Edge Function `ai-coach`, research mode) to answer the 60 scenarios with each model
 * and appends the answers to research/results/raw.jsonl. Resumable: answers already saved are skipped, so the
 * study can run in portions over several days (the free Gemini quota is per day and shared with real users).
 *
 * Started by the control panel («Исследование ИИ» → «Запустить порцию»). Needs env:
 *   SUPABASE_URL, SUPABASE_KEY (public key), SUPABASE_TOKEN (any signed-in session), EVAL_SECRET.
 * Options: --limit 60  --delay 4000  --models a,b  --actions plan,adapt,technique  --retry-failed
 */
import { appendFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { adaptRequest, planRequest, techniqueRequest } from '../src/domain/aiPayload';
import { Action, ACTIONS, RunRecord } from './evaluate';
import { draftsFor, Scenario } from './scenarios';

export const MODELS = ['gemini-3.5-flash-lite', 'gemini-3.5-flash'];
export const RESULTS_DIR = join(__dirname, 'results');
export const RAW_FILE = join(RESULTS_DIR, 'raw.jsonl');

export function readRecords(file = RAW_FILE): RunRecord[] {
  if (!existsSync(file)) return [];
  const byKey = new Map<string, RunRecord>();
  for (const line of readFileSync(file, 'utf8').split('\n')) {
    if (!line.trim()) continue;
    try {
      const r = JSON.parse(line) as RunRecord;
      byKey.set(r.key, r); // a later line (retry) replaces an earlier one
    } catch {
      /* a half-written last line after a crash */
    }
  }
  return [...byKey.values()];
}

export function requestFor(s: Scenario, action: Action) {
  const { week, today, todayDraft } = draftsFor(s);
  if (action === 'plan') return planRequest(s.profile, s.logs, week);
  if (action === 'adapt') return adaptRequest(today, todayDraft, s.checkIn, s.profile, s.logs);
  const t = s.technique;
  return techniqueRequest(t.exerciseId, t.reasons, t.note, s.checkIn.painAreas, s.profile, s.logs);
}

const arg = (name: string, def: string) => {
  const i = process.argv.indexOf(`--${name}`);
  return i > 0 && process.argv[i + 1] ? process.argv[i + 1] : def;
};
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

async function main() {
  const url = process.env.SUPABASE_URL;
  const key = process.env.SUPABASE_KEY;
  const token = process.env.SUPABASE_TOKEN;
  const secret = process.env.EVAL_SECRET;
  if (!url || !key || !token || !secret) {
    console.error('Missing SUPABASE_URL / SUPABASE_KEY / SUPABASE_TOKEN / EVAL_SECRET');
    process.exit(2);
  }
  const limit = Number(arg('limit', '60'));
  const delay = Number(arg('delay', '4000'));
  const models = arg('models', MODELS.join(',')).split(',');
  const actions = arg('actions', ACTIONS.join(',')).split(',') as Action[];
  const retryFailed = process.argv.includes('--retry-failed');
  const scenarios: Scenario[] = JSON.parse(readFileSync(join(__dirname, 'scenarios.json'), 'utf8'));

  mkdirSync(RESULTS_DIR, { recursive: true });
  const done = new Map(readRecords().map((r) => [r.key, r]));
  // Interleaved order (scenario → action → model), so a partial run is still a fair comparison
  const todo: { s: Scenario; action: Action; model: string; key: string }[] = [];
  for (const s of scenarios)
    for (const action of actions)
      for (const model of models) {
        const key = `${s.id}|${action}|${model}`;
        const prev = done.get(key);
        if (!prev || (retryFailed && !prev.ok)) todo.push({ s, action, model, key });
      }
  const total = scenarios.length * actions.length * models.length;
  console.log(`Saved answers: ${total - todo.length} of ${total}. This portion: up to ${Math.min(limit, todo.length)}.`);

  let n = 0;
  let stop = '';
  let busyInRow = 0;
  /** Models whose Gemini limit is used up: their questions wait for a later portion. */
  const limited = new Set<string>();
  let skipped = 0;
  for (const item of todo) {
    if (n >= limit) break;
    const body = { ...requestFor(item.s, item.action), lang: item.s.lang, evalModel: item.model };
    let rec: RunRecord | null = null;
    let busy = false;
    let limitHits = 0;
    let netFails = 0;
    if (limited.has(item.model)) continue;
    for (let attempt = 0; attempt < 3 && !rec && !stop; attempt++) {
      if (attempt) await sleep(10000 * attempt);
      let status = 0;
      let data: Record<string, unknown> = {};
      try {
        const res = await fetch(`${url}/functions/v1/ai-coach`, {
          method: 'POST',
          headers: { apikey: key, Authorization: `Bearer ${token}`, 'x-homefit-eval': secret, 'Content-Type': 'application/json' },
          body: JSON.stringify(body),
          signal: AbortSignal.timeout(120000),
        });
        status = res.status;
        data = (await res.json().catch(() => ({}))) as Record<string, unknown>;
      } catch (e) {
        // Our own connection dropped (it happens on this network): wait and ask again, up to 6 times
        console.log(`  network problem (${(e as Error).name}), retrying…`);
        if (++netFails < 6) attempt--;
        await sleep(5000);
        continue;
      }
      const ev = (data.eval ?? {}) as Record<string, unknown>;
      const detail = String(ev.detail ?? data.error ?? '');
      if (status === 401) stop = 'The server did not accept the research key: press «Подготовить» in the panel again.';
      else if (status === 200) {
        const { eval: _e, ...server } = data;
        rec = {
          key: item.key,
          scenarioId: item.s.id,
          action: item.action,
          model: String(ev.model || item.model),
          ok: true,
          status,
          latencyMs: Number(ev.latencyMs) || 0,
          usage: ev.usage as RunRecord['usage'],
          raw: ev.raw,
          server,
          at: new Date().toISOString(),
        };
      } else if (/ 429|RESOURCE_EXHAUSTED|quota/i.test(detail)) {
        // 429 is either "too many per minute" (wait a minute) or the daily limit (pause this model)
        if (++limitHits === 1) {
          console.log(`  ${item.model}: Gemini limit, waiting a minute…`);
          await sleep(65000);
          attempt--;
        } else {
          limited.add(item.model);
          console.log(`  ${item.model}: limit for today used up, continuing with the other model`);
          if (models.every((m) => limited.has(m)))
            stop = 'Gemini daily quota is used up for every model. Run the next portion tomorrow: saved answers are kept.';
        }
        if (limited.has(item.model)) break;
      } else if (status === 502 && /503|504|timeout|network|unavailable/i.test(detail)) {
        // Google's servers are overloaded: not the model's mistake, so it is logged apart and asked again later
        appendFileSync(
          join(RESULTS_DIR, 'busy.jsonl'),
          JSON.stringify({ key: item.key, detail: detail.slice(0, 120), at: new Date().toISOString() }) + '\n',
        );
        busy = true;
        if (attempt < 2) console.log(`  ${item.model} busy (${detail.slice(0, 60)}), retrying…`);
      } else {
        busy = false;
        // The model failed for good (invalid JSON, empty answer…): that is data too (reliability)
        rec = {
          key: item.key,
          scenarioId: item.s.id,
          action: item.action,
          model: item.model,
          ok: false,
          status,
          latencyMs: Number(ev.latencyMs) || 0,
          error: detail.slice(0, 200) || `HTTP ${status}`,
          at: new Date().toISOString(),
        };
      }
    }
    if (stop) break;
    if (!rec && limited.has(item.model)) continue;
    if (!rec && busy) {
      // Skipped for now (asked again in a later portion); several in a row means Google is overloaded: stop
      skipped++;
      console.log(`  skipped for now: ${item.key} (Gemini busy)`);
      if (++busyInRow >= 4) {
        stop = 'Gemini is overloaded right now (busy). Saved answers are kept; run the next portion later.';
        break;
      }
      continue;
    }
    busyInRow = 0;
    if (!rec) {
      stop = 'No connection to the server. Saved answers are kept; try again later.';
      break;
    }
    appendFileSync(RAW_FILE, JSON.stringify(rec) + '\n');
    n++;
    console.log(
      `PROGRESS ${total - todo.length + n}/${total} ${item.key} ${rec.ok ? `ok ${(rec.latencyMs / 1000).toFixed(1)} s` : `failed: ${rec.error}`}`,
    );
    await sleep(delay);
  }
  writeFileSync(
    join(RESULTS_DIR, 'progress.json'),
    JSON.stringify({ done: total - todo.length + n, total, at: new Date().toISOString() }) + '\n',
  );
  if (!stop && limited.size)
    stop = `Gemini daily quota is used up for ${[...limited].join(', ')}. Run the next portion tomorrow: saved answers are kept.`;
  if (stop) console.log(`STOP ${stop}`);
  console.log(`DONE ${n} new answers (${skipped} skipped while Gemini was busy); ${total - todo.length + n} of ${total} saved.`);
}

if (require.main === module) {
  main().catch((e) => {
    console.error(e);
    process.exit(1);
  });
}
