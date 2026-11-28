// Bus de eventos en proceso. Cada escritura avisa y la API lo reenvía por SSE para que
// chat y dashboard se refresquen solos. En varias instancias (Cloud Run) se sustituiría por Pub/Sub o LISTEN/NOTIFY.
import { EventEmitter } from 'node:events';

export type DataChange = 'meals' | 'weights' | 'goals' | 'learnings' | 'settings' | 'runs' | 'chat' | 'profile' | 'exercise' | 'wellbeing';

const bus = new EventEmitter();
bus.setMaxListeners(100);

export const emitChange = (kind: DataChange) => bus.emit('change', kind);

export function onChange(listener: (kind: DataChange) => void): () => void {
  bus.on('change', listener);
  return () => bus.off('change', listener);
}
