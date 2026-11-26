// openSse: tras un corte (socket `destroyed`) no se escribe más y un error del socket no lanza.
import { EventEmitter } from 'node:events';
import type { FastifyReply } from 'fastify';
import { describe, expect, it } from 'vitest';
import { openSse } from '../src/lib/sse';

function fakeReply() {
  const raw = Object.assign(new EventEmitter(), {
    writableEnded: false,
    destroyed: false,
    written: [] as string[],
    ended: false,
    writeHead() {},
    write(chunk: string) {
      this.written.push(chunk);
      return true;
    },
    end() {
      this.ended = true;
      this.writableEnded = true;
    },
  });
  return { raw, reply: { hijack() {}, raw } as unknown as FastifyReply };
}

describe('openSse', () => {
  it('no escribe en una conexión destruida ni la cierra dos veces', () => {
    const { raw, reply } = fakeReply();
    const sse = openSse(reply);
    sse.send({ type: 'status' });
    expect(raw.written.filter((c) => c.startsWith('data: '))).toHaveLength(1);
    raw.destroyed = true;
    sse.send({ type: 'done' });
    sse.close();
    expect(raw.written.filter((c) => c.startsWith('data: '))).toHaveLength(1);
    expect(raw.ended).toBe(false);
    raw.emit('close');
  });
  it('un error del socket (EPIPE) no lanza', () => {
    const { raw, reply } = fakeReply();
    const sse = openSse(reply);
    expect(() => raw.emit('error', new Error('EPIPE'))).not.toThrow();
    sse.close();
    expect(raw.ended).toBe(true);
  });
});
