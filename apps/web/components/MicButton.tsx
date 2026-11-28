'use client';
// Botón de nota de voz. Dos formas de usarlo, las dos valen siempre:
//  · Un toque: empieza a grabar sin dedo; otro toque (■) termina y transcribe. 🗑 descarta.
//  · Mantener pulsado, como en WhatsApp: soltar transcribe, deslizar a la izquierda cancela, deslizar arriba fija.
// El texto vuelve a la caja del chat (`onText`) para revisarlo antes de enviar: nunca se envía solo.
// Nada de lo que pinta cambia de tamaño ni empuja a los vecinos: el botón no se mueve mientras se graba.
import { useEffect, useRef, useState } from 'react';
import useSWR from 'swr';
import { fetcher } from '@/lib/api';
import { clog, describeError, newClientId } from '@/lib/clientLog';
import { emptyNoteMessage, MIN_MS, onRelease } from '@/lib/micLogic';
import { acquireMic, releaseMic } from '@/lib/micStream';

const CANCEL_PX = 80; // lo que hay que deslizar a la izquierda para descartar
const LOCK_PX = 70; // lo que hay que deslizar hacia arriba para fijar la grabación
const MAX_MS = 120_000; // el servidor no admite más de 2 minutos
const TAIL_MS = 250; // se sigue grabando un instante tras soltar: si no, se pierde la última sílaba
const TRANSCRIBE_TIMEOUT_MS = 30_000; // sin límite, «Transcribiendo…» se quedaba colgado y ➤ no volvía
const ENABLED_KEY = 'nutrition.voz'; // recuerda que el servidor tiene voz: el botón sale al instante, sin esperar a la red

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

/** `preparing`: pulsado, pero el micro aún no graba (permiso, arranque del grabador). */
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
  /** Ya se pidió parar: MAX_MS, soltar y ocultar la pestaña no deben parar dos veces. */
  stopped: boolean;
  cancelled: boolean;
  locked: boolean;
  /** Con la grabación fijada: el dedo ya se levantó, el siguiente toque la termina. */
  fingerUp: boolean;
  reason?: string;
  id: string;
}

/** Fuera del componente: lo usan efectos que se montan antes de que el botón llegue a pintarse. */
const recordedMs = (r: Rec) => (r.started ? Date.now() - r.since : 0);

export function MicButton({ onText, onError, onActive }: { onText: (t: string) => void; onError: (m: string) => void; onActive: (active: boolean) => void }) {
  const { data } = useSWR<{ enabled: boolean }>('/api/transcribe', fetcher, { revalidateOnFocus: false });
  const [remembered, setRemembered] = useState(false);
  const [state, setState] = useState<State>({ kind: 'idle' });
  const [now, setNow] = useState(0);
  const rec = useRef<Rec | null>(null);

  useEffect(() => {
    try {
      if (data) localStorage.setItem(ENABLED_KEY, data.enabled ? '1' : '0');
      else setRemembered(localStorage.getItem(ENABLED_KEY) === '1');
    } catch {
      /* sin almacenamiento: el botón sale cuando responda el servidor */
    }
  }, [data]);

  useEffect(() => onActive(state.kind !== 'idle'), [state.kind, onActive]);
  useEffect(() => {
    if (state.kind !== 'recording') return;
    const t = setInterval(() => {
      setNow(Date.now());
      if (Date.now() - state.since > MAX_MS) stop(false, 'llegó al máximo de 2 minutos');
    }, 200);
    return () => clearInterval(t);
  }, [state]); // eslint-disable-line react-hooks/exhaustive-deps

  // Pantalla bloqueada o cambio de app a mitad: se cierra la grabación guardando lo que haya.
  useEffect(() => {
    const onHidden = () => {
      const r = rec.current;
      if (document.visibilityState !== 'hidden' || !r || r.stopped) return;
      if (recordedMs(r) >= MIN_MS) stop(false, 'pestaña oculta: se transcribe lo grabado');
      else stop(true, 'pestaña oculta antes de tener audio');
    };
    document.addEventListener('visibilitychange', onHidden);
    return () => document.removeEventListener('visibilitychange', onHidden);
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  // Si el componente desaparece a mitad de una grabación (cambio de pestaña de la app), se apaga el micro.
  useEffect(() => () => {
    const r = rec.current;
    if (r) {
      r.stopped = true;
      r.cancelled = true;
      rec.current = null;
      releaseMic(r.stream, false);
    }
    onActive(false);
  }, [onActive]);

  if (!(data?.enabled ?? remembered) || typeof window === 'undefined' || !navigator.mediaDevices?.getUserMedia || !pickMime()) return null;

  async function start(e: React.PointerEvent<HTMLButtonElement>) {
    if (state.kind !== 'idle' || rec.current) return;
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      /* puntero ya suelto */
    }
    const r: Rec = { chunks: [], startX: e.clientX, startY: e.clientY, since: 0, pressedAt: Date.now(), started: false, stopped: false, cancelled: false, locked: false, fingerUp: false, id: newClientId() };
    rec.current = r;
    setState({ kind: 'preparing' });
    try {
      const { stream, info } = await acquireMic();
      // Se canceló mientras el sistema abría el micro: se deja abierto un rato para que el siguiente intento sea inmediato.
      if (rec.current !== r) return releaseMic(stream, true);
      r.stream = stream;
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
      clog(info.bluetooth ? 'warn' : 'info', info.bluetooth ? 'micrófono: grabando por Bluetooth (no hay otro micro que elegir)' : 'micrófono: grabando', { prepareMs: Date.now() - r.pressedAt, mime: recorder.mimeType, mic: info.label, sampleRate: info.sampleRate, reused: info.reused, avoidedBluetooth: info.avoidedBluetooth }, r.id);
    } catch (err) {
      if (rec.current === r) {
        rec.current = null;
        setState({ kind: 'idle' });
      }
      releaseMic(r.stream, false);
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

  function lock(r: Rec, fingerUp: boolean) {
    r.locked = true;
    r.fingerUp = fingerUp;
    vibrate(20);
    setState((s) => (s.kind === 'recording' ? { ...s, locked: true, cancelling: false } : s));
  }

  function move(e: React.PointerEvent) {
    const r = rec.current;
    if (!r || r.locked || r.stopped || state.kind !== 'recording') return;
    if (r.startY - e.clientY > LOCK_PX) return lock(r, false);
    const cancelling = r.startX - e.clientX > CANCEL_PX;
    if (cancelling !== state.cancelling) setState({ ...state, cancelling });
  }

  function stop(cancel: boolean, reason?: string) {
    const r = rec.current;
    if (!r || r.stopped) return;
    r.stopped = true;
    const ms = recordedMs(r);
    r.cancelled = cancel || ms < MIN_MS;
    r.reason = reason ?? (cancel ? 'descartada' : ms < MIN_MS ? 'demasiado corta' : undefined);
    const recorder = r.recorder;
    if (recorder && recorder.state !== 'inactive') {
      if (r.cancelled) return recorder.stop(); // → finish()
      setState({ kind: 'transcribing' });
      setTimeout(() => recorder.state !== 'inactive' && recorder.stop(), TAIL_MS); // → finish()
      return;
    }
    // Aún preparando: start() lo verá al volver de abrir el micro.
    rec.current = null;
    releaseMic(r.stream, true);
    setState({ kind: 'idle' });
    clog('info', `micrófono: se dejó antes de grabar (${r.reason})`, { waitMs: Date.now() - r.pressedAt }, r.id);
  }

  function onPointerUp() {
    const r = rec.current;
    if (!r || r.stopped) return;
    const action = onRelease({ locked: r.locked, fingerUp: r.fingerUp, heldMs: Date.now() - r.pressedAt, started: r.started, cancelling: state.kind === 'recording' && state.cancelling });
    if (action === 'ignore') r.fingerUp = true;
    else if (action === 'lock') lock(r, true);
    else if (action === 'cancel') stop(true, 'deslizó para cancelar');
    else if (action === 'not-ready') {
      stop(true, 'soltó antes de que el micro arrancara');
      onError('El micrófono no había arrancado todavía. Toca 🎤 una vez y habla: ya está listo.');
    } else stop(false);
  }

  // Samsung Internet lanza pointercancel con gestos del sistema: no es «cancelar», la grabación sigue fijada
  // y se termina con ■ (antes se perdía o se cortaba a mitad de frase).
  function onPointerCancel() {
    const r = rec.current;
    if (!r || r.stopped) return;
    if (!r.locked) clog('info', 'micrófono: el navegador canceló el gesto; la grabación queda fijada', { recordMs: recordedMs(r) }, r.id);
    lock(r, true);
  }

  async function finish(r: Rec, mime: string) {
    if (rec.current === r) rec.current = null;
    releaseMic(r.stream, true);
    const bytes = r.chunks.reduce((s, c) => s + c.size, 0);
    const info = { mime, recordMs: recordedMs(r), bytes, chunks: r.chunks.length, locked: r.locked };
    if (r.cancelled || !r.chunks.length) {
      clog(!r.chunks.length && !r.cancelled ? 'warn' : 'info', `micrófono: grabación descartada (${r.reason ?? 'sin audio'})`, info, r.id);
      setState({ kind: 'idle' });
      if (r.reason === 'demasiado corta') onError('Ha sido demasiado corto. Toca 🎤, habla y toca ■ al terminar.');
      else if (!r.cancelled) onError('El micrófono no ha grabado nada. Prueba otra vez.');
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
      const body = (await res.json().catch(() => ({}))) as { text?: string; error?: string; reason?: string; narrowband?: boolean };
      if (!res.ok) throw new Error(body.error ?? `Error ${res.status}`);
      const text = body.text?.trim() ?? '';
      clog(text ? 'info' : 'warn', text ? 'micrófono: nota transcrita' : 'micrófono: la nota volvió sin texto', { ...info, roundTripMs: Date.now() - sent, chars: text.length, reason: body.reason, narrowband: body.narrowband || undefined }, r.id);
      if (text) onText(text);
      else onError(emptyNoteMessage(body));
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
  const tone = state.kind === 'recording' ? 'bg-crit text-white ring-4 ring-crit/25' : state.kind === 'idle' ? 'bg-accent text-accent-ink' : 'bg-accent text-accent-ink opacity-60';
  return (
    <>
      {state.kind !== 'idle' && (
        <div className={`absolute inset-y-0 left-0 right-[52px] z-10 flex items-center gap-3 overflow-hidden rounded-2xl border border-line bg-page px-4 text-[14px] ${locked ? '' : 'pointer-events-none'}`}>
          {state.kind === 'recording' ? (
            <>
              <span className="h-2.5 w-2.5 flex-none animate-pulse rounded-full bg-crit" />
              <span className="flex-none tabular-nums">{Math.floor(seconds / 60)}:{String(seconds % 60).padStart(2, '0')}</span>
              {locked ? (
                <>
                  <span className="truncate text-muted">Grabando · ■ para terminar</span>
                  <button type="button" className="ml-auto flex-none rounded-full px-2 py-1 font-semibold text-crit" onClick={() => stop(true, 'descartó la grabación')} aria-label="Descartar nota de voz">🗑 Descartar</button>
                </>
              ) : (
                <span className={`ml-auto truncate ${state.cancelling ? 'font-semibold text-crit' : 'text-muted'}`}>{state.cancelling ? 'Suelta para descartar' : '‹ Desliza para cancelar'}</span>
              )}
            </>
          ) : (
            <span className="animate-pulse truncate italic text-muted">{state.kind === 'preparing' ? 'Abriendo micrófono…' : 'Transcribiendo…'}</span>
          )}
        </div>
      )}
      <button
        type="button"
        aria-label={locked ? 'Terminar y transcribir' : 'Toca para dictar (o mantén pulsado)'}
        disabled={state.kind === 'transcribing'}
        className={`grid h-11 w-11 flex-none touch-none select-none place-items-center rounded-full text-[19px] [-webkit-touch-callout:none] ${tone}`}
        onPointerDown={(e) => void start(e)}
        onPointerMove={move}
        onPointerUp={onPointerUp}
        onPointerCancel={onPointerCancel}
        onContextMenu={(e) => e.preventDefault()}
      >
        {locked ? '■' : '🎤'}
      </button>
    </>
  );
}
