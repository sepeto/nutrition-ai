// Server-Sent Events sobre Fastify: una respuesta HTTP que se queda abierta y emite eventos JSON.
import type { FastifyReply } from 'fastify';

export interface SseStream {
  send(data: unknown): void;
  close(): void;
  onClose(fn: () => void): void;
}

export function openSse(reply: FastifyReply): SseStream {
  reply.hijack(); // a partir de aquí escribimos nosotros en el socket
  const res = reply.raw;
  res.writeHead(200, { 'Content-Type': 'text/event-stream; charset=utf-8', 'Cache-Control': 'no-cache, no-transform', Connection: 'keep-alive', 'X-Accel-Buffering': 'no' });
  res.write(': conectado\n\n');
  const ping = setInterval(() => res.write(': ping\n\n'), 20000); // evita que proxies cierren por inactividad
  res.on('close', () => clearInterval(ping));
  return {
    send: (data) => void (!res.writableEnded && res.write(`data: ${JSON.stringify(data)}\n\n`)),
    close: () => {
      clearInterval(ping);
      res.end();
    },
    onClose: (fn) => void res.on('close', fn),
  };
}
