// Proxy de /api/* hacia el backend. El navegador (y el móvil) solo hablan con la web: un único puerto
// abierto a la red, y el backend —con la clave de Anthropic— se queda en localhost.
// Devuelve el cuerpo como stream, así los eventos SSE del chat llegan en tiempo real.
// Reenvía la cookie de sesión (ida) y Set-Cookie (vuelta); quién es el usuario lo decide la API, no la web.
const API = `http://127.0.0.1:${process.env.API_PORT ?? 4200}`;

export const dynamic = 'force-dynamic';

/** Cabeceras que cruzan hacia la API. X-Forwarded-For: la IP real, para el freno de intentos de login. */
const FORWARD = ['content-type', 'cookie', 'user-agent', 'x-forwarded-for', 'x-real-ip', 'x-request-id'];

async function proxy(req: Request, ctx: { params: Promise<{ path: string[] }> }) {
  const { path } = await ctx.params;
  const hasBody = req.method !== 'GET' && req.method !== 'HEAD';
  const headers: Record<string, string> = {};
  for (const h of FORWARD) {
    const v = req.headers.get(h);
    if (v) headers[h] = v;
  }
  try {
    const upstream = await fetch(`${API}/api/${path.map(encodeURIComponent).join('/')}${new URL(req.url).search}`, {
      method: req.method, headers, body: hasBody ? await req.arrayBuffer() : undefined, signal: req.signal, cache: 'no-store',
    });
    const out = new Headers({
      'content-type': upstream.headers.get('content-type') ?? 'application/json',
      'cache-control': upstream.headers.get('cache-control') ?? 'no-store',
      'x-accel-buffering': 'no',
    });
    for (const c of upstream.headers.getSetCookie()) out.append('set-cookie', c);
    return new Response(upstream.body, { status: upstream.status, headers: out });
  } catch (e) {
    // Sale en `docker logs` (la web no escribe en logs/app.log). Si fue el navegador quien cortó, no es un fallo del backend.
    if (!req.signal.aborted) console.error(JSON.stringify({ level: 50, time: Date.now(), src: 'web-proxy', msg: 'el proxy no pudo hablar con la API', url: `/api/${path.join('/')}`, err: e instanceof Error ? e.message : String(e) }));
    return Response.json({ error: 'El backend no responde. ¿Está arrancado (npm run dev)?' }, { status: 502 });
  }
}

export { proxy as GET, proxy as POST, proxy as PUT, proxy as PATCH, proxy as DELETE };
