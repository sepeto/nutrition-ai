'use client';
// Pestaña Monitor. Cuatro partes: «Flujo» (mapa interactivo de cada turno, en TurnMapView.tsx), «Gasto» (dinero y tokens, en SpendView.tsx), «Agentes LLM» (qué hizo cada agente en cada turno, con su nota, su coste y
// el enlace a la traza completa en Langfuse) y «Aplicación» (salud del backend y sus logs).
import { useState } from 'react';
import useSWR from 'swr';
import { AGENT_LABEL, modelLabel, type AgentRunDTO } from '@nutrition/shared';
import { fetcher } from '@/lib/api';
import { clock, dec, int, secs, usd } from '@/lib/format';
import { SpendPanel } from './SpendView';
import { TurnMapView } from './TurnMapView';

interface Harness {
  mode: string;
  langfuse: string | null;
  agents: { name: string; description: string; tools: string[]; skills: string[] }[];
  skills: { name: string; description: string }[];
  rules: { core: { file: string; title: string }[]; learned: { file: string; title: string }[] };
  judges: string[];
}

function RunRow({ r }: { r: AgentRunDTO }) {
  const [open, setOpen] = useState(false);
  const v = r.verdicts[0];
  return (
    <div className="border-t border-grid first:border-t-0">
      <button className="flex w-full items-center gap-2 py-2 text-left text-[13.5px]" onClick={() => setOpen(!open)} aria-expanded={open}>
        <span className={`h-2 w-2 flex-none rounded-full ${r.status === 'OK' ? 'bg-good' : 'bg-crit'}`} title={r.status} />
        <span className="min-w-0 flex-1 truncate"><b>{AGENT_LABEL[r.agent] ?? r.agent}</b> <span className="text-muted">· {modelLabel(r.model)}</span></span>
        {v && <span className="chip">nota {dec(v.score)}{v.metaAgrees === false ? ' ⚠' : ''}</span>}
        <span className="w-14 text-right tabular-nums text-ink2">{secs(r.latencyMs)}</span>
        <span className="w-16 text-right tabular-nums text-ink2">{usd(r.costUsd)}</span>
      </button>
      {open && (
        <div className="flex flex-col gap-1.5 pb-3 pl-4 text-[12.5px] text-ink2">
          <div>Tokens: {int(r.inputTokens)} entrada · {int(r.outputTokens)} salida · {int(r.cacheReadTokens)} de caché</div>
          {r.toolCalls.length > 0 && <div className="flex flex-wrap gap-1">{r.toolCalls.map((t, i) => <span key={i} className={`chip ${t.ok ? '' : '!text-crit'}`}>{t.name.replace('mcp__nutrition__', '')} · {int(t.ms)} ms</span>)}</div>}
          {r.inputSummary && <div><b>Entrada:</b> {r.inputSummary}</div>}
          {r.outputSummary && <div className="whitespace-pre-wrap"><b>Salida:</b> {r.outputSummary}</div>}
          {r.error && <div className="text-crit">Error: {r.error}</div>}
          {r.verdicts.map((x, i) => (
            <div key={i} className="rounded-xl bg-surface2 p-2">
              <b>Juez ({modelLabel(x.judgeModel)}): {dec(x.score)} / 10.</b> {x.rationale}
              {x.metaModel && <div className="mt-1"><b>Meta-juez ({modelLabel(x.metaModel)}): {x.metaAgrees ? 'de acuerdo' : 'en desacuerdo'}{x.metaScore !== null ? `, pondría ${dec(x.metaScore)}` : ''}.</b> {x.metaRationale}</div>}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

function Agents() {
  const { data: runs } = useSWR<AgentRunDTO[]>('/api/runs?limit=80', fetcher);
  const { data: h } = useSWR<Harness>('/api/harness', fetcher);
  // Un turno de chat = varias ejecuciones (orquestador, subagentes, jueces) con el mismo turnId.
  const turns: { id: string; runs: AgentRunDTO[] }[] = [];
  for (const r of runs ?? []) {
    const t = turns.find((x) => x.id === r.turnId);
    if (t) t.runs.push(r);
    else turns.push({ id: r.turnId, runs: [r] });
  }
  return (
    <>
      {h && (
        <div className="card flex flex-wrap items-center gap-2">
          <span className="chip">Modo {h.mode === 'live' ? 'real (API de Anthropic)' : 'simulado'}</span>
          {h.langfuse
            ? <a className="btn btn-primary" href={h.langfuse} target="_blank" rel="noreferrer">Abrir Langfuse ↗</a>
            : <span className="text-[13px] text-muted">Langfuse no está configurado: las trazas detalladas no se guardan.</span>}
          <span className="basis-full text-[12.5px] text-muted">Langfuse corre en este ordenador (localhost): sus enlaces solo abren desde aquí, no desde el móvil.</span>
        </div>
      )}

      <div className="section">Últimos turnos</div>
      {turns.length === 0 && <div className="card text-ink2">Todavía no hay ejecuciones. Envía un mensaje en el chat.</div>}
      {turns.map((t) => {
        const first = t.runs.at(-1)!;
        const trace = t.runs.find((r) => r.traceUrl)?.traceUrl;
        return (
          <div key={t.id} className="card">
            <div className="mb-1 flex flex-wrap items-center gap-2 text-[12.5px] text-muted">
              <span>{clock(first.createdAt)}</span>
              <span>· {secs(Math.max(...t.runs.map((r) => r.latencyMs)))}</span>
              <span>· {usd(t.runs.reduce((s, r) => s + r.costUsd, 0))}</span>
              <span className="flex-1" />
              {trace && <a className="font-semibold text-accent" href={trace} target="_blank" rel="noreferrer">Ver traza ↗</a>}
            </div>
            {[...t.runs].reverse().map((r) => <RunRow key={r.id} r={r} />)}
          </div>
        );
      })}

      {h && (
        <>
          <div className="section">Con qué trabaja el agente ahora</div>
          <div className="grid gap-3 md:grid-cols-2">
            {h.agents.map((a) => (
              <div key={a.name} className="card">
                <div className="card-title">{AGENT_LABEL[a.name] ?? a.name}</div>
                <div className="card-sub">{a.description}</div>
                <div className="flex flex-wrap gap-1">
                  {a.tools.map((t) => <span key={t} className="chip">{t}</span>)}
                  {a.skills.map((s) => <span key={s} className="chip !bg-bubble">skill · {s}</span>)}
                </div>
              </div>
            ))}
            <div className="card">
              <div className="card-title">Reglas</div>
              <div className="card-sub">Las aprendidas son las que has validado tú en el chat.</div>
              {h.rules.core.map((r) => <div key={r.file} className="text-[13.5px]">{r.title} <span className="text-muted">· base</span></div>)}
              {h.rules.learned.map((r) => <div key={r.file} className="text-[13.5px]">{r.title} <span className="text-good">· aprendida</span></div>)}
              {h.rules.learned.length === 0 && <div className="text-[12.5px] text-muted">Aún no hay reglas aprendidas.</div>}
            </div>
            <div className="card">
              <div className="card-title">Skills</div>
              <div className="card-sub">Procedimientos que el agente carga cuando los necesita.</div>
              {h.skills.map((s) => <div key={s.name} className="mb-1 text-[13.5px]"><b>{s.name}</b> <span className="text-ink2">— {s.description}</span></div>)}
            </div>
          </div>
        </>
      )}
    </>
  );
}

interface LogLine { time: number; level: number; msg: string; [k: string]: unknown }
const LEVEL = (n: number) => (n >= 50 ? { t: 'ERROR', c: 'text-crit' } : n >= 40 ? { t: 'AVISO', c: 'text-carb' } : { t: 'INFO', c: 'text-muted' });

function AppLogs() {
  const [level, setLevel] = useState<'info' | 'warn' | 'error'>('info');
  const { data: health, error } = useSWR<{ ok: boolean; agentMode: string; hasApiKey: boolean }>('/api/health', fetcher, { refreshInterval: 10000 });
  const { data: logs } = useSWR<LogLine[]>(`/api/logs?level=${level}&limit=200`, fetcher, { refreshInterval: 4000 });
  return (
    <>
      <div className="card flex flex-wrap gap-2">
        <span className={`chip ${error ? '!text-crit' : '!text-good'}`}>{error ? '✕ Backend caído' : '✓ Backend en marcha'}</span>
        {health && <span className={`chip ${health.hasApiKey ? '' : '!text-crit'}`}>{health.hasApiKey ? 'Clave de Anthropic cargada' : 'Falta la clave de Anthropic'}</span>}
        <span className="basis-full text-[12.5px] text-muted">Estas son las últimas 500 líneas en memoria. El histórico completo está en logs/app.log.</span>
      </div>
      <div className="seg self-start">
        {([['info', 'Todo'], ['warn', 'Avisos'], ['error', 'Errores']] as const).map(([k, l]) => <button key={k} aria-pressed={level === k} onClick={() => setLevel(k)}>{l}</button>)}
      </div>
      <div className="card overflow-x-auto !p-0 font-mono text-[12px]">
        {logs?.length === 0 && <div className="p-3 font-sans text-[13.5px] text-muted">Nada que mostrar en este nivel.</div>}
        {logs?.map((l, i) => {
          const { time, level: lv, msg, reqId: _reqId, ...rest } = l;
          const extra = l.msg === 'http' ? `${rest.method} ${rest.url} → ${rest.status} · ${rest.ms} ms` : Object.keys(rest).length ? JSON.stringify(rest) : '';
          return (
            <div key={i} className="flex gap-2 border-t border-grid px-3 py-1.5 first:border-t-0">
              <span className="flex-none text-muted">{new Date(time).toLocaleTimeString('es-ES')}</span>
              <span className={`w-11 flex-none font-bold ${LEVEL(lv).c}`}>{LEVEL(lv).t}</span>
              <span className="min-w-0 break-words">{msg !== 'http' && <b>{msg} </b>}<span className="text-ink2">{extra}</span></span>
            </div>
          );
        })}
      </div>
    </>
  );
}

export function ObservabilityView() {
  const [sub, setSub] = useState<'flow' | 'agents' | 'spend' | 'app'>('flow');
  return (
    <div className="h-full overflow-y-auto">
      <div className={`mx-auto flex flex-col gap-3 p-4 ${sub === 'flow' ? 'max-w-[1240px]' : 'max-w-[900px]'}`}>
        <div className="seg self-start">
          <button aria-pressed={sub === 'flow'} onClick={() => setSub('flow')}>Flujo</button>
          <button aria-pressed={sub === 'agents'} onClick={() => setSub('agents')}>Agentes LLM</button>
          <button aria-pressed={sub === 'spend'} onClick={() => setSub('spend')}>Gasto</button>
          <button aria-pressed={sub === 'app'} onClick={() => setSub('app')}>Aplicación</button>
        </div>
        {sub === 'flow' ? <TurnMapView /> : sub === 'agents' ? <Agents /> : sub === 'spend' ? <SpendPanel /> : <AppLogs />}
      </div>
    </div>
  );
}
