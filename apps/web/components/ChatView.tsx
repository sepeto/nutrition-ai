'use client';
// Pestaña Chat: conversación con el orquestador, fotos, y los artefactos que devuelven los agentes
// (tarjetas de comida, respuestas rápidas y propuestas de regla). Incluye la caja de escribir (crece hasta 3 renglones,
// guarda el borrador), la bandeja de fotos, los chips de «lo de siempre» (registran una comida habitual con un toque,
// sin modelo) y la recuperación de la respuesta cuando el móvil corta la conexión.
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import useSWR, { mutate } from 'swr';
import { AGENT_LABEL, modelLabel, type Artifact, type ChatMessageDTO, type LearningDTO, type UsualMealDTO } from '@nutrition/shared';
import { ChatNetworkError, fetcher, repeatMeal, send, shrinkImage, streamChat, useMe } from '@/lib/api';
import { appendDictation, enterSends, isSupportedPhotoType, sendBlocker, turnState, usualChips } from '@/lib/chatLogic';
import { clog, describeError, newClientId } from '@/lib/clientLog';
import { int } from '@/lib/format';
import { turnHash } from '@/lib/navLogic';
import { MealCardById } from './MealCard';
import { MicButton } from './MicButton';
import { PhotoPicker } from './PhotoPicker';
import { WorkoutCardById } from './WorkoutCard';

const MESSAGES = '/api/chat/messages';

function LearningCard({ id }: { id: string }) {
  const { data } = useSWR<LearningDTO>(`/api/learnings/${id}`, fetcher);
  if (!data) return null;
  const decide = (accept: boolean) => send('POST', `/api/learnings/${id}/decision`, { accept }).then(() => mutate(`/api/learnings/${id}`));
  return (
    <div className="rounded-2xl border border-line bg-surface px-3.5 py-2.5">
      <div className="border-l-[3px] border-accent pl-2.5">
        <div className="text-xs font-bold uppercase tracking-wide text-muted">
          Aprendizaje propuesto · {data.scope === 'FOOD' ? 'sobre el alimento, para todos los usuarios' : 'solo para ti'}
        </div>
        <div className="font-semibold">{data.title}</div>
        <div>{data.rule}</div>
        <div className="mt-1 text-[12.5px] text-muted">Por qué: {data.evidence}</div>
      </div>
      <div className="mt-2 flex flex-wrap gap-2">
        {data.status === 'PROPOSED' ? (
          <>
            <button className="btn btn-primary" onClick={() => decide(true)}>Validar regla</button>
            <button className="btn" onClick={() => decide(false)}>Descartar</button>
          </>
        ) : (
          <span className={`chip ${data.status === 'ACCEPTED' ? '!text-good' : ''}`}>{data.status === 'ACCEPTED' ? '✓ Guardada como regla' : 'Descartada'}</span>
        )}
      </div>
    </div>
  );
}

function Artifacts({ items, onChoice }: { items: Artifact[]; onChoice?: (text: string) => void }) {
  return (
    <>
      {items.map((a, i) => {
        if (a.type === 'meal') return <MealCardById key={i} id={a.mealId} />;
        if (a.type === 'learning') return <LearningCard key={i} id={a.learningId} />;
        if (a.type === 'workout') return <WorkoutCardById key={i} id={a.workoutId} />;
        // Las respuestas rápidas solo sirven mientras son la última intervención.
        return onChoice ? (
          <div key={i} className="flex flex-wrap gap-2">
            {a.options.map((o, j) => <button key={o} className={`btn ${j === 0 ? 'btn-primary' : ''}`} onClick={() => onChoice(o)}>{o}</button>)}
          </div>
        ) : null;
      })}
    </>
  );
}

function Message({ m, onChoice }: { m: ChatMessageDTO; onChoice?: (text: string) => void }) {
  const me = useMe(); // el mapa del turno es de Monitor: solo para administradores
  if (m.role === 'USER') {
    return (
      <div className="flex max-w-[88%] flex-col items-end gap-1 self-end">
        {m.photoUrls.map((u) => <img key={u} src={u} alt="Foto enviada" className="max-h-[220px] rounded-2xl border border-line object-cover" />)}
        {m.text && <div className="whitespace-pre-wrap rounded-[16px_16px_4px_16px] bg-accent px-3.5 py-2 text-accent-ink">{m.text}</div>}
      </div>
    );
  }
  return (
    <div className="flex w-full max-w-[94%] flex-col gap-1.5 md:max-w-[88%]">
      {m.agents.length > 0 && (
        <div className="flex flex-wrap items-center gap-x-2 text-[11.5px] font-semibold text-muted">
          <span>{m.agents.map((a) => `${AGENT_LABEL[a.agent] ?? a.agent} · ${modelLabel(a.model)}`).join('  →  ')}</span>
          {m.turnId && me?.isAdmin && <a className="text-accent" href={turnHash(m.turnId)}>Ver cómo lo procesé ›</a>}
        </div>
      )}
      {m.text && <div className="whitespace-pre-wrap rounded-[16px_16px_16px_4px] border border-line bg-surface px-3.5 py-2">{m.text}</div>}
      <Artifacts items={m.artifacts} onChoice={onChoice} />
    </div>
  );
}


interface Pending {
  text: string;
  previews: string[];
  status: string;
  artifacts: Artifact[];
  /** Mensajes que ya estaban antes de enviar. Los nuevos se ocultan mientras hay uno en curso: si no, el mensaje
   *  del usuario salía dos veces (el guardado, que llega por el canal de avisos, y el de esta burbuja provisional). */
  known: Set<string>;
}

/** Foto de la bandeja. Entra al instante con la miniatura del original (`preparing`) y pasa a `ready` al comprimirse. */
interface TrayPhoto {
  id: string;
  url: string;
  blob?: Blob;
  status: 'preparing' | 'ready';
}

/** Aviso que no es un error: «tu respuesta se está preparando», «respuesta lista». */
interface Notice {
  text: string;
  tone: 'soft' | 'ok';
}

type Recovery = 'answered' | 'not-received' | 'timeout';

const MAX_PHOTOS = 4;
const DRAFT_KEY = 'chat:borrador';
const ONE_LINE_PX = 44; // alto de la caja con un renglón (24 px de línea + 20 de relleno)
const MAX_BOX_PX = 94; // tres renglones + borde; a partir de ahí, scroll

// Borrador en sessionStorage: Android a veces mata la pestaña al abrir la cámara y se perdía lo escrito.
function readDraft(): string {
  try {
    return sessionStorage.getItem(DRAFT_KEY) ?? '';
  } catch {
    return '';
  }
}
function writeDraft(t: string) {
  try {
    if (t) sessionStorage.setItem(DRAFT_KEY, t);
    else sessionStorage.removeItem(DRAFT_KEY);
  } catch {
    /* modo privado o almacenamiento bloqueado: sin borrador */
  }
}

/** Espera `ms`, o menos si la pestaña vuelve a estar a la vista (Android congela los temporizadores en segundo plano). */
function nextCheck(ms: number): Promise<void> {
  return new Promise((resolve) => {
    const done = () => {
      clearTimeout(t);
      document.removeEventListener('visibilitychange', onVisible);
      resolve();
    };
    const onVisible = () => document.visibilityState === 'visible' && done();
    const t = setTimeout(done, ms);
    document.addEventListener('visibilitychange', onVisible);
  });
}

/**
 * Tras un corte de red, ¿llegó el mensaje? El servidor termina el turno aunque el móvil se desconecte, así que se
 * consulta el historial hasta ver la respuesta. Solo cuentan los intentos con la pestaña a la vista: con ella oculta
 * el móvil congela todo y gastarlos ahí daba «timeout» justo al volver. Si a los ~9 s visibles ni siquiera está el
 * mensaje del usuario (y la petición no llegó a abrir respuesta), no llegó.
 */
async function recoverTurn(known: Set<string>, text: string, hadPhotos: boolean, reachedServer: boolean): Promise<Recovery> {
  let visibleTries = 0;
  for (let i = 0; i < 200 && visibleTries < 40; i++) {
    await nextCheck(3000);
    const visible = document.visibilityState === 'visible';
    const list = (await fetcher(MESSAGES).catch(() => null)) as ChatMessageDTO[] | null;
    if (visible) visibleTries++;
    if (!list) continue; // sigue sin red: se reintenta
    const state = turnState(list, known, text, hadPhotos);
    if (state === 'answered') return 'answered';
    if (state === 'missing' && !reachedServer && visibleTries >= 3) return 'not-received';
  }
  return 'timeout';
}

export function ChatView() {
  const { data: messages } = useSWR<ChatMessageDTO[]>(MESSAGES, fetcher);
  const { data: usual } = useSWR<UsualMealDTO[]>('/api/meals/usual', fetcher);
  /** Comida habitual que se está registrando (un toque cada vez). */
  const [repeating, setRepeating] = useState<string | null>(null);
  const [text, setText] = useState('');
  const [photos, setPhotos] = useState<TrayPhoto[]>([]);
  const [pending, setPending] = useState<Pending | null>(null);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState<Notice | null>(null);
  const [tall, setTall] = useState(false);
  const listRef = useRef<HTMLDivElement>(null);
  const boxRef = useRef<HTMLTextAreaElement>(null);
  /** Guardia síncrona: dos toques seguidos en ➤ llegan antes de que React pinte `pending`. */
  const sendingRef = useRef(false);
  /** Las fotos se comprimen de una en una (en paralelo, varias fotos de 12 MB tumbaban la memoria del móvil). */
  const compressChain = useRef<Promise<void>>(Promise.resolve());
  /** Copia síncrona de la bandeja: la compresión termina más tarde y necesita saber si la foto sigue ahí. */
  const photosRef = useRef<TrayPhoto[]>([]);
  /** Turno que dio «timeout»: cuando su respuesta aparezca se avisa «Respuesta lista». */
  const waitingRef = useRef<{ known: Set<string>; text: string; hadPhotos: boolean } | null>(null);
  const noticeTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const [recording, setRecording] = useState(false);
  // Al empezar una nota nueva se borra el aviso de la anterior: si no, parecía que seguía fallando.
  const onActive = useCallback((a: boolean) => {
    setRecording(a);
    if (a) setError('');
  }, []);
  // La nota de voz se añade a lo que ya hubiera escrito, y se queda en la caja para revisarla antes de enviar.
  const onVoice = useCallback((t: string) => setText((prev) => appendDictation(prev, t)), []);

  const updatePhotos = useCallback((fn: (p: TrayPhoto[]) => TrayPhoto[]) => {
    photosRef.current = fn(photosRef.current);
    setPhotos(photosRef.current);
  }, []);

  const showNotice = useCallback((n: Notice | null, ms?: number) => {
    clearTimeout(noticeTimer.current);
    setNotice(n);
    if (n && ms) noticeTimer.current = setTimeout(() => setNotice(null), ms);
  }, []);

  useEffect(() => {
    listRef.current?.scrollTo({ top: listRef.current.scrollHeight });
  }, [messages?.length, pending?.status, pending?.artifacts.length, notice]);

  // Borrador: se restaura al abrir y se guarda a cada cambio.
  const draftLoaded = useRef(false);
  useEffect(() => {
    const d = readDraft();
    if (d) setText((t) => t || d);
    draftLoaded.current = true;
  }, []);
  useEffect(() => {
    if (draftLoaded.current) writeDraft(text);
  }, [text]);

  // Al volver a la app se recarga el chat al momento: la respuesta aparece en cuanto miras, no minutos después.
  useEffect(() => {
    const onVisible = () => {
      if (document.visibilityState === 'visible') void mutate(MESSAGES);
    };
    document.addEventListener('visibilitychange', onVisible);
    return () => document.removeEventListener('visibilitychange', onVisible);
  }, []);

  // Respuesta que llegó después del aviso suave: «Respuesta lista».
  useEffect(() => {
    const w = waitingRef.current;
    if (!w || !messages) return;
    if (turnState(messages, w.known, w.text, w.hadPhotos) === 'answered') {
      waitingRef.current = null;
      showNotice({ text: 'Respuesta lista ✓', tone: 'ok' }, 5000);
    }
  }, [messages, showNotice]);

  // Al salir de la pestaña se liberan las miniaturas que queden en la bandeja.
  useEffect(() => () => {
    photosRef.current.forEach((p) => URL.revokeObjectURL(p.url));
    clearTimeout(noticeTimer.current);
  }, []);

  // Caja que crece de 1 a 3 renglones. `field-sizing: content` lo hace solo; si el navegador no lo sabe, con scrollHeight.
  useLayoutEffect(() => {
    const el = boxRef.current;
    if (!el) return;
    if (typeof CSS === 'undefined' || !CSS.supports('field-sizing', 'content')) {
      el.style.height = 'auto';
      const border = el.offsetHeight - el.clientHeight;
      el.style.height = `${Math.min(el.scrollHeight + border, MAX_BOX_PX)}px`;
    }
    setTall(el.scrollHeight > ONE_LINE_PX + 6);
  }, [text]);

  async function preparePhoto(id: string, file: File, provisionalUrl: string) {
    if (!photosRef.current.some((p) => p.id === id)) return; // la quitó antes de que le tocara
    const blob = await shrinkImage(file);
    if (!photosRef.current.some((p) => p.id === id)) return; // la quitó mientras se comprimía (su miniatura ya se liberó)
    if (!isSupportedPhotoType(blob.type)) {
      URL.revokeObjectURL(provisionalUrl);
      updatePhotos((p) => p.filter((x) => x.id !== id));
      const format = blob.type || file.name.split('.').pop()?.toUpperCase() || 'desconocido';
      clog('warn', 'chat: foto en formato no admitido', { type: blob.type, name: file.name, kb: Math.round(file.size / 1024) });
      setError(`No puedo leer esta foto (formato ${format}). Hazle una captura de pantalla o elige otra en JPEG.`);
      return;
    }
    const url = URL.createObjectURL(blob);
    URL.revokeObjectURL(provisionalUrl);
    updatePhotos((p) => p.map((x) => (x.id === id ? { ...x, url, blob, status: 'ready' } : x)));
  }

  function addPhotos(files: FileList | null) {
    if (!files?.length) return;
    setError('');
    const room = MAX_PHOTOS - photosRef.current.length;
    if (files.length > room) setError(`Como mucho ${MAX_PHOTOS} fotos por mensaje.`);
    const entries = [...files].slice(0, Math.max(0, room)).map((file) => ({ file, id: newClientId(), url: URL.createObjectURL(file) }));
    // Miniatura provisional al instante (la del original); ➤ queda bloqueado hasta que termine de comprimirse.
    updatePhotos((p) => [...p, ...entries.map(({ id, url }) => ({ id, url, status: 'preparing' as const }))]);
    for (const e of entries) {
      compressChain.current = compressChain.current
        .then(() => preparePhoto(e.id, e.file, e.url))
        .catch((err) => clog('error', 'chat: fallo al preparar la foto', describeError(err)));
    }
  }

  function removePhoto(id: string) {
    const p = photosRef.current.find((x) => x.id === id);
    if (p) URL.revokeObjectURL(p.url);
    updatePhotos((list) => list.filter((x) => x.id !== id));
  }

  /**
   * Envía el mensaje. Con `fromChoice` (respuesta rápida) se envía solo ese texto y el borrador de la caja
   * (texto y fotos) se deja como estaba.
   */
  async function submit(message: string, opts: { fromChoice?: boolean } = {}) {
    const fromChoice = !!opts.fromChoice;
    const attached = fromChoice ? [] : photosRef.current;
    const blocker = sendBlocker({ text: message, photos: attached, pending: !!pending, sending: sendingRef.current, recording });
    if (blocker) {
      if (blocker === 'preparing') setError('Espera un momento: la foto se está preparando.');
      return;
    }
    sendingRef.current = true;
    const clientId = newClientId();
    const started = Date.now();
    const known = new Set((messages ?? []).map((m) => m.id));
    const blobs = attached.map((p) => p.blob).filter((b): b is Blob => !!b);
    setError('');
    showNotice(null);
    waitingRef.current = null;
    if (!fromChoice) {
      setText('');
      writeDraft('');
      updatePhotos(() => []);
    }
    setPending({ text: message, previews: attached.map((p) => p.url), status: 'Enviando…', artifacts: [], known });
    clog('info', 'chat: mensaje enviado', { chars: message.length, photos: blobs.length, photoKb: Math.round(blobs.reduce((s, b) => s + b.size, 0) / 1024), fromChoice }, clientId);
    let lastStatus = '';
    let restored = false;
    /** Devuelve texto y fotos a la caja para reenviarlos (no en una respuesta rápida: no se pisa el borrador). */
    const restore = () => {
      if (fromChoice || restored) return;
      restored = true;
      setText((t) => (t.trim() ? t : message));
      updatePhotos((p) => {
        const merged = [...attached, ...p];
        merged.slice(MAX_PHOTOS).forEach((x) => URL.revokeObjectURL(x.url));
        return merged.slice(0, MAX_PHOTOS);
      });
    };
    try {
      let serverError = false;
      await streamChat(message, blobs, (e) => {
        if (e.type === 'status') {
          lastStatus = `${e.agent}: ${e.text}`;
          setPending((p) => p && { ...p, status: `${AGENT_LABEL[e.agent] ?? e.agent} · ${e.text}…` });
        }
        if (e.type === 'artifact') setPending((p) => p && { ...p, artifacts: [...p.artifacts, e.artifact] });
        if (e.type === 'error') {
          serverError = true;
          setError(e.message);
          clog('error', 'chat: el servidor respondió con error', { message: e.message, ms: Date.now() - started }, clientId);
        }
      }, clientId);
      if (serverError) restore();
    } catch (e) {
      const phase = e instanceof ChatNetworkError ? e.phase : 'unknown';
      clog(phase === 'http' ? 'error' : 'warn', 'chat: fallo de red o respuesta cortada', { phase, status: e instanceof ChatNetworkError ? e.status : undefined, ms: Date.now() - started, lastStatus, ...describeError(e) }, clientId);
      if (phase === 'send' || phase === 'stream') {
        setPending((p) => p && { ...p, status: 'Se cortó la conexión. Recuperando la respuesta…' });
        const outcome = await recoverTurn(known, message, attached.length > 0, phase === 'stream');
        clog(outcome === 'answered' ? 'info' : 'warn', `chat: recuperación tras el corte → ${outcome}`, { ms: Date.now() - started }, clientId);
        if (outcome === 'answered') showNotice({ text: 'Respuesta lista ✓ (se recuperó tras el corte de conexión)', tone: 'ok' }, 5000);
        else if (outcome === 'not-received') {
          restore();
          setError('El mensaje no llegó al servidor. Revisa la conexión y vuelve a enviarlo.');
        } else {
          // El servidor sigue y guarda el turno aunque el móvil corte: no es un error, la respuesta llegará sola.
          waitingRef.current = { known, text: message, hadPhotos: attached.length > 0 };
          showNotice({ text: 'Tu respuesta se está preparando… Aparecerá aquí sola en cuanto esté.', tone: 'soft' });
        }
      } else {
        // 400 / 413 / 502…: el mensaje no se procesó, se devuelve a la caja tal cual.
        restore();
        setError(e instanceof Error ? e.message : 'Error de conexión');
      }
    } finally {
      await mutate(MESSAGES);
      setPending(null);
      if (!restored) attached.forEach((p) => URL.revokeObjectURL(p.url)); // la burbuja provisional ya no las usa
      sendingRef.current = false;
    }
  }

  /** «Lo de siempre»: registra la comida sin modelo. Los mensajes y la tarjeta los guarda el servidor y llegan solos. */
  async function repeat(m: UsualMealDTO) {
    if (repeating || sendingRef.current) return;
    setRepeating(m.mealId);
    setError('');
    try {
      await repeatMeal(m.mealId);
    } catch (e) {
      clog('warn', 'chat: no se pudo repetir la comida habitual', describeError(e));
      setError(e instanceof Error ? e.message : 'No se pudo registrar');
    } finally {
      await mutate(MESSAGES);
      setRepeating(null);
    }
  }

  function onKeyDown(e: React.KeyboardEvent<HTMLTextAreaElement>) {
    const coarse = typeof window !== 'undefined' && window.matchMedia?.('(pointer: coarse)').matches;
    if (enterSends({ key: e.key, shiftKey: e.shiftKey, isComposing: e.nativeEvent.isComposing }, coarse)) {
      e.preventDefault();
      void submit(text);
    }
  }

  const last = messages?.at(-1);
  const preparing = photos.some((p) => p.status === 'preparing');
  const blocked = sendBlocker({ text, photos, pending: !!pending, sending: false, recording }) !== null;
  // Como en WhatsApp: con la caja vacía, micrófono (también con fotos: 🎤 y ➤ a la vez); con texto, solo enviar.
  // El micro va siempre en el extremo derecho y ➤ (si lo hay) a su izquierda: al empezar a grabar no se mueve nada,
  // la capa del micro tapa la fila y ➤ queda debajo, desactivado. Si no hay voz en el servidor, MicButton no pinta nada.
  const showMic = !text.trim() || recording;
  const showSend = text.trim() || photos.length > 0;
  const chips = usualChips(usual, { text, photos, pending: !!pending, recording });
  return (
    <div className="flex h-full flex-col">
      <div ref={listRef} className="relative mx-auto flex min-h-0 w-full max-w-[760px] flex-1 flex-col gap-3 overflow-y-auto p-4">
        {messages?.length === 0 && !pending && (
          <div className="m-auto max-w-[320px] text-center text-ink2">
            <div className="text-4xl">📷</div>
            <p className="mt-2 font-semibold text-ink">Haz una foto a lo que comes</p>
            <p className="text-[13.5px]">o escríbelo. Lo registro, calculo los macros y te digo cómo va el día. Después puedes corregir cualquier cantidad.</p>
          </div>
        )}
        {messages?.filter((m) => !pending || pending.known.has(m.id)).map((m) => <Message key={m.id} m={m} onChoice={m === last && !pending ? (t) => void submit(t, { fromChoice: true }) : undefined} />)}
        {pending && (
          <>
            <div className="flex max-w-[88%] flex-col items-end gap-1 self-end">
              {pending.previews.map((u) => <img key={u} src={u} alt="" className="max-h-[220px] rounded-2xl border border-line object-cover" />)}
              {pending.text && <div className="whitespace-pre-wrap rounded-[16px_16px_4px_16px] bg-accent px-3.5 py-2 text-accent-ink">{pending.text}</div>}
            </div>
            <div className="flex w-full max-w-[94%] flex-col gap-1.5 md:max-w-[88%]">
              <div className="w-fit animate-pulse rounded-[16px_16px_16px_4px] border border-line bg-surface px-3.5 py-2 italic text-muted">{pending.status}</div>
              <Artifacts items={pending.artifacts.filter((a) => a.type !== 'choices')} />
            </div>
          </>
        )}
        {notice && <div className={`self-center rounded-xl bg-surface2 px-3 py-1.5 text-[13px] ${notice.tone === 'ok' ? 'text-good' : 'text-muted'}`}>{notice.text}</div>}
        {error && <div className="self-center rounded-xl bg-surface2 px-3 py-1.5 text-[13px] text-crit">{error}</div>}
      </div>

      <form className="mx-auto w-full max-w-[760px] border-t border-line bg-surface px-4 py-2.5" onSubmit={(e) => { e.preventDefault(); void submit(text); }}>
        {chips.length > 0 && (
          <div className="-mx-4 mb-2 flex gap-2 overflow-x-auto px-4 [scrollbar-width:none]" aria-label="Lo de siempre">
            {chips.map((m) => (
              <button key={m.mealId} type="button" disabled={repeating !== null} onClick={() => void repeat(m)}
                className={`flex-none whitespace-nowrap rounded-full border border-line bg-page px-3 py-1.5 text-[13px] font-semibold text-ink2 ${repeating === m.mealId ? 'animate-pulse' : ''}`}>
                ⭐ {m.name} <span className="font-normal text-muted">· {int(m.totals.kcal)} kcal</span>
              </button>
            ))}
          </div>
        )}
        {photos.length > 0 && (
          <div className="mb-2 flex items-center gap-2">
            {photos.map((p) => (
              <div key={p.id} className="relative">
                <img src={p.url} alt="" className={`h-16 w-16 rounded-xl border border-line object-cover ${p.status === 'preparing' ? 'opacity-60' : ''}`} />
                {p.status === 'preparing' ? (
                  <span className="absolute inset-x-0 bottom-0 animate-pulse rounded-b-xl bg-ink/60 text-center text-[10.5px] leading-4 text-page">Preparando…</span>
                ) : (
                  <span className="absolute bottom-1 left-1 grid h-4 w-4 place-items-center rounded-full bg-good text-[10px] text-white" aria-label="Foto lista">✓</span>
                )}
                <button type="button" aria-label="Quitar foto" className="absolute -right-1.5 -top-1.5 grid h-5 w-5 place-items-center rounded-full bg-ink text-xs text-page" onClick={() => removePhoto(p.id)}>×</button>
              </div>
            ))}
            {preparing && <span className="text-[12.5px] text-muted">Preparando foto…</span>}
          </div>
        )}
        <div className="relative flex items-end gap-2">
          <PhotoPicker onFiles={addPhotos} />
          <textarea
            ref={boxRef}
            rows={1}
            className={`max-h-[94px] min-h-11 min-w-0 flex-1 resize-none overflow-y-auto border border-line bg-page px-4 py-2.5 leading-6 outline-none [field-sizing:content] focus:border-accent ${tall ? 'rounded-2xl' : 'rounded-full'}`}
            value={text}
            onChange={(e) => {
              setText(e.target.value);
              if (error) setError('');
            }}
            onKeyDown={onKeyDown}
            placeholder="Escribe o envía una foto…"
            autoComplete="off"
            aria-label="Mensaje"
          />
          {showSend && (
            <button className="grid h-11 w-11 flex-none place-items-center rounded-full bg-accent text-[19px] text-accent-ink disabled:opacity-50" disabled={blocked} aria-label={preparing ? 'Preparando la foto' : 'Enviar'}>➤</button>
          )}
          {showMic && <MicButton onText={onVoice} onError={setError} onActive={onActive} />}
        </div>
      </form>
    </div>
  );
}
