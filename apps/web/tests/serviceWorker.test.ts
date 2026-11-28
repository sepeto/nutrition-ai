// El service worker de verdad (`public/sw.js`) ejecutado en un entorno simulado: qué se guarda para leer sin conexión y
// qué va siempre a la red, qué se sirve cuando no hay red, y qué hace con un aviso que llega y con el toque sobre él.
import { readFileSync } from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { beforeEach, describe, expect, it } from 'vitest';

const ORIGIN = 'https://app.test';
const SOURCE = readFileSync(path.join(__dirname, '..', 'public', 'sw.js'), 'utf8');

type Handler = (event: any) => void;
let handlers: Record<string, Handler>;
let stores: Map<string, Map<string, Response>>;
let online: boolean;
let fetched: string[];
let shown: { title: string; options: any }[];
let opened: string[];
let windows: { url: string; focused: boolean; navigated: string[]; focus: () => Promise<void>; navigate: (u: string) => Promise<void> }[];

const keyOf = (k: string | Request) => (typeof k === 'string' ? new URL(k, ORIGIN).href : k.url);
function boot() {
  handlers = {}; stores = new Map(); online = true; fetched = []; shown = []; opened = []; windows = [];
  const cacheOf = (name: string) => {
    if (!stores.has(name)) stores.set(name, new Map());
    const m = stores.get(name)!;
    return {
      match: async (k: string | Request) => m.get(keyOf(k))?.clone(),
      put: async (k: string | Request, r: Response) => { m.set(keyOf(k), r); },
      keys: async () => [...m.keys()].map((u) => new Request(u)),
      delete: async (k: string | Request) => m.delete(keyOf(k)),
    };
  };
  const self = {
    location: { origin: ORIGIN },
    addEventListener: (type: string, fn: Handler) => { handlers[type] = fn; },
    skipWaiting: () => undefined,
    clients: { claim: async () => undefined, matchAll: async () => windows, openWindow: async (u: string) => { opened.push(u); } },
    registration: { showNotification: async (title: string, options: any) => { shown.push({ title, options }); } },
  };
  const caches = { open: async (n: string) => cacheOf(n), keys: async () => [...stores.keys()], delete: async (n: string) => stores.delete(n) };
  const fetch = async (req: Request) => {
    fetched.push(req.url);
    if (!online) throw new TypeError('Failed to fetch');
    return new Response(JSON.stringify({ from: 'red', url: req.url }), { status: req.url.includes('roto') ? 500 : 200 });
  };
  vm.runInNewContext(SOURCE, { self, caches, fetch, URL, Response, Request, Promise, JSON, Math });
}

/** Lanza un `fetch` contra el service worker. `null` = no lo atiende (va a la red sin tocar). */
async function request(pathname: string, init: { method?: string; mode?: string } = {}): Promise<Response | null> {
  let answer: Promise<Response> | null = null;
  const url = pathname.startsWith('http') ? pathname : ORIGIN + pathname;
  handlers.fetch!({ request: { url, method: init.method ?? 'GET', mode: init.mode ?? 'cors' }, respondWith: (p: Promise<Response>) => { answer = p; } });
  return answer;
}
async function run(type: string, event: Record<string, unknown>) {
  let pending: Promise<unknown> = Promise.resolve();
  handlers[type]!({ ...event, waitUntil: (p: Promise<unknown>) => { pending = p; } });
  await pending;
}

beforeEach(boot);

describe('qué atiende y qué deja pasar', () => {
  it('las escrituras, el chat en curso, los eventos y la administración van siempre a la red', async () => {
    expect(await request('/api/day?date=2026-11-28', { method: 'POST' })).toBeNull();
    expect(await request('/api/wellbeing/sleep', { method: 'PUT' })).toBeNull();
    for (const p of ['/api/events', '/api/chat', '/api/client-log', '/api/agents/runs', '/api/usage', '/api/turns', '/api/transcribe']) {
      expect(await request(p), p).toBeNull();
    }
    expect(fetched).toEqual([]);
  });

  it('otro origen y la pantalla de entrada no se tocan', async () => {
    expect(await request('https://otro.test/api/day')).toBeNull();
    expect(await request('/login', { mode: 'navigate' })).toBeNull();
  });

  it('las lecturas del día, la semana, el ejercicio, el peso y el chat se guardan', async () => {
    for (const p of ['/api/day?date=2026-11-28', '/api/range?end=2026-11-28&days=7', '/api/exercise/week?end=2026-11-28&period=30d', '/api/weights?days=30', '/api/wellbeing?date=2026-11-28', '/api/chat/messages', '/api/profile']) {
      expect((await request(p))!.status, p).toBe(200);
    }
    expect(stores.get('nai-data-v1')!.size).toBe(7);
  });
});

describe('sin conexión', () => {
  it('sirve la última copia de una lectura y, si nunca se cargó, un 503 que la web entiende', async () => {
    await request('/api/day?date=2026-11-28');
    online = false;
    const cached = await request('/api/day?date=2026-11-28');
    expect(await cached!.json()).toMatchObject({ from: 'red' });
    const never = await request('/api/day?date=2026-11-27'); // otro día: no hay copia
    expect(never!.status).toBe(503);
    expect(never!.headers.get('x-offline')).toBe('1');
    expect(await never!.json()).toEqual({ error: 'Sin conexión' });
  });

  it('la página principal se abre desde la copia; un recurso sin copia falla como fallaría sin service worker', async () => {
    await request('/', { mode: 'navigate' });
    await request('/_next/static/chunks/app.js');
    online = false;
    expect((await request('/', { mode: 'navigate' }))!.status).toBe(200);
    expect((await request('/_next/static/chunks/app.js'))!.status).toBe(200);
    await expect(request('/_next/static/chunks/otro.js')).rejects.toThrow('Failed to fetch');
  });

  it('una respuesta de error no pisa la copia buena', async () => {
    await request('/api/meta');
    expect(stores.get('nai-data-v1')!.size).toBe(1);
    expect((await request('/api/meta?roto=1'))!.status).toBe(500);
    expect(stores.get('nai-data-v1')!.size).toBe(1);
  });

  it('las fotos van copia primero (no se vuelven a pedir) y se conservan como mucho 80', async () => {
    await request('/api/uploads/a.jpg');
    await request('/api/uploads/a.jpg');
    expect(fetched.filter((u) => u.endsWith('a.jpg'))).toHaveLength(1);
    for (let i = 0; i < 90; i++) await request(`/api/uploads/f${i}.jpg`);
    const photos = stores.get('nai-photos-v1')!;
    expect(photos.size).toBe(80);
    expect(photos.has(`${ORIGIN}/api/uploads/a.jpg`)).toBe(false); // la más vieja fuera
    expect(photos.has(`${ORIGIN}/api/uploads/f89.jpg`)).toBe(true);
  });

  it('al activarse borra las copias de versiones anteriores y respeta lo que no es suyo', async () => {
    stores.set('nai-data-v0', new Map());
    stores.set('nai-data-v1', new Map());
    stores.set('otra-cosa', new Map());
    await run('activate', {});
    expect([...stores.keys()].sort()).toEqual(['nai-data-v1', 'otra-cosa']);
  });
});

describe('avisos', () => {
  it('pinta el aviso con su título, texto, etiqueta y destino', async () => {
    await run('push', { data: { json: () => ({ title: 'Desayuno sin apuntar', body: '¿Has desayunado?', tag: 'breakfast', url: '/#chat' }) } });
    expect(shown).toEqual([{ title: 'Desayuno sin apuntar', options: expect.objectContaining({ body: '¿Has desayunado?', tag: 'breakfast', icon: '/icon-192.png', data: { url: '/#chat' } }) }]);
  });

  it('un aviso que no es JSON o viene vacío se muestra igualmente', async () => {
    await run('push', { data: { json: () => { throw new Error('no es JSON'); }, text: () => 'texto suelto' } });
    await run('push', { data: null });
    expect(shown.map((s) => [s.title, s.options.body, s.options.data.url])).toEqual([['Nutrition AI', 'texto suelto', '/'], ['Nutrition AI', '', '/']]);
  });

  it('al tocarlo: si la app está abierta la trae al frente en ese sitio; si no, la abre', async () => {
    const notification = { closed: false, close() { this.closed = true; }, data: { url: '/#exercise' } };
    await run('notificationclick', { notification });
    expect(notification.closed).toBe(true);
    expect(opened).toEqual([`${ORIGIN}/#exercise`]);

    const w = { url: `${ORIGIN}/#chat`, focused: false, navigated: [] as string[], async focus() { this.focused = true; }, async navigate(u: string) { this.navigated.push(u); } };
    windows = [w];
    opened = [];
    await run('notificationclick', { notification });
    expect(w).toMatchObject({ focused: true, navigated: [`${ORIGIN}/#exercise`] });
    expect(opened).toEqual([]);
  });
});
