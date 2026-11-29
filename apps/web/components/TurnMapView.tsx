'use client';
// Monitor → Flujo: el «mapa del turno». Para un mensaje del chat enseña cómo se procesó:
//   1. Mapa: tú → agente principal → subagentes → respuesta, y después los jueces.
//   2. Árbol desplegable + línea de tiempo: cada agente, llamada al modelo, herramienta y juez, cuándo y cuánto.
//   3. Detalle del paso que pinches: modelo, tokens, coste, nota del juez, qué recibió y qué devolvió.
// Los datos salen de /api/turns (pasos guardados por el harness en TraceStep; los turnos antiguos se
// reconstruyen solo con agentes y herramientas).
import { useEffect, useMemo, useState } from 'react';
import useSWR from 'swr';
import { AGENT_LABEL, modelLabel, type TurnListItemDTO, type TurnMapDTO, type TurnStepDTO, type TurnStepKind } from '@nutrition/shared';
import { fetcher } from '@/lib/api';
import { turnHash } from '@/lib/navLogic';
import { clock, dec, int, secs, tokens, usd } from '@/lib/format';

const KIND: Record<TurnStepKind, { label: string; icon: string; color: string }> = {
  turn: { label: 'Tu mensaje', icon: '💬', color: 'var(--k-turn)' },
  agent: { label: 'Agente', icon: '🤖', color: 'var(--k-agent)' },
  generation: { label: 'Llamada al modelo', icon: '✦', color: 'var(--k-llm)' },
  tool: { label: 'Herramienta', icon: '🔧', color: 'var(--k-tool)' },
  evaluator: { label: 'Juez', icon: '⚖️', color: 'var(--k-judge)' },
};

const TOOL_LABEL: Record<string, string> = {
  search_food: 'Buscar alimento', log_meal: 'Registrar comida', correct_meal_item: 'Corregir comida', delete_meal: 'Borrar comida',
  get_day: 'Leer el día', get_profile: 'Leer tu perfil y objetivos', get_history: 'Leer tu histórico', get_range: 'Leer varios días', get_meal: 'Leer una comida', log_weight: 'Apuntar peso',
  suggest_replies: 'Proponer respuestas', save_food: 'Guardar alimento', merge_foods: 'Fusionar alimentos',
  list_added_foods: 'Ver alimentos añadidos', propose_learning: 'Proponer regla', Read: 'Abrir foto', Skill: 'Cargar skill',
  StructuredOutput: 'Dar el veredicto',
};

interface Totals { cost: number; input: number; cacheRead: number; cacheWrite: number; output: number; calls: number; tools: number }
interface Node extends TurnStepDTO { children: Node[]; depth: number; total: Totals; title: string }

const zero = (): Totals => ({ cost: 0, input: 0, cacheRead: 0, cacheWrite: 0, output: 0, calls: 0, tools: 0 });

/** Arma el árbol, pone nombres legibles y suma a cada nodo lo de todo lo que cuelga de él. */
function buildTree(steps: TurnStepDTO[]): Node | null {
  const nodes = new Map<string, Node>(steps.map((s) => [s.id, { ...s, children: [], depth: 0, total: zero(), title: s.name }]));
  let root: Node | null = null;
  for (const n of nodes.values()) {
    const parent = n.parentId ? nodes.get(n.parentId) : undefined;
    if (parent) parent.children.push(n);
    else if (!root || n.kind === 'turn') root = n;
  }
  if (!root) return null;
  const walk = (n: Node, depth: number) => {
    n.depth = depth;
    n.children.sort((a, b) => a.startMs - b.startMs);
    let call = 0;
    for (const c of n.children) if (c.kind === 'generation') c.title = c.name === 'rest' ? 'Resto de llamadas (sin detalle)' : `Llamada al modelo ${++call}`;
    n.title =
      n.kind === 'turn' ? 'Tu mensaje'
      : n.kind === 'agent' ? AGENT_LABEL[n.name] ?? n.name
      : n.kind === 'evaluator' ? `${n.name === 'meta-judge' ? 'Meta-juez' : 'Juez'}${n.target ? ` de ${AGENT_LABEL[n.target] ?? n.target}` : ''}`
      : n.kind === 'tool' ? TOOL_LABEL[n.name] ?? n.name
      : n.title;
    const t = n.total;
    Object.assign(t, { cost: n.costUsd, input: n.inputTokens, cacheRead: n.cacheReadTokens, cacheWrite: n.cacheWriteTokens, output: n.outputTokens, calls: n.kind === 'generation' && n.name !== 'rest' ? 1 : 0, tools: n.kind === 'tool' ? 1 : 0 });
    for (const c of n.children) {
      walk(c, depth + 1);
      for (const k of Object.keys(t) as (keyof Totals)[]) t[k] += c.total[k];
    }
  };
  walk(root, 0);
  return root;
}

const allTokens = (t: Totals) => t.input + t.cacheRead + t.cacheWrite + t.output;
const descendants = (n: Node): Node[] => n.children.flatMap((c) => [c, ...descendants(c)]);

/* ───────────── 1. Mapa resumido ───────────── */

function MapCard({ n, sel, onPick, extra }: { n: Node; sel: boolean; onPick: (id: string) => void; extra?: string }) {
  return (
    <button onClick={() => onPick(n.id)} aria-pressed={sel}
      className={`flex min-w-[150px] max-w-[220px] flex-col gap-0.5 rounded-xl border bg-surface px-3 py-2 text-left text-[12.5px] ${sel ? 'border-accent shadow-[0_0_0_2px_var(--bubble)]' : 'border-line'} ${n.ok ? '' : '!border-crit'}`}>
      <span className="flex items-center gap-1.5 text-[13.5px] font-semibold">
        <span className="h-2.5 w-2.5 flex-none rounded-full" style={{ background: KIND[n.kind].color }} />
        <span className="truncate">{n.title}</span>
      </span>
      {n.model && <span className="text-muted">{modelLabel(n.model)}</span>}
      <span className="tabular-nums text-ink2">{secs(n.durationMs)} · {usd(n.total.cost)}</span>
      <span className="text-muted">{tokens(allTokens(n.total))} tokens{n.total.tools ? ` · ${n.total.tools} herram.` : ''}</span>
      {n.verdict && <span className="chip self-start" title={n.verdict.metaAgrees === false ? 'El meta-juez no está de acuerdo con la nota del juez' : undefined}>nota {dec(n.verdict.score)}{n.verdict.metaAgrees === false ? (n.name === 'meta-judge' ? ' · discrepa' : ' ⚠') : ''}</span>}
      {extra && <span className="text-muted">{extra}</span>}
    </button>
  );
}

const Arrow = ({ dashed }: { dashed?: boolean }) => (
  <span aria-hidden className={`flex-none self-center text-lg text-axis ${dashed ? 'opacity-60' : ''}`}>→</span>
);

function Overview({ root, map, sel, onPick }: { root: Node; map: TurnMapDTO; sel: string | null; onPick: (id: string) => void }) {
  const main = root.children.find((c) => c.kind === 'agent');
  const subs = main ? descendants(main).filter((d) => d.kind === 'agent') : [];
  const judges = root.children.filter((c) => c.kind === 'evaluator');
  return (
    <div className="card overflow-x-auto">
      <div className="card-title">Mapa</div>
      <div className="card-sub">Quién trabajó en este mensaje y en qué orden. Pincha cualquier caja para ver el detalle.</div>
      <div className="flex min-w-max items-center gap-2">
        <button onClick={() => onPick(root.id)} aria-pressed={sel === root.id}
          className={`max-w-[200px] rounded-[16px_16px_4px_16px] bg-accent px-3 py-2 text-left text-[12.5px] text-accent-ink ${sel === root.id ? 'shadow-[0_0_0_3px_var(--bubble)]' : ''}`}>
          <b>Tú</b>
          <span className="line-clamp-4">{map.userText || '(foto sin texto)'}</span>
        </button>
        {main && (
          <>
            <Arrow />
            <MapCard n={main} sel={sel === main.id} onPick={onPick} extra={`${main.total.calls} llamadas al modelo`} />
          </>
        )}
        {subs.length > 0 && (
          <>
            <Arrow />
            <div className="flex flex-col gap-2">
              {subs.map((s) => <MapCard key={s.id} n={s} sel={sel === s.id} onPick={onPick} extra="subagente" />)}
            </div>
          </>
        )}
        <Arrow />
        <div className="max-w-[220px] self-center rounded-[16px_16px_16px_4px] border border-line bg-surface px-3 py-2 text-[12.5px]">
          <b>Respuesta</b> <span className="text-muted">· {secs(root.durationMs)}</span>
          <span className="line-clamp-4 text-ink2">{map.reply ?? '—'}</span>
        </div>
      </div>
      {judges.length > 0 && (
        <div className="mt-3 flex min-w-max items-center gap-2 border-t border-dashed border-grid pt-3">
          <span className="text-[12px] font-semibold text-muted">Después, sin hacerte esperar:</span>
          {judges.map((j, i) => (
            <span key={j.id} className="flex items-center gap-2">
              {i > 0 && <Arrow dashed />}
              <MapCard n={j} sel={sel === j.id} onPick={onPick} />
            </span>
          ))}
        </div>
      )}
    </div>
  );
}

/* ───────────── 2. Árbol + línea de tiempo ───────────── */

function TreeTimeline({ root, total, sel, onPick }: { root: Node; total: number; sel: string | null; onPick: (id: string) => void }) {
  const [showCalls, setShowCalls] = useState(false);
  const [closed, setClosed] = useState<Set<string>>(new Set());
  const rows: Node[] = [];
  const visibleChildren = (n: Node) => n.children.filter((c) => showCalls || c.kind !== 'generation');
  const walk = (n: Node) => {
    rows.push(n);
    if (!closed.has(n.id)) visibleChildren(n).forEach(walk);
  };
  walk(root);
  const span = Math.max(total, 1);
  const pct = (ms: number) => `${Math.min(100, (ms / span) * 100)}%`;
  const toggle = (id: string) => setClosed((s) => {
    const next = new Set(s);
    if (next.has(id)) next.delete(id);
    else next.add(id);
    return next;
  });

  return (
    <div className="card !px-0 !pb-1">
      <div className="flex flex-wrap items-center gap-2 px-3.5 pb-2">
        <div className="min-w-0 flex-1">
          <div className="card-title">Paso a paso</div>
          <div className="text-[12.5px] text-muted">Despliega con ▸. La barra marca cuándo empezó y cuánto duró cada paso dentro del turno.</div>
        </div>
        <label className="flex items-center gap-1.5 text-[12.5px] font-semibold text-ink2">
          <input type="checkbox" checked={showCalls} onChange={(e) => setShowCalls(e.target.checked)} /> Ver cada llamada al modelo
        </label>
      </div>
      <div className="hidden grid-cols-[minmax(0,1fr)_40%] px-3.5 pb-1 text-[11px] text-muted md:grid">
        <span />
        <span className="flex justify-between tabular-nums"><span>0 s</span><span>{secs(span / 2)}</span><span>{secs(span)}</span></span>
      </div>
      {rows.map((n) => {
        const kids = visibleChildren(n);
        const isSel = sel === n.id;
        return (
          <div key={n.id} role="button" tabIndex={0} onClick={() => onPick(n.id)} onKeyDown={(e) => e.key === 'Enter' && onPick(n.id)}
            className={`grid cursor-pointer grid-cols-1 gap-x-3 border-t border-grid px-3.5 py-1.5 md:grid-cols-[minmax(0,1fr)_40%] ${isSel ? 'bg-bubble' : 'hover:bg-surface2'}`}>
            <div className="flex min-w-0 items-center gap-1.5 text-[13px]">
              {Array.from({ length: n.depth }, (_, i) => <span key={i} aria-hidden className="w-3 flex-none self-stretch border-l border-grid" />)}
              {kids.length > 0 ? (
                <button aria-label={closed.has(n.id) ? 'Desplegar' : 'Plegar'} className="w-4 flex-none text-muted"
                  onClick={(e) => { e.stopPropagation(); toggle(n.id); }}>{closed.has(n.id) ? '▸' : '▾'}</button>
              ) : <span className="w-4 flex-none" />}
              <span className="h-2.5 w-2.5 flex-none rounded-full" style={{ background: KIND[n.kind].color }} title={KIND[n.kind].label} />
              <span className={`min-w-0 truncate ${n.kind === 'generation' || n.kind === 'tool' ? '' : 'font-semibold'}`}>{n.title}</span>
              {n.kind === 'generation' && n.output && <span className="min-w-0 truncate text-muted">{n.output.split('\n')[0]}</span>}
              {!n.ok && <span className="chip !text-crit">error</span>}
              {n.verdict && n.kind !== 'turn' && <span className="chip">nota {dec(n.verdict.score)}</span>}
              <span className="flex-1" />
              {n.model && n.kind !== 'generation' && <span className="hidden text-[11.5px] text-muted sm:inline">{modelLabel(n.model)}</span>}
              <span className="w-14 flex-none text-right text-[12px] tabular-nums text-ink2">{secs(n.durationMs)}</span>
              <span className="w-16 flex-none text-right text-[12px] tabular-nums text-ink2">{n.total.cost ? usd(n.total.cost) : ''}</span>
            </div>
            <div className="relative mt-1 h-1.5 rounded-full bg-surface2 md:mt-0 md:h-2.5 md:self-center" title={`Empieza en ${secs(n.startMs)} · dura ${secs(n.durationMs)}`}>
              <span className="absolute inset-y-0 rounded-full" style={{ left: pct(n.startMs), width: `max(3px, ${pct(n.durationMs)})`, background: KIND[n.kind].color }} />
            </div>
          </div>
        );
      })}
    </div>
  );
}

/* ───────────── 3. Detalle ───────────── */

function TokenBar({ t }: { t: Totals }) {
  const sum = allTokens(t);
  if (!sum) return null;
  const parts = [
    { k: 'Entrada nueva', v: t.input, c: 'var(--k-agent)' },
    { k: 'Leída de caché', v: t.cacheRead, c: 'var(--k-judge)' },
    { k: 'Escrita en caché', v: t.cacheWrite, c: 'var(--k-tool)' },
    { k: 'Salida', v: t.output, c: 'var(--k-turn)' },
  ];
  return (
    <div className="flex flex-col gap-1.5">
      <div className="flex h-2.5 gap-[2px] overflow-hidden rounded-full">
        {parts.filter((p) => p.v > 0).map((p) => <span key={p.k} style={{ width: `${(p.v / sum) * 100}%`, background: p.c, minWidth: 3 }} title={`${p.k}: ${int(p.v)}`} />)}
      </div>
      <div className="grid grid-cols-2 gap-x-3 gap-y-0.5 text-[12.5px]">
        {parts.map((p) => (
          <span key={p.k} className="flex items-center gap-1.5">
            <span className="h-2 w-2 flex-none rounded-full" style={{ background: p.c }} />
            <span className="text-ink2">{p.k}</span><span className="flex-1" /><b className="tabular-nums">{int(p.v)}</b>
          </span>
        ))}
      </div>
    </div>
  );
}

function TextBlock({ title, text }: { title: string; text: string | null }) {
  if (!text) return null;
  return (
    <div>
      <div className="mb-1 flex items-center gap-2 text-[12px] font-bold uppercase tracking-wider text-muted">
        {title}<span className="flex-1" />
        <button className="font-semibold normal-case tracking-normal text-accent" onClick={() => void navigator.clipboard?.writeText(text)}>Copiar</button>
      </div>
      <pre className="max-h-72 overflow-auto whitespace-pre-wrap break-words rounded-xl bg-surface2 p-2.5 font-mono text-[11.5px] leading-relaxed">{text}</pre>
    </div>
  );
}

const HELP: Record<TurnStepKind | 'rest', string> = {
  turn: 'Tu mensaje tal como entró y la respuesta final. Los totales suman todo lo que se hizo para contestarte, jueces incluidos.',
  agent: 'Un agente: un modelo con sus instrucciones y sus herramientas. Habla con el modelo varias veces y usa herramientas hasta terminar su parte.',
  generation: 'Una respuesta del modelo. Puede ser texto o la petición de usar una herramienta (→ nombre). La mayor parte de la entrada suele venir de la caché, que es más barata.',
  rest: 'El SDK no enseña una a una todas las llamadas: la respuesta final de un subagente y las llamadas internas del motor quedan ocultas. Este paso es la diferencia entre lo que costó de verdad el agente y lo que sí se vio, para que todo cuadre.',
  tool: 'Una herramienta de la app: código normal, sin IA. Aquí se ve qué le pidió el agente y qué le devolvió la base de datos.',
  evaluator: 'Un juez revisa el trabajo de un agente después de contestarte y le pone nota. El meta-juez revisa a veces al juez.',
};

function Detail({ n, onClose }: { n: Node; onClose: () => void }) {
  const own = n.kind === 'generation' || !n.children.length;
  return (
    <div className="flex flex-col gap-3">
      <div className="flex items-start gap-2">
        <span className="mt-1 h-3 w-3 flex-none rounded-full" style={{ background: KIND[n.kind].color }} />
        <div className="min-w-0 flex-1">
          <div className="text-[15px] font-semibold">{n.title}</div>
          <div className="text-[12.5px] text-muted">{KIND[n.kind].label}{n.kind === 'tool' && n.title !== n.name ? ` · ${n.name}` : ''}{n.ok ? '' : ' · terminó con error'}</div>
        </div>
        <button className="btn !px-2.5 !py-1" onClick={onClose} aria-label="Cerrar detalle">✕</button>
      </div>
      <p className="text-[12.5px] text-ink2">{HELP[n.name === 'rest' ? 'rest' : n.kind]}</p>
      <div className="grid grid-cols-2 gap-2 text-[12.5px]">
        {n.model && <Fact k="Modelo" v={modelLabel(n.model)} />}
        <Fact k="Empieza en" v={`+${secs(n.startMs)}`} />
        <Fact k="Duración" v={secs(n.durationMs)} />
        <Fact k={own ? 'Coste' : 'Coste (con lo que lanzó)'} v={usd(n.total.cost)} />
        {n.total.calls > 0 && <Fact k="Llamadas al modelo" v={int(n.total.calls)} />}
        {n.total.tools > 0 && <Fact k="Herramientas usadas" v={int(n.total.tools)} />}
      </div>
      {allTokens(n.total) > 0 && (
        <div>
          <div className="mb-1.5 text-[12px] font-bold uppercase tracking-wider text-muted">Tokens{own ? '' : ' (con lo que lanzó)'} · {tokens(allTokens(n.total))}</div>
          <TokenBar t={n.total} />
        </div>
      )}
      {n.verdict && n.name === 'meta-judge' && (
        <div className="rounded-xl bg-surface2 p-2.5 text-[12.5px]">
          <b>{n.verdict.metaAgrees ? 'De acuerdo con el juez' : 'En desacuerdo con el juez'}; él pondría {dec(n.verdict.score)} / 10.</b> {n.verdict.metaRationale}
        </div>
      )}
      {n.verdict && n.name !== 'meta-judge' && (
        <div className="rounded-xl bg-surface2 p-2.5 text-[12.5px]">
          <b>{n.kind === 'evaluator' ? 'Nota que puso' : `Nota del juez (${modelLabel(n.verdict.judgeModel)})`}: {dec(n.verdict.score)} / 10.</b> {n.verdict.rationale}
          {n.verdict.metaAgrees !== null && (
            <div className="mt-1.5"><b>Meta-juez: {n.verdict.metaAgrees ? 'de acuerdo' : 'en desacuerdo'}.</b> {n.verdict.metaRationale}</div>
          )}
        </div>
      )}
      <TextBlock title={n.kind === 'turn' ? 'Tu mensaje' : n.kind === 'tool' ? 'Qué le pidió' : 'Qué recibió'} text={n.input} />
      <TextBlock title={n.kind === 'turn' ? 'Respuesta' : n.kind === 'tool' ? 'Qué devolvió' : 'Qué contestó'} text={n.output} />
    </div>
  );
}

const Fact = ({ k, v }: { k: string; v: string }) => (
  <div className="rounded-xl bg-surface2 px-2.5 py-1.5"><div className="text-[11.5px] text-muted">{k}</div><div className="font-semibold tabular-nums">{v}</div></div>
);

/* ───────────── Vista ───────────── */

const turnFromHash = () => (typeof window === 'undefined' ? null : window.location.hash.match(/turn\/([^/?#]+)/)?.[1] ?? null);

export function TurnMapView() {
  const { data: turns } = useSWR<TurnListItemDTO[]>('/api/turns?limit=40', fetcher);
  const [turnId, setTurnId] = useState<string | null>(turnFromHash);
  const [sel, setSel] = useState<string | null>(null);
  useEffect(() => {
    const onHash = () => turnFromHash() && setTurnId(turnFromHash());
    window.addEventListener('hashchange', onHash);
    return () => window.removeEventListener('hashchange', onHash);
  }, []);
  const current = turnId ?? turns?.[0]?.turnId ?? null;
  const { data: map, error } = useSWR<TurnMapDTO>(current ? `/api/turns/${current}` : null, fetcher);
  const root = useMemo(() => (map ? buildTree(map.steps) : null), [map]);
  const all = useMemo(() => (root ? [root, ...descendants(root)] : []), [root]);
  const selected = all.find((n) => n.id === sel) ?? null;

  const pickTurn = (id: string) => {
    setTurnId(id);
    setSel(null);
    history.replaceState(history.state, '', turnHash(id)); // conserva el rastro de «atrás» (lib/nav.ts)
  };

  if (turns && !turns.length) return <div className="card text-ink2">Todavía no hay mensajes procesados. Envía uno en el chat y aparecerá aquí su mapa.</div>;

  return (
    <>
      <div className="-mx-4 flex gap-2 overflow-x-auto px-4 pb-1">
        {turns?.map((t) => (
          <button key={t.turnId} onClick={() => pickTurn(t.turnId)} aria-pressed={t.turnId === current}
            className={`flex w-[170px] flex-none flex-col rounded-xl border px-2.5 py-1.5 text-left text-[12px] ${t.turnId === current ? 'border-accent bg-bubble' : 'border-line bg-surface'}`}>
            <span className="flex gap-1.5 text-muted">
              <span className={`mt-1 h-1.5 w-1.5 flex-none rounded-full ${t.ok ? 'bg-good' : 'bg-crit'}`} />
              {clock(t.startedAt)} · {usd(t.costUsd)}{t.hasMap ? '' : ' · sin detalle'}
            </span>
            <span className="line-clamp-2 font-semibold">{t.agents.includes('learning-memory') ? 'Aprendizaje en segundo plano' : t.userText === null ? 'Mensaje ya no está en el chat' : t.userText || '(foto sin texto)'}</span>
          </button>
        ))}
      </div>

      {error && <div className="card text-crit">No he podido cargar este turno.</div>}
      {map && root && (
        <>
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[12.5px] text-ink2">
            <span><b className="text-ink">{secs(root.durationMs)}</b> hasta responderte</span>
            <span><b className="text-ink">{usd(map.costUsd)}</b> en total</span>
            <span><b className="text-ink">{tokens(allTokens(root.total))}</b> tokens</span>
            {root.total.calls > 0 && <span><b className="text-ink">{root.total.calls}</b> llamadas al modelo</span>}
            <span><b className="text-ink">{root.total.tools}</b> herramientas</span>
            <span className="flex-1" />
            {map.traceUrl && <a className="font-semibold text-accent" href={map.traceUrl} target="_blank" rel="noreferrer">Langfuse ↗</a>}
          </div>
          {map.source === 'runs' && (
            <div className="card text-[12.5px] text-ink2">
              Este mensaje es anterior al mapa: solo se conservan los agentes, sus herramientas y sus jueces, sin cada llamada al modelo ni lo que recibió cada herramienta. Los mensajes nuevos se ven completos.
            </div>
          )}
          <div className="flex flex-wrap gap-3 text-[12px] text-muted">
            {(Object.keys(KIND) as TurnStepKind[]).map((k) => (
              <span key={k} className="flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded-full" style={{ background: KIND[k].color }} />{KIND[k].label}</span>
            ))}
          </div>

          <div className="grid items-start gap-3 lg:grid-cols-[minmax(0,1fr)_360px]">
            <div className="flex min-w-0 flex-col gap-3">
              <Overview root={root} map={map} sel={sel} onPick={setSel} />
              <TreeTimeline root={root} total={map.durationMs} sel={sel} onPick={setSel} />
            </div>
            {/* Escritorio: panel fijo a la derecha. Móvil: hoja que sube desde abajo. */}
            <aside className="card sticky top-3 hidden max-h-[calc(100vh-120px)] overflow-y-auto lg:block">
              {selected ? <Detail n={selected} onClose={() => setSel(null)} /> : <p className="text-[13px] text-muted">Pincha un paso del mapa o de la lista para ver qué hizo, con qué modelo, cuántos tokens gastó y qué recibió y devolvió.</p>}
            </aside>
          </div>
          {selected && (
            <div className="fixed inset-0 z-40 flex items-end bg-black/40 lg:hidden" onClick={() => setSel(null)}>
              <div className="max-h-[80vh] w-full overflow-y-auto rounded-t-2xl border-t border-line bg-surface p-4" onClick={(e) => e.stopPropagation()}>
                <Detail n={selected} onClose={() => setSel(null)} />
              </div>
            </div>
          )}
        </>
      )}
    </>
  );
}
