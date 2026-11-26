'use client';
// Botón de nota de voz al estilo WhatsApp: mantener pulsado graba, soltar transcribe, deslizar a la izquierda cancela
// y deslizar hacia arriba fija la grabación (sigue sin dedo, con botones para terminar o descartar).
// El texto vuelve a la caja del chat (`onText`) para revisarlo antes de enviar: nunca se envía solo.
import { useEffect, useRef, useState } from 'react';
import useSWR from 'swr';
import { fetcher } from '@/lib/api';
import { clog, describeError, newClientId } from '@/lib/clientLog';

const CANCEL_PX = 80; // lo que hay que deslizar a la izquierda para descartar
const LOCK_PX = 70; // lo que hay que deslizar hacia arriba para fijar la grabación
const MIN_MS = 400; // un toque corto no es una nota de voz
const MAX_MS = 120_000; // el servidor no admite más de 2 minutos
const TRANSCRIBE_TIMEOUT_MS = 30_000; // sin límite, «Transcribiendo…» se quedaba colgado y ➤ no volvía

/** Formato que sepa grabar este navegador: webm/opus en Android y escritorio, mp4/aac en iPhone. */
function pickMime(): string | undefined {
  if (typeof MediaRecorder === 'undefined') return undefined;
  return ['audio/webm;codecs=opus', 'audio/webm', 'audio/mp4', 'audio/ogg;codecs=opus'].find((t) => MediaRecorder.isTypeSupported(t));
}

const vibrate = (ms: number) => {
  try {
    navigator.vibrate?.(ms);
  } catch {
    /* sin vibración */
  }
};

/** `preparing`: pulsado, pero el micro aún no graba (permiso, arranque del grabador: 0,3-1 s en Android). */
type State =
  | { kind: 'idle' }
  | { kind: 'preparing' }
  | { kind: 'recording'; since: number; cancelling: boolean; locked: boolean }
  | { kind: 'transcribing' };

interface Rec {
  recorder?: MediaRecorder;
  stream?: MediaStream;
  chunks: Blob[];
  startX: number;
  startY: number;
  /** Momento en que el grabador arrancó de verdad (0 mientras se prepara). */
  since: number;
  pressedAt: number;
  started: boolean;
  released: boolean;
  /** Ya se pidió parar: MAX_MS, soltar y ocultar la pestaña no deben llamar a stop() dos veces. */
  stopped: boolean;
  cancelled: boolean;
  locked: boolean;
  /** Tras fijar, el primer «soltar» es el del propio gesto y no para la grabación. */
  fingerUp: boolean;
  reason?: string;
  id: string;
}

export function MicButton({ onText, onError, onActive }: { onText: (t: string) => void; onError: (m: string) => void; onActive: (active: boolean) => void }) {
  const { data } = useSWR<{ enabled: boolean }>('/api/transcribe', fetcher, { revalidateOnFocus: false });
  const [state, setState] = useState<State>({ kind: 'idle' });
  const [now, setNow] = useState(0);
  const rec = useRef<Rec | null>(null);

  useEffect(() => onActive(state.kind !== 'idle'), [state.kind, onActive]);
  useEffect(() => {
    if (state.kind !== 'recording') return;
    const t = setInterval(() => {
      setNow(Date.now());
      if (Date.now() - state.since > MAX_MS) stop(false, 'llegó al máximo de 2 minutos');
    }, 200);
    return () => clearInterval(t);
  }, [state]); // eslint-disable-line react-hooks/exhaustive-deps

  // Pantalla bloqueada o cambio de app a mitad: se cierra la grabación guardando lo que haya (antes llegaba vacía).
  useEffect(() => {
    const onHidden = () => {
      const r = rec.current;
      if (document.visibilityState !== 'hidden' || !r || r.stopped) return;
      if (r.started && Date.now() - r.since >= MIN_MS) stop(false, 'pestaña oculta: se transcribe lo grabado');
      else stop(true, 'pestaña oculta antes de tener audio');
    };
    document.addEventListener('visibilitychange', onHidden);
    return () => document.removeEventListener('visibilitychange', onHidden);
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  // Si el componente desaparece a mitad (cambio de pestaña de la app), se apaga el micro.
  useEffect(() => () => {
    rec.current?.stream?.getTracks().forEach((t) => t.stop());
    onActive(false);
  }, [onActive]);

  if (!data?.enabled || typeof window === 'undefined' || !navigator.mediaDevices?.getUserMedia || !pickMime()) return null;

  async function start(e: React.PointerEvent<HTMLButtonElement>) {
    if (state.kind !== 'idle' || rec.current) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    const r: Rec = { chunks: [], startX: e.clientX, startY: e.clientY, since: 0, pressedAt: Date.now(), started: false, released: false, stopped: false, cancelled: false, locked: false, fingerUp: false, id: newClientId() };
    rec.current = r;
    setState({ kind: 'preparing' });
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true } });
      r.stream = stream;
      // Soltó mientras el navegador pedía permiso o arrancaba el micro: no hay nada que grabar.
      if (r.released || rec.current !== r) {
        clog('info', 'micrófono: soltó antes de que el micro estuviera listo', { waitMs: Date.now() - r.pressedAt }, r.id);
        release(r);
        if (rec.current === null) setState({ kind: 'idle' });
        return;
      }
      const track = stream.getAudioTracks()[0];
      const recorder = new MediaRecorder(stream, { mimeType: pickMime() });
      r.recorder = recorder;
      if (track) {
        track.onmute = () => clog('warn', 'micrófono: la pista de audio se silenció (otra app usa el micro o el sistema lo cortó)', { label: track.label }, r.id);
        track.onended = () => r.recorder?.state === 'recording' && clog('warn', 'micrófono: la pista de audio terminó durante la grabación', { label: track.label }, r.id);
      }
      recorder.onerror = (ev) => clog('error', 'micrófono: error del grabador', { ...describeError((ev as Event & { error?: unknown }).error), mime: recorder.mimeType }, r.id);
      recorder.ondataavailable = (ev) => ev.data.size && r.chunks.push(ev.data);
      recorder.onstop = () => void finish(r, recorder.mimeType || pickMime() || 'audio/webm');
      // «Grabando» solo cuando el grabador arranca de verdad: antes se cortaban las primeras palabras.
      recorder.onstart = () => {
        if (r.stopped) return;
        r.started = true;
        r.since = Date.now();
        vibrate(30);
        setNow(r.since);
        setState({ kind: 'recording', since: r.since, cancelling: false, locked: r.locked });
      };
      recorder.start(1000); // trozos cada segundo: si el sistema corta, se conserva lo grabado
      clog('info', 'micrófono: grabando', { prepareMs: Date.now() - r.pressedAt, mime: recorder.mimeType }, r.id);
    } catch (err) {
      release(r);
      setState({ kind: 'idle' });
      const name = err instanceof Error ? err.name : '';
      clog('error', 'micrófono: no se pudo abrir', { ...describeError(err), mime: pickMime() }, r.id);
      onError(
        name === 'NotAllowedError' ? 'El navegador no deja usar el micrófono. Dale permiso en los ajustes del sitio.'
          : name === 'NotFoundError' ? 'No encuentro ningún micrófono en este dispositivo.'
            : name === 'NotReadableError' ? 'El micrófono está ocupado por otra app (¿una llamada?). Ciérrala y prueba otra vez.'
              : 'No he podido abrir el micrófono.',
      );
    }
  }

  function release(r: Rec) {
    r.stream?.getTracks().forEach((t) => t.stop()); // apaga el indicador de micrófono del sistema
    if (rec.current === r) rec.current = null;
  }

  const recordedMs = (r: Rec) => (r.started ? Date.now() - r.since : 0);

  function move(e: React.PointerEvent) {
    const r = rec.current;
    if (!r || r.locked || state.kind !== 'recording') return;
    if (r.startY - e.clientY > LOCK_PX) {
      r.locked = true;
      vibrate(20);
      setState({ ...state, locked: true, cancelling: false });
      return;
    }
    const cancelling = r.startX - e.clientX > CANCEL_PX;
    if (cancelling !== state.cancelling) setState({ ...state, cancelling });
  }

  function stop(cancel: boolean, reason?: string) {
    const r = rec.current;
    if (!r || r.stopped) return;
    r.stopped = true;
    r.released = true;
    const ms = recordedMs(r);
    r.cancelled = cancel || ms < MIN_MS;
    r.reason = reason ?? (cancel ? 'deslizó para cancelar' : ms < MIN_MS ? 'toque demasiado corto' : undefined);
    if (r.recorder && r.recorder.state !== 'inactive') r.recorder.stop(); // → finish()
    else if (r.stream || !r.recorder) {
      // Aún preparando: start() lo verá al volver de getUserMedia y soltará el micro.
      if (r.stream) release(r);
      else rec.current = null;
      setState({ kind: 'idle' });
    }
  }

  function onPointerUp() {
    const r = rec.current;
    if (r?.locked) {
      if (!r.fingerUp) r.fingerUp = true; // el dedo que fijó la grabación al levantarse
      else stop(false); // toque en ■: terminar y transcribir
      return;
    }
    stop(state.kind === 'recording' && state.cancelling);
  }

  // Samsung Internet lanza pointercancel con gestos del sistema: si ya hay audio, es «soltar», no «cancelar».
  function onPointerCancel() {
    const r = rec.current;
    if (!r) return;
    if (r.locked) {
      r.fingerUp = true;
      return;
    }
    if (recordedMs(r) >= MIN_MS) stop(false, 'el navegador canceló el gesto con audio: se transcribe');
    else stop(true, 'el navegador canceló el gesto');
  }

  async function finish(r: Rec, mime: string) {
    release(r);
    const bytes = r.chunks.reduce((s, c) => s + c.size, 0);
    const info = { mime, recordMs: recordedMs(r), bytes, chunks: r.chunks.length, locked: r.locked };
    if (r.cancelled || !r.chunks.length) {
      clog(r.reason?.startsWith('el navegador') || !r.chunks.length ? 'warn' : 'info', `micrófono: grabación descartada (${r.reason ?? 'sin audio'})`, info, r.id);
      setState({ kind: 'idle' });
      if (r.reason === 'toque demasiado corto') onError('Mantén pulsado para hablar');
      else if (!r.cancelled) onError('No se ha oído nada. Prueba otra vez, más cerca del micrófono.');
      return;
    }
    setState({ kind: 'transcribing' });
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), TRANSCRIBE_TIMEOUT_MS);
    try {
      const form = new FormData();
      form.append('clientMs', String(info.recordMs)); // antes que el audio: la API lee los campos que preceden al fichero
      form.append('audio', new Blob(r.chunks, { type: mime }), 'nota');
      const sent = Date.now();
      const res = await fetch('/api/transcribe', { method: 'POST', body: form, headers: { 'x-request-id': r.id }, signal: ctrl.signal });
      const body = (await res.json().catch(() => ({}))) as { text?: string; error?: string };
      if (!res.ok) throw new Error(body.error ?? `Error ${res.status}`);
      const text = body.text?.trim() ?? '';
      clog(text ? 'info' : 'warn', text ? 'micrófono: nota transcrita' : 'micrófono: la nota volvió sin texto', { ...info, roundTripMs: Date.now() - sent, chars: text.length }, r.id);
      if (text) onText(text);
      else onError('No se ha oído nada. Prueba otra vez, más cerca del micrófono.');
    } catch (e) {
      const aborted = ctrl.signal.aborted;
      clog('error', aborted ? 'micrófono: la transcripción superó el tiempo límite' : 'micrófono: fallo al enviar o transcribir', { ...info, timeoutMs: aborted ? TRANSCRIBE_TIMEOUT_MS : undefined, ...describeError(e) }, r.id);
      onError(aborted ? 'La transcripción está tardando demasiado (más de 30 s). Prueba otra vez o escríbelo.' : e instanceof Error ? e.message : 'No he podido transcribir la nota de voz');
    } finally {
      clearTimeout(timer);
      setState({ kind: 'idle' });
    }
  }

  const seconds = state.kind === 'recording' ? Math.max(0, Math.floor((now - state.since) / 1000)) : 0;
  const locked = state.kind === 'recording' && state.locked;
  return (
    <>
      {state.kind !== 'idle' && (
        <div className={`absolute inset-y-0 left-0 right-14 z-10 flex items-center gap-3 rounded-2xl border border-line bg-page px-4 text-[14px] ${locked ? '' : 'pointer-events-none'}`}>
          {state.kind === 'recording' ? (
            <>
              <span className="h-2.5 w-2.5 flex-none animate-pulse rounded-full bg-crit" />
              <span className="tabular-nums">{Math.floor(seconds / 60)}:{String(seconds % 60).padStart(2, '0')}</span>
              {locked ? (
                <>
                  <span className="truncate text-muted">🔒 Grabando</span>
                  <button type="button" className="ml-auto flex-none rounded-full px-2 py-1 font-semibold text-crit" onClick={() => stop(true, 'descartó la grabación fijada')} aria-label="Descartar nota de voz">🗑 Descartar</button>
                </>
              ) : (
                <span className={`ml-auto truncate ${state.cancelling ? 'font-semibold text-crit' : 'text-muted'}`}>{state.cancelling ? 'Suelta para descartar' : '‹ Desliza para cancelar · ⌃ fijar'}</span>
              )}
            </>
          ) : (
            <span className="animate-pulse italic text-muted">{state.kind === 'preparing' ? 'Preparando micrófono…' : 'Transcribiendo…'}</span>
          )}
        </div>
      )}
      <div className="relative flex-none">
        {state.kind === 'recording' && !state.locked && (
          <span className="pointer-events-none absolute -top-12 left-1/2 grid h-9 w-9 -translate-x-1/2 place-items-center rounded-full border border-line bg-surface text-[15px] shadow">🔒</span>
        )}
        <button
          type="button"
          aria-label={locked ? 'Terminar y transcribir' : 'Mantén pulsado para dictar'}
          disabled={state.kind === 'transcribing'}
          className={`grid h-11 w-11 touch-none select-none place-items-center rounded-full text-[19px] transition-transform [-webkit-touch-callout:none] ${state.kind === 'recording' && !locked ? 'scale-125 bg-crit text-white' : locked ? 'bg-crit text-white' : state.kind === 'preparing' ? 'scale-110 bg-accent text-accent-ink opacity-70' : 'bg-accent text-accent-ink'}`}
          onPointerDown={(e) => void start(e)}
          onPointerMove={move}
          onPointerUp={onPointerUp}
          onPointerCancel={onPointerCancel}
          onContextMenu={(e) => e.preventDefault()}
        >
          {locked ? '■' : '🎤'}
        </button>
      </div>
    </>
  );
}
