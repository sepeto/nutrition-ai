'use client';
// Tarjeta "Tu ficha" (Ajustes → Mi ficha y objetivos): datos personales que usan los agentes (y el cálculo del objetivo) y el objetivo
// sugerido frente al vigente. El cálculo lo hace la API (services/profile.ts); aquí solo se pinta y se edita.
import { useEffect, useState, type FormEvent } from 'react';
import useSWR from 'swr';
import type { ActivityLevel, GoalType, Macros, ProfileDTO, Sex, SuggestedGoalDTO } from '@nutrition/shared';
import { fetcher, send } from '@/lib/api';
import { dec, int } from '@/lib/format';

type ProfileResponse = { profile: ProfileDTO; goal: Macros; suggested: SuggestedGoalDTO };

const SEX: Record<Sex, string> = { MALE: 'Hombre', FEMALE: 'Mujer' };
const ACTIVITY: Record<ActivityLevel, string> = {
  SEDENTARY: 'Sedentaria (oficina, sin deporte)', LIGHT: 'Ligera (1-3 días/sem)', MODERATE: 'Moderada (3-5 días/sem)',
  HIGH: 'Alta (6-7 días/sem)', VERY_HIGH: 'Muy alta (trabajo físico + deporte)',
};
const GOAL: Record<GoalType, string> = { LOSE: 'Perder grasa', MAINTAIN: 'Mantener', GAIN: 'Ganar masa' };

type Form = { heightCm: string; birthDate: string; sex: string; activityLevel: string; goalType: string; restrictions: string; diet: string; notes: string };
const toForm = (p: ProfileDTO): Form => ({
  heightCm: p.heightCm ? String(p.heightCm) : '', birthDate: p.birthDate ?? '', sex: p.sex ?? '', activityLevel: p.activityLevel ?? '',
  goalType: p.goalType ?? '', restrictions: p.restrictions ?? '', diet: p.diet ?? '', notes: p.notes ?? '',
});

function MacroLine({ m }: { m: Macros }) {
  return <span className="tabular-nums">{int(m.kcal)} kcal · P {int(m.proteinG)} · H {int(m.carbsG)} · G {int(m.fatG)} g</span>;
}

export function ProfileCard() {
  const { data } = useSWR<ProfileResponse>('/api/profile', fetcher);
  const [editing, setEditing] = useState(false);
  const [form, setForm] = useState<Form | null>(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    if (data && !editing) setForm(toForm(data.profile));
  }, [data, editing]);
  if (!data || !form) return <div className="card text-muted">Cargando ficha…</div>;
  const { profile: p, goal, suggested } = data;

  const set = (k: keyof Form) => (e: { target: { value: string } }) => setForm({ ...form, [k]: e.target.value });
  async function save(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError('');
    try {
      await send('PUT', '/api/profile', {
        heightCm: form!.heightCm ? Number(form!.heightCm) : null, birthDate: form!.birthDate || null,
        sex: form!.sex || null, activityLevel: form!.activityLevel || null, goalType: form!.goalType || null,
        restrictions: form!.restrictions, diet: form!.diet, notes: form!.notes,
      });
      setEditing(false);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudo guardar');
    } finally {
      setBusy(false);
    }
  }
  const apply = () => send('POST', '/api/goal/apply-suggested').catch((err: Error) => setError(err.message));
  const sameGoal = suggested.goal && Math.abs(suggested.goal.kcal - goal.kcal) < 20 && Math.abs(suggested.goal.proteinG - goal.proteinG) < 5;

  const facts = [
    p.sex && SEX[p.sex], p.age != null && `${p.age} años`, p.heightCm && `${p.heightCm} cm`, p.weightKg && `${dec(p.weightKg)} kg`,
    p.activityLevel && `actividad ${ACTIVITY[p.activityLevel].split(' (')[0]!.toLowerCase()}`, p.goalType && GOAL[p.goalType].toLowerCase(),
  ].filter(Boolean);

  return (
    <div className="card flex flex-col gap-2.5">
      <div className="flex items-start justify-between gap-2">
        <div>
          <div className="card-title">Tu ficha</div>
          <div className="text-[12.5px] text-muted">La usan los agentes para calcular tu objetivo y personalizar consejos. También puedes contárselo en el chat.</div>
        </div>
        {!editing && <button className="btn shrink-0" onClick={() => setEditing(true)}>Editar</button>}
      </div>

      {editing ? (
        <form onSubmit={save} className="grid gap-2 sm:grid-cols-2">
          <label className="flex flex-col gap-1 text-[12.5px] font-semibold text-ink2">Altura (cm)
            <input className="field font-normal text-ink" inputMode="numeric" value={form.heightCm} onChange={set('heightCm')} placeholder="175" />
          </label>
          <label className="flex flex-col gap-1 text-[12.5px] font-semibold text-ink2">Fecha de nacimiento
            <input className="field font-normal text-ink" type="date" value={form.birthDate} onChange={set('birthDate')} />
          </label>
          <label className="flex flex-col gap-1 text-[12.5px] font-semibold text-ink2">Sexo (para el cálculo)
            <select className="field font-normal text-ink" value={form.sex} onChange={set('sex')}>
              <option value="">—</option>
              {Object.entries(SEX).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
            </select>
          </label>
          <label className="flex flex-col gap-1 text-[12.5px] font-semibold text-ink2">Actividad
            <select className="field font-normal text-ink" value={form.activityLevel} onChange={set('activityLevel')}>
              <option value="">—</option>
              {Object.entries(ACTIVITY).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
            </select>
          </label>
          <label className="flex flex-col gap-1 text-[12.5px] font-semibold text-ink2">Meta
            <select className="field font-normal text-ink" value={form.goalType} onChange={set('goalType')}>
              <option value="">—</option>
              {Object.entries(GOAL).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
            </select>
          </label>
          <label className="flex flex-col gap-1 text-[12.5px] font-semibold text-ink2">Tipo de dieta
            <input className="field font-normal text-ink" value={form.diet} onChange={set('diet')} placeholder="mediterránea, vegetariana…" />
          </label>
          <label className="flex flex-col gap-1 text-[12.5px] font-semibold text-ink2 sm:col-span-2">Alergias, intolerancias o lo que no comes
            <input className="field font-normal text-ink" value={form.restrictions} onChange={set('restrictions')} placeholder="lactosa, no como cerdo…" />
          </label>
          <label className="flex flex-col gap-1 text-[12.5px] font-semibold text-ink2 sm:col-span-2">Notas para el coach
            <textarea className="field min-h-[70px] font-normal text-ink" value={form.notes} onChange={set('notes')} placeholder="Entreno martes y jueves por la tarde, como a las 14:00…" />
          </label>
          <div className="flex gap-2 sm:col-span-2">
            <button type="submit" className="btn btn-primary" disabled={busy}>{busy ? 'Guardando…' : 'Guardar'}</button>
            <button type="button" className="btn" onClick={() => { setEditing(false); setError(''); }}>Cancelar</button>
          </div>
          <div className="text-[12px] text-muted sm:col-span-2">El peso se anota en la tarjeta Peso de la pestaña Hoy o diciéndoselo al chat.</div>
        </form>
      ) : (
        <div className="flex flex-col gap-1 text-[13.5px]">
          <div>{facts.length ? facts.join(' · ') : <span className="text-muted">Sin datos todavía.</span>}</div>
          {p.diet && <div><span className="text-muted">Dieta:</span> {p.diet}</div>}
          {p.restrictions && <div><span className="text-muted">No come / alergias:</span> {p.restrictions}</div>}
          {p.notes && <div className="whitespace-pre-wrap"><span className="text-muted">Notas:</span> {p.notes}</div>}
        </div>
      )}

      <div className="rounded-xl bg-surface2 px-3 py-2 text-[13px]">
        <div><span className="font-semibold">Objetivo actual:</span> <MacroLine m={goal} /></div>
        {suggested.goal ? (
          <>
            <div><span className="font-semibold">Sugerido:</span> <MacroLine m={suggested.goal} /></div>
            <div className="mt-0.5 text-[12px] text-muted">{suggested.explanation}</div>
            {!sameGoal && <button className="btn btn-primary mt-1.5" onClick={() => void apply()}>Usar el sugerido</button>}
          </>
        ) : (
          <div className="text-[12px] text-muted">Para sugerirte un objetivo faltan: {suggested.missing.join(', ')}.</div>
        )}
      </div>
      {error && <div className="text-[12.5px] text-crit">{error}</div>}
    </div>
  );
}
