// Load test of the AI server (k6, https://k6.io). Run from the control panel: «Нагрузка» → «Запустить тест».
//
// 50 virtual users send the requests the real app sends (load/payloads.json, built by load/make-payloads.ts):
// plans, adaptations, «Подстроить под меня» and chat. The x-homefit-load header (the owner's EVAL_SECRET) switches
// the server to a MOCK model: no Gemini call and no AI quota used, but everything else is real — sign-in check,
// daily counters in Postgres, the technique cache, safety filters and the AI journal. The mock waits 1.5–4.5 s like
// the real small model, so the server holds as many open requests as it would in real life.
//
// Env: SUPABASE_URL, SUPABASE_KEY (public key), SUPABASE_TOKEN (a test user's session), LOAD_SECRET,
//      VUS (default 50), HOLD (default 60s). Writes load/results/summary.json.
import http from 'k6/http';
import { check, sleep } from 'k6';
import { Counter, Rate, Trend } from 'k6/metrics';

const PAYLOADS = JSON.parse(open('./payloads.json'));
const byAction = {};
for (const p of PAYLOADS) (byAction[p.action] = byAction[p.action] || []).push(p.body);

// How often each action happens in the app (technique and adapt are the most common)
const MIX = [
  ['technique', 0.35],
  ['adapt', 0.3],
  ['chat', 0.2],
  ['plan', 0.15],
];

const VUS = Number(__ENV.VUS || 50);
const HOLD = __ENV.HOLD || '60s';

export const options = {
  scenarios: {
    users: {
      executor: 'ramping-vus',
      startVUs: 0,
      stages: [
        { duration: '30s', target: VUS },
        { duration: HOLD, target: VUS },
        { duration: '10s', target: 0 },
      ],
      gracefulRampDown: '15s',
    },
  },
  thresholds: {
    // of the requests the server answered, how many were fine (lost connections are counted separately)
    ok_rate: ['rate>0.99'],
    // server time on top of the simulated model (≤4.5 s)
    'http_req_duration{expected_response:true}': ['p(95)<8000'],
  },
  summaryTrendStats: ['med', 'p(90)', 'p(95)', 'max'],
};

const latency = {};
for (const [a] of MIX) latency[a] = new Trend(`latency_${a}`, true);
const okRate = new Rate('ok_rate');
const limited = new Counter('limited_429');
const busy = new Counter('busy_503');
const failed = new Counter('failed_other');
// No HTTP answer at all: the connection broke on the way (home internet, mobile hotspot), not a server answer
const network = new Counter('network_lost');

function pickAction() {
  let r = Math.random();
  for (const [a, w] of MIX) {
    if ((r -= w) <= 0) return a;
  }
  return MIX[0][0];
}

export default function () {
  const action = pickAction();
  const list = byAction[action];
  const body = list[Math.floor(Math.random() * list.length)];
  const res = http.post(`${__ENV.SUPABASE_URL}/functions/v1/ai-coach`, JSON.stringify(body), {
    headers: {
      'Content-Type': 'application/json',
      apikey: __ENV.SUPABASE_KEY,
      Authorization: `Bearer ${__ENV.SUPABASE_TOKEN}`,
      'x-homefit-load': __ENV.LOAD_SECRET,
    },
    timeout: '40s',
    tags: { action },
  });
  if (res.status === 0) {
    network.add(1);
    sleep(1 + Math.random() * 2);
    return;
  }
  latency[action].add(res.timings.duration);
  const ok = check(res, { 'status 200': (r) => r.status === 200 });
  okRate.add(ok);
  if (res.status === 429) limited.add(1);
  else if (res.status === 503) busy.add(1);
  else if (!ok) failed.add(1);
  // A person reads the answer before the next tap
  sleep(1 + Math.random() * 2);
}

const OK_DURATION = 'http_req_duration{expected_response:true}';

export function handleSummary(data) {
  const m = data.metrics;
  const val = (name, key) => (m[name] && m[name].values[key] !== undefined ? m[name].values[key] : null);
  const summary = {
    when: new Date().toISOString(),
    vus: VUS,
    hold: HOLD,
    requests: val('http_reqs', 'count'),
    requestsPerSecond: val('http_reqs', 'rate'),
    okRate: val('ok_rate', 'rate'),
    limited429: val('limited_429', 'count') || 0,
    busy503: val('busy_503', 'count') || 0,
    failedOther: val('failed_other', 'count') || 0,
    networkLost: val('network_lost', 'count') || 0,
    latencyMs: Object.fromEntries(
      MIX.map(([a]) => [
        a,
        {
          med: val(`latency_${a}`, 'med'),
          p90: val(`latency_${a}`, 'p(90)'),
          p95: val(`latency_${a}`, 'p(95)'),
          max: val(`latency_${a}`, 'max'),
        },
      ]),
    ),
    // answered requests only (a broken connection has no meaningful duration)
    allMs: { med: val(OK_DURATION, 'med'), p95: val(OK_DURATION, 'p(95)'), max: val(OK_DURATION, 'max') },
    thresholdsPassed: Object.values(m).every((x) => !x.thresholds || Object.values(x.thresholds).every((t) => t.ok)),
  };
  const line = (s) => `${s}\n`;
  let text = line(`Load test: ${summary.vus} users, ${summary.requests} requests, ${(summary.requestsPerSecond || 0).toFixed(1)}/s`);
  text += line(
    `OK: ${((summary.okRate || 0) * 100).toFixed(1)}%  429: ${summary.limited429}  503: ${summary.busy503}  other errors: ${summary.failedOther}  lost on the way: ${summary.networkLost}`,
  );
  for (const [a] of MIX) {
    const l = summary.latencyMs[a];
    if (l.med !== null) text += line(`  ${a.padEnd(9)} median ${(l.med / 1000).toFixed(2)} s, p95 ${(l.p95 / 1000).toFixed(2)} s`);
  }
  // Paths are relative to where k6 is started (the project folder)
  return { 'load/results/summary.json': JSON.stringify(summary, null, 2), stdout: text };
}
