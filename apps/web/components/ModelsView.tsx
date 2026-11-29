'use client';
// Ajustes → Modelos (solo administrador): qué modelo usa cada agente y cada juez (Configuración) y qué tal lo hace cada uno (Eficacia).
import { useState } from 'react';
import useSWR from 'swr';
import { AGENTS, AGENT_LABEL, JUDGED_AGENTS, MODELS, modelLabel, type EfficacyDTO, type ModelConfig } from '@nutrition/shared';
import { fetcher, send } from '@/lib/api';
import { dec, int, secs, usd } from '@/lib/format';

const ROLE: Record<string, string> = {
  orchestrator: 'Habla contigo, decide a quién delegar y registra las comidas.',
  'food-vision': 'Mira las fotos, identifica alimentos y estima gramos.',
  'nutrition-coach': 'Analiza el día y propone qué comer.',
  'learning-memory': 'Detecta patrones en tus correcciones y propone reglas.',
};

function ModelSelect({ value, onChange, label }: { value: string; onChange: (v: string) => void; label: string }) {
  return (
    <select className="field w-full" value={value} onChange={(e) => onChange(e.target.value)} aria-label={label}>
      {MODELS.map((m) => <option key={m.id} value={m.id}>{m.label} · {m.input} / {m.output} $ por M tokens</option>)}
    </select>
  );
}

function Percent({ value, onChange, label }: { value: number; onChange: (v: number) => void; label: string }) {
  return (
    <label className="flex items-center justify-between gap-3 text-[13.5px]">
      <span className="text-ink2">{label}</span>
      <select className="field" value={value} onChange={(e) => onChange(Number(e.target.value))}>
        {[1, 0.5, 0.25, 0.1, 0].map((v) => <option key={v} value={v}>{v * 100} %</option>)}
      </select>
    </label>
  );
}

function Config() {
  const { data, mutate } = useSWR<{ config: ModelConfig }>('/api/settings/models', fetcher);
  const [draft, setDraft] = useState<ModelConfig | null>(null);
  const [note, setNote] = useState('');
  if (!data) return <div className="text-muted">Cargando…</div>;
  const cfg = draft ?? data.config;
  const edit = (fn: (c: ModelConfig) => void) => {
    const next = structuredClone(cfg);
    fn(next);
    setDraft(next);
    setNote('');
  };
  const save = () => send('PUT', '/api/settings/models', cfg).then(() => { setDraft(null); setNote('Guardado. Se aplica desde el siguiente mensaje.'); return mutate(); }).catch((e: Error) => setNote(e.message));

  return (
    <>
      <div className="section">Agentes</div>
      <div className="grid gap-3 md:grid-cols-2">
        {AGENTS.map((a) => (
          <div key={a} className="card">
            <div className="card-title">{AGENT_LABEL[a]}</div>
            <div className="card-sub">{ROLE[a]}</div>
            <ModelSelect label={`Modelo de ${AGENT_LABEL[a]}`} value={cfg.agents[a]} onChange={(v) => edit((c) => { c.agents[a] = v as never; })} />
          </div>
        ))}
      </div>

      <div className="section">Jueces</div>
      <div className="card flex flex-col gap-3">
        <label className="flex items-center justify-between gap-3">
          <span><span className="card-title">Evaluar las respuestas</span><br /><span className="text-[12.5px] text-muted">Un juez puntúa de 0 a 10 el trabajo de cada agente después de responderte. No retrasa el chat.</span></span>
          <input type="checkbox" className="h-5 w-5 accent-[var(--accent)]" checked={cfg.judges.enabled} onChange={(e) => edit((c) => { c.judges.enabled = e.target.checked; })} />
        </label>
        {JUDGED_AGENTS.map((a) => (
          <div key={a} className="grid items-center gap-1.5 md:grid-cols-[180px_1fr]">
            <span className="text-[13.5px] text-ink2">Juez de {AGENT_LABEL[a]}</span>
            <ModelSelect label={`Juez de ${AGENT_LABEL[a]}`} value={cfg.judges.models[a]} onChange={(v) => edit((c) => { c.judges.models[a] = v as never; })} />
          </div>
        ))}
        <Percent label="Respuestas que se evalúan" value={cfg.judges.sampleRate} onChange={(v) => edit((c) => { c.judges.sampleRate = v; })} />
      </div>

      <div className="card flex flex-col gap-3">
        <div>
          <div className="card-title">Meta-juez (juez de jueces)</div>
          <div className="text-[12.5px] text-muted">Revisa si la nota del juez es justa. Sirve para saber de qué jueces te puedes fiar.</div>
        </div>
        <ModelSelect label="Modelo del meta-juez" value={cfg.judges.metaModel} onChange={(v) => edit((c) => { c.judges.metaModel = v as never; })} />
        <Percent label="Veredictos que revisa" value={cfg.judges.metaSampleRate} onChange={(v) => edit((c) => { c.judges.metaSampleRate = v; })} />
      </div>

      <div className="flex items-center gap-3">
        <button className="btn btn-primary" disabled={!draft} onClick={save}>Guardar cambios</button>
        {draft && <button className="btn" onClick={() => setDraft(null)}>Descartar</button>}
        {note && <span className="text-[13px] text-ink2">{note}</span>}
      </div>
    </>
  );
}

const Stat = ({ label, value, sub }: { label: string; value: string; sub?: string }) => (
  <div className="card !p-3">
    <div className="text-[12px] font-semibold text-muted">{label}</div>
    <div className="mt-0.5 text-[22px] font-bold leading-tight tabular-nums">{value}</div>
    {sub && <div className="text-[11.5px] text-muted">{sub}</div>}
  </div>
);

/** Nota 0-10 como barra + número. La barra da la comparación; el número, el dato. */
function Score({ value }: { value: number | null }) {
  if (value === null) return <span className="text-muted">sin evaluar</span>;
  return (
    <span className="flex items-center gap-2">
      <span className="h-1.5 w-16 overflow-hidden rounded-full bg-surface2"><span className="block h-full rounded-full bg-kcal" style={{ width: `${value * 10}%` }} /></span>
      <b className="tabular-nums">{dec(value)}</b>
    </span>
  );
}

function Efficacy() {
  const [days, setDays] = useState(30);
  const { data } = useSWR<EfficacyDTO>(`/api/efficacy?days=${days}`, fetcher);
  if (!data) return <div className="text-muted">Cargando…</div>;
  const t = data.totals;
  return (
    <>
      <div className="seg self-start">
        {[7, 30, 90].map((d) => <button key={d} aria-pressed={days === d} onClick={() => setDays(d)}>{d} días</button>)}
      </div>
      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <Stat label="Nota media" value={t.avgScore === null ? '—' : dec(t.avgScore)} sub={`${int(t.evaluated)} respuestas evaluadas`} />
        <Stat label="Coste total" value={usd(t.costUsd)} sub={`${int(t.runs)} ejecuciones`} />
        <Stat label="Comidas registradas" value={int(t.mealsLogged)} />
        <Stat label="Corregidas por ti" value={t.mealsLogged ? `${int((t.mealsCorrected / t.mealsLogged) * 100)} %` : '—'} sub={`${int(t.mealsCorrected)} comidas`} />
      </div>

      <div className="section">Por agente y modelo</div>
      <div className="card overflow-x-auto !p-0">
        <table className="w-full min-w-[520px] text-[13.5px]">
          <thead><tr className="text-left text-[12px] text-muted">{['Agente', 'Modelo', 'Nota', 'Usos', 'Coste medio', 'Tiempo medio'].map((h) => <th key={h} className="px-3 py-2 font-semibold">{h}</th>)}</tr></thead>
          <tbody>
            {data.byAgentModel.map((r) => (
              <tr key={r.agent + r.model} className="border-t border-grid">
                <td className="px-3 py-2 font-semibold">{AGENT_LABEL[r.agent] ?? r.agent}</td>
                <td className="px-3 py-2">{modelLabel(r.model)}</td>
                <td className="px-3 py-2"><Score value={r.avgScore} /></td>
                <td className="px-3 py-2 tabular-nums">{int(r.runs)}</td>
                <td className="px-3 py-2 tabular-nums">{usd(r.avgCostUsd)}</td>
                <td className="px-3 py-2 tabular-nums">{secs(r.avgLatencyMs)}</td>
              </tr>
            ))}
            {data.byAgentModel.length === 0 && <tr><td colSpan={6} className="px-3 py-4 text-muted">Aún no hay ejecuciones en este periodo.</td></tr>}
          </tbody>
        </table>
      </div>

      <div className="section">Fiabilidad de los jueces</div>
      <div className="card">
        <div className="card-sub">Porcentaje de veredictos con los que el meta-juez está de acuerdo.</div>
        {data.judges.length === 0 && <div className="text-muted">El meta-juez aún no ha revisado ningún veredicto.</div>}
        {data.judges.map((j) => (
          <div key={j.judgeModel} className="flex items-center justify-between border-t border-grid py-2 first:border-t-0">
            <span className="font-semibold">{modelLabel(j.judgeModel)}</span>
            <span className="tabular-nums text-ink2">{j.agreement === null ? '—' : `${int(j.agreement * 100)} % de acuerdo`} · {int(j.reviewed)} revisados</span>
          </div>
        ))}
      </div>
    </>
  );
}

export function ModelsView() {
  const [sub, setSub] = useState<'config' | 'efficacy'>('config');
  return (
    <div className="relative h-full overflow-y-auto">
      <div className="mx-auto flex max-w-[900px] flex-col gap-3 p-4">
        <div className="seg self-start">
          <button aria-pressed={sub === 'config'} onClick={() => setSub('config')}>Configuración</button>
          <button aria-pressed={sub === 'efficacy'} onClick={() => setSub('efficacy')}>Eficacia</button>
        </div>
        {sub === 'config' ? <Config /> : <Efficacy />}
      </div>
    </div>
  );
}
