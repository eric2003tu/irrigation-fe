import type { NextRequest } from 'next/server';

const API = (process.env.API_URL ?? 'http://localhost:3000').replace(/\/$/, '');

/**
 * Only what the dashboard needs. Device endpoints stay out: GET /command, for example,
 * would use up a pending ON, and the API key must not let a browser act as the ESP32.
 */
const ALLOWED: [string, RegExp][] = [
  ['GET', /^(health|devices|alerts|irrigations|predictions|readings|readings\/latest|readings\/series|readings\/summary|stats\/correlation|pump\/status)$/],
  ['GET', /^devices\/[^/]+\/(config|sensors)$/],
  ['PATCH', /^devices\/[^/]+\/config$/],
  ['POST', /^pump$/],
];

const json = (status: number, message: string) => Response.json({ message }, { status });

async function forward(request: NextRequest, { params }: { params: Promise<{ path: string[] }> }) {
  const { path } = await params;
  const method = request.method;
  if (!ALLOWED.some(([m, re]) => m === method && re.test(path.join('/')))) return json(404, 'Not available from the dashboard');
  // Forms from other sites can't send JSON without asking first, so this also blocks cross-site requests
  if (method !== 'GET' && !request.headers.get('content-type')?.startsWith('application/json')) {
    return json(415, 'Send JSON');
  }
  const headers: Record<string, string> = { 'content-type': 'application/json' };
  if (process.env.API_KEY) headers['x-api-key'] = process.env.API_KEY;
  try {
    const res = await fetch(`${API}/${path.map(encodeURIComponent).join('/')}${request.nextUrl.search}`, {
      method,
      headers,
      body: method === 'GET' ? undefined : await request.text(),
      cache: 'no-store',
      signal: AbortSignal.timeout(15_000),
    });
    return new Response(res.body, {
      status: res.status,
      headers: { 'content-type': res.headers.get('content-type') ?? 'application/json' },
    });
  } catch {
    return json(502, `Can't reach the API at ${API}`);
  }
}

export { forward as GET, forward as POST, forward as PATCH };
