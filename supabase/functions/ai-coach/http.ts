import { MAX_BODY_BYTES } from './logic.ts';

export const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};

export function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: { ...cors, 'Content-Type': 'application/json' } });
}

/** The request body as a JSON object, or the error response to send back. */
// deno-lint-ignore no-explicit-any
export async function readBody(req: Request): Promise<{ body: Record<string, any> } | { error: Response }> {
  // deno-lint-ignore no-explicit-any
  let body: any;
  try {
    const raw = await req.text();
    if (raw.length > MAX_BODY_BYTES) return { error: json({ error: 'too_large' }, 413) };
    body = JSON.parse(raw);
  } catch {
    return { error: json({ error: 'bad json' }, 400) };
  }
  if (!body || typeof body !== 'object' || Array.isArray(body)) return { error: json({ error: 'bad json' }, 400) };
  return { body };
}
