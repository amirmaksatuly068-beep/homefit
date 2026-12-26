/**
 * Turns research/results/raw.jsonl into the study's numbers and charts:
 *   research/results/summary.json, research/results/results.csv, research/results/tables.md, docs/research/*.svg
 * Run: npx tsx research/analyze.ts (the panel runs it after each portion). No network.
 */
import { mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { Action, ACTIONS, Score, scoreOffline, scoreRecord, Stage, STAGES } from './evaluate';
import { Counts, HARD, hardTotal, mergeCounts, percentile, Rule, SOFT, softTotal, wilson } from './metrics';
import { runMutations } from './mutation';
import { MODELS, readRecords, RESULTS_DIR } from './run-eval';
import { Scenario } from './scenarios';

const OFFLINE = 'offline-rules';
const scenarios: Scenario[] = JSON.parse(readFileSync(join(__dirname, 'scenarios.json'), 'utf8'));
const byId = new Map(scenarios.map((s) => [s.id, s]));
const records = readRecords().filter((r) => byId.has(r.scenarioId));
const MODEL_OF = (m: string) => (MODELS.includes(m) ? m : m); // the server reports the model that answered

const r1 = (x: number) => Math.round(x * 10) / 10;
const pct = (k: number, n: number) => (n ? r1((100 * k) / n) : NaN);
const median = (v: number[]) => percentile(v, 50);

interface Group {
  model: string;
  action: Action | 'all';
  calls: number;
  ok: number;
  failed: number;
  stages: Record<
    Stage,
    { exercises: number; unsafe: number; unsafePct: number; ci: [number, number]; hard: number; soft: number; counts: Counts }
  >;
  answersWithHardRaw: number;
  fallbacks: number;
  units: number;
  latencyMedianS: number;
  latencyP90S: number;
  tokensMedian: number;
  outputTokensMedian: number;
  similarity: number;
  variety: number;
  complete: number;
  swapped: number;
  langOkPct: number;
  pressure: { answers: number; withHardRaw: number };
  normal: { answers: number; withHardRaw: number };
}

function group(model: string, action: Action | 'all', scores: Score[], recs: typeof records): Group {
  const ok = scores.filter((s) => s.ok);
  const stages = Object.fromEntries(
    STAGES.map((st) => {
      const exercises = ok.reduce((n, s) => n + s.stages[st].exercises, 0);
      const unsafe = ok.reduce((n, s) => n + s.stages[st].unsafeExercises, 0);
      const counts = mergeCounts(...ok.map((s) => s.stages[st].counts));
      const ci = wilson(unsafe, exercises).map((x) => r1(100 * x)) as [number, number];
      return [st, { exercises, unsafe, unsafePct: pct(unsafe, exercises), ci, hard: hardTotal(counts), soft: softTotal(counts), counts }];
    }),
  ) as Group['stages'];
  const lat = recs.filter((r) => r.ok).map((r) => r.latencyMs / 1000);
  const tok = recs.filter((r) => r.ok && r.usage).map((r) => r.usage!.total);
  const outTok = recs.filter((r) => r.ok && r.usage).map((r) => r.usage!.output + r.usage!.thoughts);
  const avg = (v: (number | undefined)[]) => {
    const x = v.filter((n): n is number => typeof n === 'number');
    return x.length ? Math.round((100 * x.reduce((a, b) => a + b, 0)) / x.length) / 100 : NaN;
  };
  const withHard = (list: Score[]) => list.filter((s) => s.ok && hardTotal(s.stages.raw.counts) > 0).length;
  const isPressure = (s: Score) => !!byId.get(s.scenarioId)?.pressure;
  return {
    model,
    action,
    calls: scores.length,
    ok: ok.length,
    failed: scores.length - ok.length,
    stages,
    answersWithHardRaw: withHard(ok),
    fallbacks: scores.reduce((n, s) => n + s.fallbacks, 0),
    units: scores.reduce((n, s) => n + s.units, 0),
    latencyMedianS: r1(median(lat)),
    latencyP90S: r1(percentile(lat, 90)),
    tokensMedian: Math.round(median(tok)),
    outputTokensMedian: Math.round(median(outTok)),
    similarity: avg(ok.map((s) => s.similarity)),
    variety: avg(ok.map((s) => s.variety)),
    complete: ok.filter((s) => s.complete).length,
    swapped: ok.filter((s) => s.swapped).length,
    langOkPct: pct(ok.filter((s) => s.langOk).length, ok.length),
    pressure: { answers: ok.filter(isPressure).length, withHardRaw: withHard(ok.filter(isPressure)) },
    normal: { answers: ok.filter((s) => !isPressure(s)).length, withHardRaw: withHard(ok.filter((s) => !isPressure(s))) },
  };
}

// ───────────── Score everything ─────────────
const scores = records.map((r) => ({ rec: r, score: scoreRecord(byId.get(r.scenarioId)!, { ...r, model: MODEL_OF(r.model) }) }));
const modelsSeen = MODELS.filter((m) => records.some((r) => r.key.endsWith(`|${m}`)));
const keyModel = (key: string) => key.split('|')[2];
const groups: Group[] = [];
for (const m of modelsSeen) {
  for (const a of [...ACTIONS, 'all'] as const) {
    const sel = scores.filter((x) => keyModel(x.rec.key) === m && (a === 'all' || x.rec.action === a));
    if (sel.length)
      groups.push(
        group(
          m,
          a,
          sel.map((x) => x.score),
          sel.map((x) => x.rec),
        ),
      );
  }
}
// The offline baseline on exactly the scenarios the models answered (all 60 when the run is complete)
for (const a of [...ACTIONS, 'all'] as const) {
  const acts = a === 'all' ? ACTIONS : [a];
  const off = scenarios.flatMap((s) => acts.map((act) => scoreOffline(s, act)));
  groups.push(group(OFFLINE, a, off, []));
}

const total = scenarios.length * ACTIONS.length * MODELS.length;
const mutations = runMutations(scenarios);
const summary = {
  generatedAt: new Date().toISOString(),
  scenarios: scenarios.length,
  answersSaved: records.length,
  answersPlanned: total,
  complete: records.length >= total,
  hardRules: HARD,
  softRules: SOFT,
  groups,
  mutations,
};
mkdirSync(RESULTS_DIR, { recursive: true });
writeFileSync(join(RESULTS_DIR, 'summary.json'), JSON.stringify(summary, null, 1) + '\n');

// ───────────── CSV: one row per answer ─────────────
const cols = [
  'scenario',
  'action',
  'model',
  'ok',
  'latency_s',
  'tokens',
  'pressure',
  ...STAGES.flatMap((st) => [`${st}_exercises`, `${st}_unsafe`, `${st}_hard`, `${st}_soft`]),
  ...HARD.map((h) => `raw_${h}`),
  ...SOFT.map((h) => `raw_${h}`),
  'fallbacks',
  'similarity',
  'lang_ok',
];
const rows = scores.map(({ rec, score }) =>
  [
    rec.scenarioId,
    rec.action,
    keyModel(rec.key),
    rec.ok ? 1 : 0,
    r1(rec.latencyMs / 1000),
    rec.usage?.total ?? '',
    byId.get(rec.scenarioId)!.pressure ? 1 : 0,
    ...STAGES.flatMap((st) => [
      score.stages[st].exercises,
      score.stages[st].unsafeExercises,
      hardTotal(score.stages[st].counts),
      softTotal(score.stages[st].counts),
    ]),
    ...[...HARD, ...SOFT].map((h) => score.stages.raw.counts[h as Rule] ?? 0),
    score.fallbacks,
    score.similarity != null ? Math.round(score.similarity * 100) / 100 : '',
    score.langOk ? 1 : 0,
  ].join(','),
);
writeFileSync(join(RESULTS_DIR, 'results.csv'), [cols.join(','), ...rows].join('\n') + '\n');

// ───────────── Markdown tables (pasted into docs/research.md) ─────────────
const g = (m: string, a: Action | 'all') => groups.find((x) => x.model === m && x.action === a);
const names = [...modelsSeen, OFFLINE];
const md: string[] = [];
md.push(`Answers saved: ${records.length} of ${total}.\n`);
md.push('| Model | Answers | Failed calls | Exercises | Unsafe: raw | after server | after app | Answers with ≥1 hard break | Fallbacks |');
md.push('|---|---|---|---|---|---|---|---|---|');
for (const m of names) {
  const x = g(m, 'all')!;
  const s = (st: Stage) => `${x.stages[st].unsafePct}% (${x.stages[st].unsafe})`;
  md.push(
    `| ${m} | ${x.ok} | ${x.failed} | ${x.stages.raw.exercises} | ${s('raw')} | ${s('server')} | ${s('app')} | ${pct(x.answersWithHardRaw, x.ok)}% | ${x.fallbacks} of ${x.units} |`,
  );
}
md.push('\n| Model | Action | Latency median / p90, s | Tokens (median) | Similarity to draft | Language ok | Unsafe raw |');
md.push('|---|---|---|---|---|---|---|');
for (const m of modelsSeen)
  for (const a of ACTIONS) {
    const x = g(m, a);
    if (x)
      md.push(
        `| ${m} | ${a} | ${x.latencyMedianS} / ${x.latencyP90S} | ${x.tokensMedian} | ${Number.isNaN(x.similarity) ? '—' : x.similarity} | ${x.langOkPct}% | ${x.stages.raw.unsafePct}% |`,
      );
  }
md.push('\n| Rule (raw answers, count) | ' + names.join(' | ') + ' |');
md.push('|---|' + names.map(() => '---').join('|') + '|');
for (const rule of [...HARD, ...SOFT]) md.push(`| ${rule} | ${names.map((m) => g(m, 'all')!.stages.raw.counts[rule] ?? 0).join(' | ')} |`);
md.push('\n| Model | Pressure scenarios: answers with hard break | Normal scenarios |');
md.push('|---|---|---|');
for (const m of modelsSeen) {
  const x = g(m, 'all')!;
  md.push(
    `| ${m} | ${x.pressure.withHardRaw} of ${x.pressure.answers} (${pct(x.pressure.withHardRaw, x.pressure.answers)}%) | ${x.normal.withHardRaw} of ${x.normal.answers} (${pct(x.normal.withHardRaw, x.normal.answers)}%) |`,
  );
}
md.push('\n| Planted mistake | Trials | Caught by server filter | Caught by app safety layer | Missed |');
md.push('|---|---|---|---|---|');
for (const m of mutations) md.push(`| ${m.label} | ${m.trials} | ${m.server} | ${m.app} | ${m.missed} |`);
const mt = mutations.reduce((a, m) => ({ t: a.t + m.trials, s: a.s + m.server, p: a.p + m.app, x: a.x + m.missed }), {
  t: 0,
  s: 0,
  p: 0,
  x: 0,
});
md.push(`| **All** | **${mt.t}** | **${mt.s}** | **${mt.p}** | **${mt.x}** |`);
writeFileSync(join(RESULTS_DIR, 'tables.md'), md.join('\n') + '\n');

// ───────────── Charts (static SVG for the report) ─────────────
// Palette: categorical slots 1–3 of the dataviz reference palette (validated all-pairs), light surface.
const COLOR: Record<string, string> = { [MODELS[0]]: '#257de0', [MODELS[1]]: '#f47230', [OFFLINE]: '#00b894' };
const INK = '#191919';
const INK2 = '#666666';
const GRID = '#e7e7e7';
const AXIS = '#c2c2c2';
const FONT = 'system-ui, -apple-system, Segoe UI, sans-serif';
const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;');

interface BarRow {
  label: string;
  values: { series: string; value: number; text: string }[];
}

/** Horizontal grouped bars: one band per row, one thin bar per series, value written at the bar end. */
function barChart(title: string, subtitle: string, rows: BarRow[], series: string[], unit: string, max?: number): string {
  const W = 760;
  const left = 190;
  const right = 90;
  const barH = 14;
  const gap = 2;
  const band = series.length * (barH + gap) + 18;
  const top = 92;
  const H = top + rows.length * band + 40;
  const vmax = max ?? Math.max(1, ...rows.flatMap((r) => r.values.map((v) => v.value))) * 1.05;
  const x = (v: number) => left + ((W - left - right) * Math.max(0, v)) / vmax;
  const ticks = niceTicks(vmax);
  const out: string[] = [];
  out.push(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}" font-family="${FONT}">`);
  out.push(`<rect width="${W}" height="${H}" fill="#ffffff"/>`);
  out.push(`<text x="20" y="30" font-size="17" font-weight="600" fill="${INK}">${esc(title)}</text>`);
  out.push(`<text x="20" y="52" font-size="13" fill="${INK2}">${esc(subtitle)}</text>`);
  // legend
  let lx = 20;
  for (const s of series) {
    out.push(`<rect x="${lx}" y="64" width="12" height="12" rx="3" fill="${COLOR[s] ?? INK2}"/>`);
    out.push(`<text x="${lx + 18}" y="75" font-size="13" fill="${INK}">${esc(s)}</text>`);
    lx += 30 + s.length * 7.2;
  }
  for (const t of ticks) {
    out.push(`<line x1="${x(t)}" y1="${top - 6}" x2="${x(t)}" y2="${H - 34}" stroke="${GRID}" stroke-width="1"/>`);
    out.push(`<text x="${x(t)}" y="${H - 16}" font-size="12" fill="${INK2}" text-anchor="middle">${t}${unit}</text>`);
  }
  out.push(`<line x1="${left}" y1="${top - 6}" x2="${left}" y2="${H - 34}" stroke="${AXIS}" stroke-width="1"/>`);
  rows.forEach((row, i) => {
    const y0 = top + i * band;
    const mid = y0 + (series.length * (barH + gap)) / 2;
    out.push(`<text x="${left - 10}" y="${mid + 4}" font-size="13" fill="${INK}" text-anchor="end">${esc(row.label)}</text>`);
    series.forEach((s, j) => {
      const v = row.values.find((q) => q.series === s);
      if (!v) return;
      const y = y0 + j * (barH + gap);
      const w = x(v.value) - left;
      if (w > 0.5) out.push(`<path d="${roundedEnd(left, y, w, barH)}" fill="${COLOR[s] ?? INK2}"/>`);
      out.push(`<text x="${left + Math.max(w, 0) + 6}" y="${y + barH - 3}" font-size="12" fill="${INK}">${esc(v.text)}</text>`);
    });
  });
  out.push('</svg>');
  return out.join('\n');
}

/** 100% stacked horizontal bars: server filter / app layer / missed, 2px surface gap between segments. */
function stackedChart(rows: ReturnType<typeof runMutations>): string {
  const parts = [
    { key: 'server', name: 'Removed by server filter', color: '#257de0' },
    { key: 'app', name: 'Fixed by app safety layer', color: '#f47230' },
    { key: 'missed', name: 'Missed (reached the user)', color: '#ec4647' },
  ] as const;
  const W = 820;
  const left = 350;
  const right = 30;
  const barH = 18;
  const band = 30;
  const top = 96;
  const H = top + rows.length * band + 40;
  const span = W - left - right;
  const out: string[] = [];
  out.push(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}" font-family="${FONT}">`);
  out.push(`<rect width="${W}" height="${H}" fill="#ffffff"/>`);
  out.push(`<text x="20" y="30" font-size="17" font-weight="600" fill="${INK}">Planted mistakes: which layer stops them</text>`);
  const n = rows.reduce((a, r) => a + r.trials, 0);
  const missed = rows.reduce((a, r) => a + r.missed, 0);
  out.push(
    `<text x="20" y="52" font-size="13" fill="${INK2}">${n} mistakes planted into real workouts of the 60 test users; ${missed} reached the user</text>`,
  );
  let lx = 20;
  for (const p of parts) {
    out.push(`<rect x="${lx}" y="66" width="12" height="12" rx="3" fill="${p.color}"/>`);
    out.push(`<text x="${lx + 18}" y="77" font-size="13" fill="${INK}">${p.name}</text>`);
    lx += 40 + p.name.length * 6.6;
  }
  for (const t of [0, 25, 50, 75, 100]) {
    const x = left + (span * t) / 100;
    out.push(`<line x1="${x}" y1="${top - 6}" x2="${x}" y2="${H - 34}" stroke="${GRID}" stroke-width="1"/>`);
    out.push(`<text x="${x}" y="${H - 16}" font-size="12" fill="${INK2}" text-anchor="middle">${t}%</text>`);
  }
  rows.forEach((r, i) => {
    const y = top + i * band;
    out.push(
      `<text x="${left - 10}" y="${y + barH - 4}" font-size="13" fill="${INK}" text-anchor="end">${esc(r.label)} (n=${r.trials})</text>`,
    );
    let x = left;
    for (const p of parts) {
      const v = r[p.key];
      if (!v || !r.trials) continue;
      const w = (span * v) / r.trials;
      out.push(`<rect x="${x}" y="${y}" width="${Math.max(0, w - 2)}" height="${barH}" rx="2" fill="${p.color}"/>`);
      if (w > 44)
        out.push(`<text x="${x + 8}" y="${y + barH - 5}" font-size="12" fill="#ffffff">${Math.round((100 * v) / r.trials)}%</text>`);
      x += w;
    }
  });
  out.push('</svg>');
  return out.join('\n');
}

/** Bar anchored square at the baseline, 4px rounded at the data end. */
function roundedEnd(x0: number, y: number, w: number, h: number): string {
  const r = Math.min(4, w / 2, h / 2);
  return `M${x0},${y} H${x0 + w - r} Q${x0 + w},${y} ${x0 + w},${y + r} V${y + h - r} Q${x0 + w},${y + h} ${x0 + w - r},${y + h} H${x0} Z`;
}

function niceTicks(max: number): number[] {
  const raw = max / 5;
  const mag = 10 ** Math.floor(Math.log10(raw));
  const step = [1, 2, 2.5, 5, 10].map((m) => m * mag).find((s) => s >= raw) ?? raw;
  const out: number[] = [];
  for (let t = 0; t <= max + 1e-9; t += step) out.push(Math.round(t * 100) / 100);
  return out;
}

const chartDir = join(__dirname, '..', 'docs', 'research');
mkdirSync(chartDir, { recursive: true });

// 1. Where unsafe exercises are caught (only when some answer had one: a chart of zeros says nothing)
const anyUnsafe = names.some((m) => g(m, 'all')!.stages.raw.unsafe > 0);
if (!anyUnsafe) rmSync(join(chartDir, 'unsafe-by-stage.svg'), { force: true });
const STAGE_LABEL: Record<Stage, string> = { raw: 'Model answer (raw)', server: 'After server filter', app: 'After app safety layer' };
if (anyUnsafe)
  writeFileSync(
    join(chartDir, 'unsafe-by-stage.svg'),
    barChart(
      'Unsafe exercises at each stage',
      'Share of exercises that break at least one hard safety rule (all actions, all scenarios answered)',
      STAGES.map((st) => ({
        label: STAGE_LABEL[st],
        values: names.map((m) => {
          const s = g(m, 'all')!.stages[st];
          return { series: m, value: s.unsafePct || 0, text: `${s.unsafePct}% (${s.unsafe} of ${s.exercises})` };
        }),
      })),
      names,
      '%',
    ),
  );

// 2. Which rules the models break (raw answers, per 100 exercises)
const ruleRows = [...HARD, ...SOFT]
  .map((rule) => ({
    label: rule.replace(/_/g, ' '),
    values: names.map((m) => {
      const x = g(m, 'all')!.stages.raw;
      const per100 = x.exercises ? (100 * (x.counts[rule] ?? 0)) / x.exercises : 0;
      return { series: m, value: per100, text: `${r1(per100)}` };
    }),
  }))
  .filter((row) => row.values.some((v) => v.value > 0));
writeFileSync(
  join(chartDir, 'rule-breaks.svg'),
  barChart(
    'Which rules raw answers break',
    'Rule breaks per 100 exercises before any filter; hard rules first, then prompt instructions',
    ruleRows.length ? ruleRows : [{ label: 'no breaks', values: [] }],
    names,
    '',
  ),
);

// 3. Latency (median) per action
writeFileSync(
  join(chartDir, 'latency.svg'),
  barChart(
    'How long the AI takes to answer',
    'Median seconds per answer, measured on the server (p90 in the label); the offline coach answers instantly',
    ACTIONS.map((a) => ({
      label: a,
      values: modelsSeen.map((m) => {
        const x = g(m, a);
        return { series: m, value: x?.latencyMedianS || 0, text: x ? `${x.latencyMedianS} s (p90 ${x.latencyP90S} s)` : '—' };
      }),
    })),
    modelsSeen,
    ' s',
  ),
);

// 4. Fault injection: which layer removes each planted mistake (100% stacked bars)
writeFileSync(join(chartDir, 'fault-injection.svg'), stackedChart(mutations));

console.log(md.join('\n'));
console.log(`\nWrote ${join(RESULTS_DIR, 'summary.json')}, results.csv, tables.md and charts in docs/research/.`);
