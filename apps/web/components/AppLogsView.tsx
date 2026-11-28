'use client';
// Monitor → Aplicación: salud del backend y logs de servidor, navegador (móvil) y agentes en una sola lista.
// Pensado para depurar: filtrar por nivel/origen/texto, pulsar un id para ver todo lo de ese mensaje de punta a punta,
// escuchar las notas de voz que salieron vacías y saltar al mapa del turno.
import { useState } from 'react';
import useSWR from 'swr';
import { fetcher } from '@/lib/api';
import { turnHash } from '@/lib/navLogic';

interface LogLine { time: number; level: number; msg: string; [k: string]: unknown }

const LEVEL = (n: number) => (n >= 50 ? { t: 'ERROR', c: 'text-crit' } : n >= 40 ? { t: 'AVISO', c: 'text-carb' } : { t: 'INFO', c: 'text-muted' });
const SRC: Record<string, string> = { api: 'servidor', web: 'móvil', harness: 'agentes', 'web-proxy': 'proxy' };
/** Campos que se pintan aparte o no aportan en la línea resumida. */
const HIDDEN = new Set(['time', 'level', 'msg', 'reqId', 'src', 'user', 'ua', 'turnId', 'voiceFile', 'clientId', 'stack']);

function when(t: number) {
  const d = new Date(t);
  const today = new Date().toDateString() === d.toDateString();
  return today ? d.toLocaleTimeString('es-ES') : `${d.toLocaleDateString('es-ES', { day: '2-digit', month: '2-digit' })} ${d.toLocaleTimeString('es-ES', { hour: '2-digit', minute: '2-digit' })}`;
}

function summary(l: LogLine): string {
  if (l.msg === 'http') return `${l.method} ${l.url} → ${l.status} · ${l.ms} ms`;
  return Object.entries(l)
    .filter(([k, v]) => !HIDDEN.has(k) && v !== undefined && v !== null && v !== '')
    .map(([k, v]) => `${k}=${typeof v === 'string' ? v : JSON.stringify(v)}`)
    .join(' · ');
}

function Line({ l, onId }: { l: LogLine; onId: (id: string) => void }) {
  const [open, setOpen] = useState(false);
  const lv = LEVEL(l.level);
  const src = String(l.src ?? 'api');
  const id = (l.clientId ?? l.reqId) as string | undefined;
  return (
    <div className="border-t border-grid px-3 py-1.5 first:border-t-0">
      <div className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
        <span className="flex-none text-muted">{when(l.time)}</span>
        <span className={`w-11 flex-none font-bold ${lv.c}`}>{lv.t}</span>
        <span className="chip !py-0 font-sans !text-[11px]">{SRC[src] ?? src}</span>
        {typeof l.user === 'string' && <span className="font-sans text-[11.5px] text-ink2">{l.user}</span>}
        {id && <button className="font-sans text-[11.5px] text-accent underline" onClick={() => onId(id)} title="Ver todo lo de este mensaje">#{id.slice(0, 8)}</button>}
        {typeof l.turnId === 'string' && <a className="font-sans text-[11.5px] text-accent underline" href={turnHash(l.turnId)}>mapa del turno</a>}
      </div>
      <button className="mt-0.5 block w-full text-left" onClick={() => setOpen(!open)} aria-expanded={open}>
        <span className="break-words">{l.msg !== 'http' && <b>{l.msg} </b>}<span className="text-ink2">{summary(l)}</span></span>
      </button>
      {typeof l.voiceFile === 'string' && <audio className="mt-1 h-8 w-full max-w-[360px]" controls preload="none" src={`/api/logs/voz/${l.voiceFile}`} />}
      {open && <pre className="mt-1 overflow-x-auto whitespace-pre-wrap rounded-lg bg-surface2 p-2 text-[11px]">{JSON.stringify(l, null, 2)}</pre>}
    </div>
  );
}

export function AppLogs() {
  const [level, setLevel] = useState<'info' | 'warn' | 'error'>('info');
  const [src, setSrc] = useState<'' | 'api' | 'web' | 'harness'>('');
  const [noHttp, setNoHttp] = useState(true);
  const [q, setQ] = useState('');
  const [id, setId] = useState('');
  const params = new URLSearchParams({ level, limit: '400', noHttp: noHttp ? '1' : '0' });
  if (src) params.set('src', src);
  if (q.trim()) params.set('q', q.trim());
  if (id) params.set('id', id);
  const { data: health, error } = useSWR<{ ok: boolean; agentMode: string; hasApiKey: boolean }>('/api/health', fetcher, { refreshInterval: 10000 });
  const { data: logs } = useSWR<LogLine[]>(`/api/logs?${params}`, fetcher, { refreshInterval: 4000 });
  return (
    <>
      <div className="card flex flex-wrap gap-2">
        <span className={`chip ${error ? '!text-crit' : '!text-good'}`}>{error ? '✕ Backend caído' : '✓ Backend en marcha'}</span>
        {health && <span className={`chip ${health.hasApiKey ? '' : '!text-crit'}`}>{health.hasApiKey ? 'Clave de Anthropic cargada' : 'Falta la clave de Anthropic'}</span>}
        <span className="basis-full text-[12.5px] text-muted">
          Servidor, móvil y agentes juntos (últimas 5.000 líneas; sobreviven a reinicios). Pulsa un <b>#id</b> para seguir un mensaje
          o una nota de voz de punta a punta, y una línea para ver todos sus datos.
        </span>
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <div className="seg">
          {([['info', 'Todo'], ['warn', 'Avisos'], ['error', 'Errores']] as const).map(([k, l]) => <button key={k} aria-pressed={level === k} onClick={() => setLevel(k)}>{l}</button>)}
        </div>
        <div className="seg">
          {([['', 'Todos'], ['api', 'Servidor'], ['web', 'Móvil'], ['harness', 'Agentes']] as const).map(([k, l]) => <button key={k} aria-pressed={src === k} onClick={() => setSrc(k)}>{l}</button>)}
        </div>
        <label className="flex items-center gap-1.5 text-[13px] text-ink2">
          <input type="checkbox" checked={noHttp} onChange={(e) => setNoHttp(e.target.checked)} /> Ocultar peticiones
        </label>
        <input className="min-w-[160px] flex-1 rounded-full border border-line bg-page px-3 py-1.5 text-[13px] outline-none focus:border-accent" placeholder="Buscar (texto, usuario, error…)" value={q} onChange={(e) => setQ(e.target.value)} />
        {id && <button className="chip" onClick={() => setId('')}>#{id.slice(0, 8)} ✕</button>}
      </div>
      <div className="card overflow-x-auto !p-0 font-mono text-[12px]">
        {logs?.length === 0 && <div className="p-3 font-sans text-[13.5px] text-muted">Nada que mostrar con estos filtros.</div>}
        {logs?.map((l, i) => <Line key={`${l.time}-${i}`} l={l} onId={(x) => { setId(x); setNoHttp(false); setLevel('info'); setSrc(''); }} />)}
      </div>
    </>
  );
}
