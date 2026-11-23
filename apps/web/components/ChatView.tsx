'use client';
// Pestaña Chat: conversación con el orquestador, fotos, y los artefactos que devuelven los agentes
// (tarjetas de comida, respuestas rápidas y propuestas de regla).
import { useCallback, useEffect, useRef, useState } from 'react';
import useSWR, { mutate } from 'swr';
import { AGENT_LABEL, modelLabel, type Artifact, type ChatMessageDTO, type LearningDTO } from '@nutrition/shared';
import { fetcher, send, shrinkImage, streamChat, useMe } from '@/lib/api';
import { MealCardById } from './MealCard';
import { MicButton } from './MicButton';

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
          {m.turnId && me?.isAdmin && <a className="text-accent" href={`#observability/turn/${m.turnId}`}>Ver cómo lo procesé ›</a>}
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
}

export function ChatView() {
  const { data: messages } = useSWR<ChatMessageDTO[]>(MESSAGES, fetcher);
  const [text, setText] = useState('');
  const [photos, setPhotos] = useState<{ blob: Blob; url: string }[]>([]);
  const [pending, setPending] = useState<Pending | null>(null);
  const [error, setError] = useState('');
  const listRef = useRef<HTMLDivElement>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const [recording, setRecording] = useState(false);
  const onActive = useCallback((a: boolean) => setRecording(a), []);
  // La nota de voz se añade a lo que ya hubiera escrito, y se queda en la caja para revisarla antes de enviar.
  const onVoice = useCallback((t: string) => setText((prev) => (prev.trim() ? `${prev.trimEnd()} ${t}` : t)), []);

  useEffect(() => {
    listRef.current?.scrollTo({ top: listRef.current.scrollHeight });
  }, [messages?.length, pending?.status, pending?.artifacts.length]);

  async function addPhotos(files: FileList | null) {
    if (!files) return;
    const added = await Promise.all([...files].slice(0, 4).map(async (f) => {
      const blob = await shrinkImage(f);
      return { blob, url: URL.createObjectURL(blob) };
    }));
    setPhotos((p) => [...p, ...added].slice(0, 4));
  }

  async function submit(message: string, attached = photos) {
    if (pending || (!message.trim() && !attached.length)) return;
    setError('');
    setText('');
    setPhotos([]);
    setPending({ text: message, previews: attached.map((p) => p.url), status: 'Enviando…', artifacts: [] });
    try {
      await streamChat(message, attached.map((p) => p.blob), (e) => {
        if (e.type === 'status') setPending((p) => p && { ...p, status: `${AGENT_LABEL[e.agent] ?? e.agent} · ${e.text}…` });
        if (e.type === 'artifact') setPending((p) => p && { ...p, artifacts: [...p.artifacts, e.artifact] });
        if (e.type === 'error') setError(e.message);
      });
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Error de conexión');
    }
    await mutate(MESSAGES);
    setPending(null);
  }

  const last = messages?.at(-1);
  return (
    <div className="flex h-full flex-col">
      <div ref={listRef} className="mx-auto flex w-full max-w-[760px] flex-1 flex-col gap-3 overflow-y-auto p-4">
        {messages?.length === 0 && !pending && (
          <div className="m-auto max-w-[320px] text-center text-ink2">
            <div className="text-4xl">📷</div>
            <p className="mt-2 font-semibold text-ink">Haz una foto a lo que comes</p>
            <p className="text-[13.5px]">o escríbelo. Lo registro, calculo los macros y te digo cómo va el día. Después puedes corregir cualquier cantidad.</p>
          </div>
        )}
        {messages?.map((m) => <Message key={m.id} m={m} onChoice={m === last && !pending ? (t) => submit(t, []) : undefined} />)}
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
        {error && <div className="self-center rounded-xl bg-surface2 px-3 py-1.5 text-[13px] text-crit">{error}</div>}
      </div>

      <form className="mx-auto w-full max-w-[760px] border-t border-line bg-surface px-4 py-2.5" onSubmit={(e) => { e.preventDefault(); void submit(text); }}>
        {photos.length > 0 && (
          <div className="mb-2 flex gap-2">
            {photos.map((p) => (
              <div key={p.url} className="relative">
                <img src={p.url} alt="" className="h-16 w-16 rounded-xl border border-line object-cover" />
                <button type="button" aria-label="Quitar foto" className="absolute -right-1.5 -top-1.5 grid h-5 w-5 place-items-center rounded-full bg-ink text-xs text-page" onClick={() => setPhotos(photos.filter((x) => x !== p))}>×</button>
              </div>
            ))}
          </div>
        )}
        <div className="relative flex gap-2">
          <input ref={fileRef} type="file" accept="image/*" multiple hidden onChange={(e) => { void addPhotos(e.target.files); e.target.value = ''; }} />
          <button type="button" className="grid h-11 w-11 flex-none place-items-center rounded-full border border-line bg-surface text-[19px]" onClick={() => fileRef.current?.click()} aria-label="Adjuntar foto">📷</button>
          <input className="min-w-0 flex-1 rounded-full border border-line bg-page px-4 py-2.5 outline-none focus:border-accent" value={text} onChange={(e) => setText(e.target.value)} placeholder="Escribe o envía una foto…" autoComplete="off" />
          {/* Como en WhatsApp: con la caja vacía, micrófono; con texto o foto, enviar. Si no hay voz en el servidor, siempre enviar. */}
          {(text.trim() || photos.length) && !recording ? null : <MicButton onText={onVoice} onError={setError} onActive={onActive} />}
          {(text.trim() || photos.length) && !recording ? (
            <button className="grid h-11 w-11 flex-none place-items-center rounded-full bg-accent text-[19px] text-accent-ink" disabled={!!pending} aria-label="Enviar">➤</button>
          ) : null}
        </div>
      </form>
    </div>
  );
}
