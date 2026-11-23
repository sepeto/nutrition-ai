'use client';
// Botón de nota de voz al estilo WhatsApp: mantener pulsado graba, soltar transcribe, deslizar a la izquierda cancela.
// El texto vuelve a la caja del chat (`onText`) para revisarlo antes de enviar: nunca se envía solo.
import { useEffect, useRef, useState } from 'react';
import useSWR from 'swr';
import { fetcher } from '@/lib/api';

const CANCEL_PX = 80; // lo que hay que deslizar a la izquierda para descartar
const MIN_MS = 400; // un toque corto no es una nota de voz
const MAX_MS = 120_000; // el servidor no admite más de 2 minutos

/** Formato que sepa grabar este navegador: webm/opus en Android y escritorio, mp4/aac en iPhone. */
function pickMime(): string | undefined {
  if (typeof MediaRecorder === 'undefined') return undefined;
  return ['audio/webm;codecs=opus', 'audio/webm', 'audio/mp4', 'audio/ogg;codecs=opus'].find((t) => MediaRecorder.isTypeSupported(t));
}

type State = { kind: 'idle' } | { kind: 'recording'; since: number; cancelling: boolean } | { kind: 'transcribing' };

export function MicButton({ onText, onError, onActive }: { onText: (t: string) => void; onError: (m: string) => void; onActive: (active: boolean) => void }) {
  const { data } = useSWR<{ enabled: boolean }>('/api/transcribe', fetcher, { revalidateOnFocus: false });
  const [state, setState] = useState<State>({ kind: 'idle' });
  const [now, setNow] = useState(0);
  const rec = useRef<{ recorder?: MediaRecorder; stream?: MediaStream; chunks: Blob[]; startX: number; since: number; released: boolean; cancelled: boolean } | null>(null);

  useEffect(() => onActive(state.kind !== 'idle'), [state.kind, onActive]);
  useEffect(() => {
    if (state.kind !== 'recording') return;
    const t = setInterval(() => {
      setNow(Date.now());
      if (Date.now() - state.since > MAX_MS) stop(false);
    }, 200);
    return () => clearInterval(t);
  }, [state]); // eslint-disable-line react-hooks/exhaustive-deps

  if (!data?.enabled || typeof window === 'undefined' || !navigator.mediaDevices?.getUserMedia || !pickMime()) return null;

  async function start(e: React.PointerEvent<HTMLButtonElement>) {
    if (state.kind !== 'idle') return;
    e.currentTarget.setPointerCapture(e.pointerId);
    const r = { chunks: [] as Blob[], startX: e.clientX, since: Date.now(), released: false, cancelled: false } as NonNullable<typeof rec.current>;
    rec.current = r;
    setState({ kind: 'recording', since: r.since, cancelling: false });
    setNow(r.since);
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true } });
      r.stream = stream;
      // Soltó mientras el navegador pedía permiso (primera vez): no hay nada que grabar.
      if (r.released || rec.current !== r) return release(r);
      const recorder = new MediaRecorder(stream, { mimeType: pickMime() });
      r.recorder = recorder;
      recorder.ondataavailable = (ev) => ev.data.size && r.chunks.push(ev.data);
      recorder.onstop = () => void finish(r, recorder.mimeType);
      recorder.start();
      r.since = Date.now();
      setState({ kind: 'recording', since: r.since, cancelling: false });
    } catch {
      release(r);
      setState({ kind: 'idle' });
      onError('No tengo acceso al micrófono. Dale permiso en el navegador.');
    }
  }

  function release(r: NonNullable<typeof rec.current>) {
    r.stream?.getTracks().forEach((t) => t.stop()); // apaga el indicador de micrófono del sistema
    if (rec.current === r) rec.current = null;
  }

  function move(e: React.PointerEvent) {
    const r = rec.current;
    if (!r || state.kind !== 'recording') return;
    const cancelling = r.startX - e.clientX > CANCEL_PX;
    if (cancelling !== state.cancelling) setState({ ...state, cancelling });
  }

  function stop(cancel: boolean) {
    const r = rec.current;
    if (!r) return;
    r.released = true;
    r.cancelled = cancel || Date.now() - r.since < MIN_MS;
    if (r.recorder && r.recorder.state !== 'inactive') r.recorder.stop(); // → finish()
    else {
      release(r);
      setState({ kind: 'idle' });
    }
  }

  async function finish(r: NonNullable<typeof rec.current>, mime: string) {
    release(r);
    if (r.cancelled || !r.chunks.length) {
      setState({ kind: 'idle' });
      if (Date.now() - r.since < MIN_MS && !r.cancelled) onError('Mantén pulsado para hablar');
      return;
    }
    setState({ kind: 'transcribing' });
    try {
      const form = new FormData();
      form.append('audio', new Blob(r.chunks, { type: mime }), 'nota');
      const res = await fetch('/api/transcribe', { method: 'POST', body: form });
      const body = (await res.json().catch(() => ({}))) as { text?: string; error?: string };
      if (!res.ok) throw new Error(body.error ?? `Error ${res.status}`);
      if (body.text) onText(body.text);
      else onError('No he entendido nada. Prueba otra vez, más cerca del micrófono.');
    } catch (e) {
      onError(e instanceof Error ? e.message : 'No he podido transcribir la nota de voz');
    } finally {
      setState({ kind: 'idle' });
    }
  }

  const seconds = state.kind === 'recording' ? Math.max(0, Math.floor((now - state.since) / 1000)) : 0;
  return (
    <>
      {state.kind !== 'idle' && (
        <div className="pointer-events-none absolute inset-y-0 left-0 right-14 flex items-center gap-3 rounded-full border border-line bg-page px-4 text-[14px]">
          {state.kind === 'recording' ? (
            <>
              <span className="h-2.5 w-2.5 flex-none animate-pulse rounded-full bg-crit" />
              <span className="tabular-nums">{Math.floor(seconds / 60)}:{String(seconds % 60).padStart(2, '0')}</span>
              <span className={`ml-auto truncate ${state.cancelling ? 'font-semibold text-crit' : 'text-muted'}`}>{state.cancelling ? 'Suelta para descartar' : '‹ Desliza para cancelar'}</span>
            </>
          ) : (
            <span className="animate-pulse italic text-muted">Transcribiendo…</span>
          )}
        </div>
      )}
      <button
        type="button"
        aria-label="Mantén pulsado para dictar"
        disabled={state.kind === 'transcribing'}
        className={`grid h-11 w-11 flex-none touch-none select-none place-items-center rounded-full text-[19px] transition-transform [-webkit-touch-callout:none] ${state.kind === 'recording' ? 'scale-125 bg-crit text-white' : 'bg-accent text-accent-ink'}`}
        onPointerDown={(e) => void start(e)}
        onPointerMove={move}
        onPointerUp={() => stop(state.kind === 'recording' && state.cancelling)}
        onPointerCancel={() => stop(true)}
        onContextMenu={(e) => e.preventDefault()}
      >
        🎤
      </button>
    </>
  );
}
