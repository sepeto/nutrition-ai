'use client';
// Asistente de rutinas (la «varita»): una entrevista corta de toques (objetivo, días, sitio, tiempo, nivel, músculos a
// reforzar) con forma de conversación. Desde la primera respuesta enseña arriba la semana propuesta (un cuerpo por
// día) y la va rehaciendo con cada respuesta; al acabar, el detalle día a día y sus sugerencias. No guarda nada: entrega
// el borrador al editor de rutina (`onDraft`), que es donde se retoca y se crea. La propuesta la calcula el servidor
// con reglas fijas (`POST /api/exercise/routine/plan`): ni la web calcula ni interviene ningún modelo.
import { useEffect, useRef, useState, type ReactNode } from 'react';
import {
  MUSCLE_LABEL, MUSCLES, PLAN_GOALS, PLAN_GOAL_LABEL, PLAN_LEVELS, PLAN_LEVEL_LABEL, PLAN_MINUTES, PLAN_PLACES, PLAN_PLACE_LABEL,
  type MuscleId, type RoutinePlanDTO,
} from '@nutrition/shared';
import { send } from '@/lib/api';
import { amountText, WEEKDAYS } from '@/lib/exerciseLogic';
import { int } from '@/lib/format';
import { answerText, isAnswered, nextStep, spreadWeekdays, toggleFocus, toggleWeekday, toPlanInput, WIZARD_QUESTION, WIZARD_STEPS, type WizardAnswers, type WizardStep } from '@/lib/routineWizardLogic';
import { friendlyError } from '@/lib/usePreview';
import { MuscleMini } from './MuscleMap';

/** La varita: el icono del asistente. */
export function WandIcon({ size = 18 }: { size?: number }) {
  return (
    <svg viewBox="0 0 24 24" width={size} height={size} fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" className="flex-none">
      <path d="M4 20 15 9" />
      <path d="m13.5 7.5 3 3" />
      <path className="wand-spark" d="M18 2.5v3M16.5 4h3" />
      <path className="wand-spark" style={{ animationDelay: '0.5s' }} d="M21 9.5v2M20 10.5h2" />
      <path className="wand-spark" style={{ animationDelay: '1s' }} d="M9.5 3v2M8.5 4h2" />
    </svg>
  );
}

const DAY_LETTER = ['L', 'M', 'X', 'J', 'V', 'S', 'D'];

/** La semana de un vistazo: siete columnas, con el cuerpo del día en las que se entrena. */
function WeekStrip({ plan, loading }: { plan: RoutinePlanDTO | null; loading: boolean }) {
  return (
    <div className={`vol-soft sticky top-0 z-[1] before:absolute before:inset-x-0 before:-top-3 before:h-3 before:bg-page rounded-2xl border border-line bg-surface px-2 py-2 transition-opacity ${loading ? 'opacity-60' : ''}`} aria-live="polite">
      <div className="grid grid-cols-7 gap-1">
        {DAY_LETTER.map((letter, idx) => {
          const day = plan?.days.find((d) => d.weekday === idx + 1);
          return (
            <div key={letter} className={`flex min-w-0 flex-col items-center gap-0.5 rounded-xl py-1 ${day ? 'bg-surface2' : ''}`}>
              <span className={`text-[11.5px] font-bold ${day ? 'text-ink' : 'text-muted'}`}>{letter}</span>
              <div className="grid h-[38px] place-items-center">
                {day ? <span key={`${day.title}-${day.items.length}`} className="pop"><MuscleMini levels={day.levels} height={38} /></span> : <span className="text-muted" aria-hidden>·</span>}
              </div>
              <span className="w-full truncate text-center text-[9.5px] leading-tight text-ink2">{day ? day.title.replace('Cuerpo entero', 'Todo') : 'Descanso'}</span>
            </div>
          );
        })}
      </div>
      <p className="mt-1.5 text-center text-[12.5px] tabular-nums text-ink2">
        {plan
          ? <><b className="text-ink">{plan.name}</b> · unas {int(plan.week.kcal)} kcal a la semana{plan.week.cardioMinutes > 0 ? ` · ${int(plan.week.cardioMinutes)} min de cardio` : ''}</>
          : 'Tu semana irá apareciendo aquí.'}
      </p>
    </div>
  );
}

const Bot = ({ children }: { children: ReactNode }) => (
  <div className="row-in flex items-start gap-2">
    <span className="mt-0.5 grid h-7 w-7 flex-none place-items-center rounded-full bg-accent text-accent-ink"><WandIcon size={15} /></span>
    <div className="min-w-0 flex-1 rounded-2xl rounded-tl-md bg-surface px-3 py-2 text-[14px] shadow-[0_0_0_1px_var(--line)]">{children}</div>
  </div>
);

const Option = ({ on = false, onClick, children }: { on?: boolean; onClick: () => void; children: ReactNode }) => (
  <button type="button" aria-pressed={on} onClick={onClick} className={`btn-lg press !justify-start text-left ${on ? '!border-ink' : ''}`}>{children}</button>
);

/** `suggestFocus`: el músculo que menos se ha trabajado estos días (si se sabe), para proponerlo como prioridad. */
export function RoutineWizard({ suggestFocus, onDraft, onCancel }: { suggestFocus?: MuscleId | null; onDraft: (plan: RoutinePlanDTO) => void; onCancel: () => void }) {
  const [answers, setAnswers] = useState<WizardAnswers>({});
  /** Paso que se está respondiendo (o corrigiendo); null = entrevista completa, se ve el detalle. */
  const [editing, setEditing] = useState<WizardStep | null>('goal');
  const [daysDraft, setDaysDraft] = useState<number[]>([1, 3, 5]);
  const [focusDraft, setFocusDraft] = useState<MuscleId[]>([]);
  const [plan, setPlan] = useState<RoutinePlanDTO | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [attempt, setAttempt] = useState(0);
  const end = useRef<HTMLDivElement>(null);

  const started = WIZARD_STEPS.some((s) => isAnswered(s, answers));
  // Mientras se eligen los días o las prioridades, la propuesta ya va con lo marcado (sin esperar a «Listo»).
  const live: WizardAnswers = {
    ...answers,
    ...(editing === 'days' && daysDraft.length ? { weekdays: daysDraft } : {}),
    ...(editing === 'focus' ? { focus: focusDraft } : {}),
  };
  const body = JSON.stringify(toPlanInput(live));
  useEffect(() => {
    if (!started) return;
    let alive = true;
    setLoading(true);
    send('POST', '/api/exercise/routine/plan', JSON.parse(body))
      .then((p) => { if (alive) { setPlan(p as RoutinePlanDTO); setError(''); } })
      .catch((e: unknown) => { if (alive) setError(friendlyError(e, 'No se pudo preparar la propuesta')); })
      .finally(() => { if (alive) setLoading(false); });
    return () => { alive = false; };
  }, [body, started, attempt]);

  // Cada paso nuevo (o el detalle final) queda a la vista sin que la persona tenga que buscarlo.
  useEffect(() => { end.current?.scrollIntoView({ block: 'nearest', behavior: 'smooth' }); }, [editing, plan]);

  const answer = (patch: Partial<WizardAnswers>) => {
    const next = { ...answers, ...patch };
    setAnswers(next);
    setEditing(nextStep(next));
  };
  const edit = (step: WizardStep) => {
    if (step === 'days') setDaysDraft(answers.weekdays ?? [1, 3, 5]);
    if (step === 'focus') setFocusDraft(answers.focus ?? []);
    setEditing(step);
  };

  const options = (step: WizardStep) => {
    switch (step) {
      case 'goal': return <div className="mt-2 flex flex-col gap-1.5">{PLAN_GOALS.map((g) => <Option key={g} on={answers.goal === g} onClick={() => answer({ goal: g })}>{PLAN_GOAL_LABEL[g]}</Option>)}</div>;
      case 'place': return <div className="mt-2 flex flex-col gap-1.5">{PLAN_PLACES.map((p) => <Option key={p} on={answers.place === p} onClick={() => answer({ place: p })}>{PLAN_PLACE_LABEL[p]}</Option>)}</div>;
      case 'level': return <div className="mt-2 flex flex-col gap-1.5">{PLAN_LEVELS.map((l) => <Option key={l} on={answers.level === l} onClick={() => answer({ level: l })}>{PLAN_LEVEL_LABEL[l]}</Option>)}</div>;
      case 'minutes': return <div className="mt-2 flex flex-wrap gap-1.5">{PLAN_MINUTES.map((m) => <Option key={m} on={answers.minutes === m} onClick={() => answer({ minutes: m })}>{m} min</Option>)}</div>;
      case 'days': return (
        <div className="mt-2 flex flex-col gap-2">
          <div className="flex flex-wrap items-center gap-1.5 text-[12.5px] text-ink2">
            <span>Te los reparto:</span>
            {[2, 3, 4, 5].map((n) => <button key={n} type="button" className="chip press !px-3 !py-1.5 !text-[13px]" onClick={() => setDaysDraft(spreadWeekdays(n))}>{n} días</button>)}
          </div>
          <div className="grid grid-cols-7 gap-1" role="group" aria-label="Días de entrenamiento">
            {WEEKDAYS.map((name, idx) => {
              const on = daysDraft.includes(idx + 1);
              return (
                <button key={name} type="button" aria-pressed={on} aria-label={name} onClick={() => setDaysDraft((d) => toggleWeekday(d, idx + 1))}
                  className={`press grid h-11 place-items-center rounded-xl border text-[14px] font-bold ${on ? 'border-transparent bg-accent text-accent-ink' : 'border-line bg-surface text-ink2'}`}>
                  {DAY_LETTER[idx]}
                </button>
              );
            })}
          </div>
          <button type="button" className="btn-lg btn-primary self-start" disabled={daysDraft.length === 0} onClick={() => answer({ weekdays: daysDraft })}>
            {daysDraft.length === 0 ? 'Elige algún día' : `Listo · ${daysDraft.length} ${daysDraft.length === 1 ? 'día' : 'días'}`}
          </button>
        </div>
      );
      case 'focus': return (
        <div className="mt-2 flex flex-col gap-2">
          {suggestFocus && !focusDraft.includes(suggestFocus) && (
            <button type="button" className="press rounded-xl bg-surface2 px-3 py-2 text-left text-[13px] text-ink2" onClick={() => setFocusDraft((f) => toggleFocus(f, suggestFocus))}>
              Sugerencia: lo que menos has trabajado estos días es <b className="text-ink">{MUSCLE_LABEL[suggestFocus].toLowerCase()}</b>. Toca para darle prioridad.
            </button>
          )}
          <div className="flex flex-wrap gap-1.5" role="group" aria-label="Músculos a reforzar">
            {MUSCLES.map((m) => {
              const on = focusDraft.includes(m);
              return (
                <button key={m} type="button" aria-pressed={on} disabled={!on && focusDraft.length >= 3} onClick={() => setFocusDraft((f) => toggleFocus(f, m))}
                  className={`press min-h-9 rounded-full border px-3 text-[13px] font-semibold disabled:opacity-40 ${on ? 'border-transparent bg-accent text-accent-ink' : 'border-line bg-surface text-ink2'}`}>
                  {MUSCLE_LABEL[m]}
                </button>
              );
            })}
          </div>
          <button type="button" className="btn-lg btn-primary self-start" onClick={() => answer({ focus: focusDraft })}>{focusDraft.length ? 'Listo' : 'Ninguno en especial'}</button>
        </div>
      );
    }
  };

  // Se ven los pasos respondidos y, si lo hay, el que toca; los de después esperan.
  const visible = WIZARD_STEPS.filter((s) => isAnswered(s, answers) || s === editing);
  const complete = editing === null && nextStep(answers) === null;

  return (
    <div className="ex-scope flex flex-col gap-3">
      <WeekStrip plan={started ? plan : null} loading={loading} />

      {!started && (
        <Bot>Te hago seis preguntas rápidas y te preparo una semana a tu medida. Luego la retocas a tu gusto y decides cuánto dura.</Bot>
      )}

      {visible.map((step) => (step === editing
        ? <Bot key={step}><p className="font-semibold">{WIZARD_QUESTION[step]}</p>{options(step)}</Bot>
        : (
          <div key={step} className="flex flex-col items-end gap-0.5">
            <span className="mr-1 text-[11.5px] text-muted">{WIZARD_QUESTION[step]}</span>
            <button type="button" className="press max-w-[85%] rounded-2xl rounded-tr-md bg-accent px-3 py-2 text-left text-[14px] font-semibold text-accent-ink" onClick={() => edit(step)} aria-label={`${WIZARD_QUESTION[step]} ${answerText(step, answers)}. Cambiar`}>
              {answerText(step, answers)} <span className="font-normal opacity-70" aria-hidden>✎</span>
            </button>
          </div>
        )))}

      {error && (
        <div className="card text-[13.5px]" role="alert">
          <p className="text-crit">{error}</p>
          <button type="button" className="btn-lg mt-2" onClick={() => setAttempt((n) => n + 1)}>Reintentar</button>
        </div>
      )}

      {complete && plan && (
        <>
          <Bot>
            <p className="font-semibold">Esta es mi propuesta para tu semana.</p>
            <ul className="mt-1.5 flex list-disc flex-col gap-1 pl-4 text-[13px] text-ink2">{plan.notes.map((n) => <li key={n}>{n}</li>)}</ul>
          </Bot>
          {plan.days.map((d, idx) => (
            <section key={d.weekday} className="card row-in" style={{ '--i': idx } as React.CSSProperties} aria-label={`${WEEKDAYS[d.weekday - 1]}: ${d.title}`}>
              <div className="flex items-center gap-3">
                <MuscleMini levels={d.levels} height={48} />
                <div className="min-w-0 flex-1">
                  <h3 className="card-title">{WEEKDAYS[d.weekday - 1]} · {d.title}</h3>
                  <div className="text-[12.5px] tabular-nums text-muted">{d.items.length} ejercicios · unas {int(d.kcal)} kcal</div>
                </div>
              </div>
              {d.items.map((i) => (
                <div key={i.exercise.id} className="mt-1.5 flex items-center gap-2 border-t border-grid pt-1.5 text-[13.5px]">
                  <span className="min-w-0 flex-1 truncate">{i.exercise.name}</span>
                  <b className="whitespace-nowrap tabular-nums">{amountText(i, i.exercise)}</b>
                </div>
              ))}
            </section>
          ))}
          {plan.days.length === 0 && <p className="card text-[13.5px] text-ink2">Con esas respuestas no encuentro ejercicios en el catálogo. Cambia el sitio o créala a mano.</p>}
        </>
      )}
      {/* El margen deja el final por encima de la barra fija de abajo al desplazarse hasta aquí. */}
      <div ref={end} className="scroll-mb-24" />

      <div className="sticky bottom-0 z-[1] -mx-1 flex flex-wrap items-center gap-2 rounded-2xl border border-line bg-surface px-3 py-2.5 shadow-lg">
        {complete && plan && plan.days.length > 0
          ? <button type="button" className="btn-lg btn-primary min-w-0 flex-1" disabled={loading} onClick={() => onDraft(plan)}>Retocar y crear</button>
          : <span className="min-w-0 flex-1 text-[12.5px] text-muted">{started ? `Pregunta ${Math.min(WIZARD_STEPS.length, WIZARD_STEPS.filter((s) => isAnswered(s, answers)).length + 1)} de ${WIZARD_STEPS.length}` : 'Nada se guarda hasta que tú la crees.'}</span>}
        <button type="button" className="btn-lg" onClick={onCancel}>Cancelar</button>
      </div>
    </div>
  );
}
