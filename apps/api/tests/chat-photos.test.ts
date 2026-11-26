// POST /api/chat: con varias fotos, si una no es de un formato admitido no se guarda ninguna (antes quedaban huérfanas).
// Sin base de datos: el rechazo ocurre antes de tocarla, con un almacén falso que cuenta lo que se guarda.
import multipart from '@fastify/multipart';
import Fastify from 'fastify';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { ImageStorage } from '@nutrition/services';
import { chatRoutes } from '../src/routes/chat';

const saved: string[] = [];
const storage: ImageStorage = {
  save: async (_data, mediaType) => {
    saved.push(mediaType);
    return `test/${saved.length}`;
  },
  read: async () => Buffer.from(''),
  localPath: async (key) => `/tmp/${key}`,
};

const app = Fastify();
beforeAll(async () => {
  await app.register(multipart, { limits: { files: 4 } });
  app.decorateRequest('user', null as never);
  app.addHook('onRequest', async (req) => {
    (req as unknown as { user: unknown }).user = { id: 'u-test', name: 'test', isAdmin: false };
  });
  await app.register(chatRoutes, { storage });
});
afterAll(() => app.close());

function form(parts: { name: string; type?: string; body: string }[]) {
  const b = 'x-test-boundary';
  const payload = parts
    .map((p) => (p.type ? `--${b}\r\nContent-Disposition: form-data; name="${p.name}"; filename="f"\r\nContent-Type: ${p.type}\r\n\r\n${p.body}\r\n` : `--${b}\r\nContent-Disposition: form-data; name="${p.name}"\r\n\r\n${p.body}\r\n`))
    .join('') + `--${b}--\r\n`;
  return { headers: { 'content-type': `multipart/form-data; boundary=${b}` }, payload };
}

describe('POST /api/chat · validación de fotos', () => {
  it('una foto buena y una HEIC → 400 y no se guarda ninguna', async () => {
    const res = await app.inject({ method: 'POST', url: '/api/chat', ...form([
      { name: 'text', body: 'con ketchup' },
      { name: 'photos', type: 'image/jpeg', body: 'jpeg-falso' },
      { name: 'photos', type: 'image/heic', body: 'heic-falso' },
    ]) });
    expect(res.statusCode).toBe(400);
    expect(res.json().error).toMatch(/Formato no admitido/);
    expect(saved).toEqual([]);
  });
});
