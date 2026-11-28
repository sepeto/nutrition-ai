'use client';
// Monitor → Evaluaciones: qué nota ponen los jueces a cada agente, si el meta-juez se fía de ellos, y las mejoras
// concretas que proponen. Es el sitio para decidir qué tocar en prompts, skills o herramientas.
import { useState } from 'react';
import useSWR from 'swr';
import { AGENT_LABEL, modelLabel, type EvaluationDTO, type EvaluationsDTO, type PortionAccuracyDTO } from '@nutrition/shared';
import { fetcher } from '@/lib/api';
import { dec } from '@/lib/format';
import { turnHash } from '@/lib/navLogic';

const pct = (x: number | null) => (x === null ? '—' : `${Math.round(x * 100)} %`);
const when = (iso: string) => new Date(iso).toLocaleString('es-ES', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' });
/** Color de la nota: el número va en texto normal, el color en el punto de al lado (regla de la web). */
const dot = (s: number) => (s >= 8 ? 'bg-good' : s >= 6 ? 'bg-carb' : 'bg-crit');

function Verdict({ v }: { v: EvaluationDTO }) {
  const [open, setOpen] = useState(false);
  return (
    <div className="card !gap-1.5">
      <div className="flex flex-wrap items-center gap-2 text-[13.5px]">
        <span className={`h-2.5 w-2.5 flex-none rounded-full ${dot(v.score)}`} />
        <b className="tabular-nums">{dec(v.score)}</b>
        <b>{AGENT_LABEL[v.agent] ?? v.agent}</b>
        <span className="text-muted">· {modelLabel(v.model)} · juez {modelLabel(v.judgeModel)} · {when(v.createdAt)}</span>
        <span className="flex-1" />
        {v.metaAgrees !== null && <span className={`chip ${v.metaAgrees ? '' : '!text-crit'}`}>{v.metaAgrees ? 'meta-juez de acuerdo' : `meta-juez: ${dec(v.metaScore ?? 0)}`}</span>}
        <a className="text-[12.5px] font-semibold text-accent" href={turnHash(v.turnId)}>Ver turno</a>
      </div>
      <div className="text-[13.5px] text-ink2">{v.rationale}</div>
      {v.improvement && <div className="rounded-xl bg-surface2 px-3 py-2 text-[13.5px]"><b>💡 Mejora propuesta:</b> {v.improvement}</div>}
      {(v.metaRationale || v.input) && (
        <button className="self-start text-[12.5px] text-accent" onClick={() => setOpen(!open)}>{open ? 'Ocultar detalle' : 'Detalle'}</button>
      )}
      {open && (
        <div className="flex flex-col gap-1.5 text-[12.5px] text-ink2">
          {v.metaRationale && <div><b>Meta-juez ({modelLabel(v.metaModel ?? '')}):</b> {v.metaRationale}</div>}
          {v.input && <div className="whitespace-pre-wrap"><b>Lo que recibió el agente:</b> {v.input}</div>}
        </div>
      )}
    </div>
  );
}

/** La verdad más fiable: tus correcciones. 100 % = las fotos aciertan; 50 % = estiman el doble de lo real. */
function PortionCard({ p }: { p: PortionAccuracyDTO }) {
  const pctOf = (r: number | null) => (r === null ? '—' : `${Math.round(r * 100)} %`);
  const tone = (r: number | null) => (r === null ? 'bg-grid' : r >= 0.85 && r <= 1.15 ? 'bg-good' : r >= 0.7 && r <= 1.3 ? 'bg-carb' : 'bg-crit');
  return (
    <div className="card !gap-2">
      <div className="flex items-baseline gap-2">
        <span className="card-title !mb-0">Precisión de gramos en fotos</span>
        <span className="flex-1" />
        <span className={`h-2.5 w-2.5 rounded-full ${tone(p.realVsEstimated)}`} />
        <span className="text-[22px] font-bold tabular-nums">{pctOf(p.realVsEstimated)}</span>
      </div>
      <div className="text-[13px] text-ink2">
        {p.corrected
          ? <>Cuando corriges los gramos de una foto, lo real es el <b>{pctOf(p.realVsEstimated)}</b> de lo estimado (100 % = acierta; por debajo, se pasa). Has corregido {p.corrected} de {p.photoMeals} fotos.</>
          : `Sin correcciones de gramos en ${p.photoMeals} fotos de este periodo.`}
      </div>
      {p.weeks.length > 1 && (
        <div className="flex flex-col gap-1 text-[12.5px]">
          {p.weeks.map((w) => (
            <div key={w.week} className="flex items-center gap-2 tabular-nums">
              <span className="w-[86px] text-muted">sem. {w.week.slice(8)}/{w.week.slice(5, 7)}</span>
              <span className={`h-2 w-2 rounded-full ${tone(w.realVsEstimated)}`} />
              <span className="w-[44px]">{pctOf(w.realVsEstimated)}</span>
              <span className="text-muted">{w.corrected} de {w.photoMeals} fotos corregidas</span>
            </div>
          ))}
        </div>
      )}
      <div className="text-[12px] text-muted">Mejora si baja el número de fotos corregidas y el porcentaje se acerca a 100 %.</div>
    </div>
  );
}

export function EvaluationsPanel() {
  const [days, setDays] = useState(30);
  const [agent, setAgent] = useState('');
  const [onlyLow, setOnlyLow] = useState(false);
  const params = new URLSearchParams({ days: String(days) });
  if (agent) params.set('agent', agent);
  if (onlyLow) params.set('maxScore', '6');
  const { data } = useSWR<EvaluationsDTO>(`/api/evaluations?${params}`, fetcher);
  const improvements = (data?.verdicts ?? []).filter((v) => v.improvement);

  return (
    <>
      <div className="flex flex-wrap items-center gap-2">
        <div className="seg">
          {[7, 30, 90].map((d) => <button key={d} aria-pressed={days === d} onClick={() => setDays(d)}>{d} días</button>)}
        </div>
        <label className="flex items-center gap-1.5 text-[13px] text-ink2">
          <input type="checkbox" checked={onlyLow} onChange={(e) => setOnlyLow(e.target.checked)} /> Solo notas de 6 o menos
        </label>
      </div>

      {data && <PortionCard p={data.portions} />}

      <div className="grid gap-3 sm:grid-cols-2">
        {data?.byAgent.map((a) => (
          <button key={a.agent} className={`card text-left ${agent === a.agent ? '!border-accent' : ''}`} onClick={() => setAgent(agent === a.agent ? '' : a.agent)} aria-pressed={agent === a.agent}>
            <div className="flex items-baseline gap-2">
              <span className="card-title !mb-0">{AGENT_LABEL[a.agent] ?? a.agent}</span>
              <span className="flex-1" />
              {a.avgScore !== null && <span className={`h-2.5 w-2.5 rounded-full ${dot(a.avgScore)}`} />}
              <span className="text-[22px] font-bold tabular-nums">{a.avgScore === null ? '—' : dec(a.avgScore)}</span>
            </div>
            <div className="text-[12.5px] text-ink2">
              {a.evaluated} de {a.runs} respuestas evaluadas
              {a.trend !== null && ` · ${a.trend >= 0 ? '▲' : '▼'} ${dec(Math.abs(a.trend))} frente a la primera mitad`}
              {a.low > 0 && ` · ${a.low} con 6 o menos`}
            </div>
            <div className="text-[12.5px] text-muted">
              {a.metaReviewed ? `Meta-juez de acuerdo con el juez en ${pct(a.metaAgreement)} de ${a.metaReviewed} revisiones` : 'Sin revisiones del meta-juez todavía'}
            </div>
            {a.evaluated === 0 && <div className="text-[12.5px] text-muted">Aún no tiene notas: se evalúa desde el 24-11-2026.</div>}
          </button>
        ))}
      </div>
      {data && data.byAgent.length === 0 && <div className="card text-ink2">No hay ejecuciones en este periodo.</div>}

      {improvements.length > 0 && (
        <>
          <div className="section">Mejoras que proponen los jueces{agent ? ` · ${AGENT_LABEL[agent] ?? agent}` : ''}</div>
          <div className="card !gap-1">
            {improvements.slice(0, 12).map((v) => (
              <div key={v.id} className="flex gap-2 border-t border-grid py-1.5 text-[13.5px] first:border-t-0">
                <span className={`mt-1.5 h-2 w-2 flex-none rounded-full ${dot(v.score)}`} />
                <span><b>{AGENT_LABEL[v.agent] ?? v.agent}:</b> {v.improvement} <a className="text-[12px] text-accent" href={turnHash(v.turnId)}>turno</a></span>
              </div>
            ))}
          </div>
        </>
      )}

      <div className="section">{onlyLow ? 'Notas bajas, las peores primero' : 'Últimas evaluaciones'}{agent ? ` · ${AGENT_LABEL[agent] ?? agent}` : ''}</div>
      {data?.verdicts.length === 0 && <div className="card text-ink2">Nada que mostrar con estos filtros.</div>}
      {data?.verdicts.map((v) => <Verdict key={v.id} v={v} />)}
    </>
  );
}
