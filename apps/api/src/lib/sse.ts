// Server-Sent Events sobre Fastify: una respuesta HTTP que se queda abierta y emite eventos JSON.
// Si el cliente se va (el móvil congela la pestaña y corta), se deja de escribir sin romper nada: el turno sigue y se guarda.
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
  /** ¿Se puede escribir todavía? Tras un corte el socket queda `destroyed` aunque nadie haya llamado a `end()`. */
  const writable = () => !res.writableEnded && !res.destroyed;
  const write = (chunk: string) => {
    if (!writable()) return;
    try {
      res.write(chunk);
    } catch {
      /* conexión cerrada entre la comprobación y la escritura: se ignora */
    }
  };
  const ping = setInterval(() => write(': ping\n\n'), 20000); // evita que proxies cierren por inactividad
  res.on('close', () => clearInterval(ping));
  // Un EPIPE / ECONNRESET del cliente no debe tumbar el proceso ni el turno: el resultado ya se guarda en la base de datos.
  res.on('error', () => clearInterval(ping));
  return {
    send: (data) => write(`data: ${JSON.stringify(data)}\n\n`),
    close: () => {
      clearInterval(ping);
      if (writable()) res.end();
    },
    onClose: (fn) => void res.on('close', fn),
  };
}
