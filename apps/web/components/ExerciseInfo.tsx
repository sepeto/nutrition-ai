'use client';
// «Cómo se hace»: panel con la ficha de un ejercicio del catálogo. Arriba, su animación (todo el catálogo la tiene) y,
// debajo, cómo se hace: las indicaciones de técnica de la animación si las trae o, si no, los pasos del ejercicio
// (`howTo`). Siempre, los músculos que trabaja (en la figura y en texto) y el material. Un ejercicio de fuera del
// catálogo no tiene animación y no deja hueco. Se abre desde cualquier lista. `InfoButton` es la puerta desde una fila.
import type { ReactNode } from 'react';
import { EQUIPMENT_LABEL, type ExerciseDTO } from '@nutrition/shared';
import { STRETCH_NOTE, WARMUP_NOTE, amountMode, aroundExercise, exerciseLevels, mainWork, muscleNames, shortName } from '@/lib/exerciseLogic';
import { useCatalog } from '@/lib/useCatalog';
import { moveFor } from '@/lib/moveFrames';
import { MoveAnimation, MoveThumb } from './MoveAnimation';
import { FocusBars } from './FocusBars';
import { MuscleMap } from './MuscleMap';
import { Sheet } from './Sheet';

const MEASURED = { minutes: 'Se apunta en minutos.', hold: 'Se apunta en series de segundos aguantando la postura.', reps: 'Se apunta en series × repeticiones.' } as const;

/** ¿Trae sus pasos de «cómo se hace»? (Hoy, los estiramientos del catálogo.) */
export const hasSteps = (e: Pick<ExerciseDTO, 'howTo'>) => (e.howTo?.length ?? 0) > 0;

/** ¿Tiene este ejercicio animación propia que la web sepa pintar? (La clave la da la API; las retiradas no cuentan.) */
export const hasMove = (e: Pick<ExerciseDTO, 'animation'>) => moveFor(e.animation) !== null;

/**
 * El ÚNICO icono de información de un ejercicio en toda la sección: una «i» en un círculo y, si el ejercicio tiene
 * animación de «Cómo se hace», un distintivo de reproducción en la esquina.
 */
export function InfoIcon({ animated = false, size = 30 }: { animated?: boolean; size?: number }) {
  return (
    <span className="relative inline-grid flex-none place-items-center rounded-full border border-line bg-surface2 text-ink2" style={{ width: size, height: size }} aria-hidden="true">
      <svg viewBox="0 0 24 24" width={size * 0.6} height={size * 0.6} fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round"><path d="M12 11v6" /><circle cx="12" cy="7.2" r="0.6" fill="currentColor" /></svg>
      {animated && (
        <span className="absolute -bottom-1 -right-1 grid place-items-center rounded-full bg-accent text-accent-ink shadow-[0_0_0_1.5px_var(--surface)]" style={{ width: size * 0.46, height: size * 0.46 }}>
          <svg viewBox="0 0 10 10" width={size * 0.22} height={size * 0.22} fill="currentColor"><path d="M2.5 1.2v7.6L9 5z" /></svg>
        </span>
      )}
    </span>
  );
}

/** ¿La animación trae sus propias indicaciones de técnica? Si no, «cómo se hace» son los pasos del ejercicio. */
const moveHasCues = (e: Pick<ExerciseDTO, 'animation'>) => (moveFor(e.animation)?.cues.length ?? 0) > 0;

/**
 * Lo que va en el botón de «cómo se hace» de una fila: la miniatura del movimiento (dos posiciones alternándose) o,
 * si el ejercicio no tiene animación, el icono de información.
 */
export function InfoThumb({ exercise, size = 30 }: { exercise: Pick<ExerciseDTO, 'animation'>; size?: number }) {
  return hasMove(exercise) ? <MoveThumb id={exercise.animation} /> : <InfoIcon size={size} />;
}

/** Texto corto de lo que trabaja un ejercicio: «pecho y tríceps · apoyo: hombros». */
export function musclesLine(e: Pick<ExerciseDTO, 'primaryMuscles' | 'secondaryMuscles'>): string {
  const main = muscleNames(e.primaryMuscles);
  const support = muscleNames(e.secondaryMuscles);
  if (!main && !support) return 'todo el cuerpo, suave';
  return [main, support && `${main ? 'apoyo: ' : ''}${support}`].filter(Boolean).join(' · ');
}

export function ExerciseInfoSheet({ exercise, onClose, footer, onOpen }: { exercise: ExerciseDTO; onClose: () => void; footer?: ReactNode; /** Abrir la ficha de otro ejercicio (su calentamiento o su estiramiento). */ onOpen?: (e: ExerciseDTO) => void }) {
  const { catalog } = useCatalog();
  const main = exercise.stretch ? null : mainWork(exercise);
  const around = catalog && onOpen ? aroundExercise(catalog, exercise) : { warmup: null, stretch: null };
  const link = (label: string, e: ExerciseDTO) => (
    <button key={e.id} type="button" className="press flex min-h-11 w-full items-center gap-2 border-t border-grid text-left first:border-t-0" onClick={() => onOpen?.(e)}>
      <span className="w-[62px] flex-none text-[11.5px] font-bold uppercase tracking-wide text-muted">{label}</span>
      <span className="min-w-0 flex-1 truncate text-[14px] font-semibold">{shortName(e)}</span>
      <span aria-hidden className="flex-none text-accent">›</span>
    </button>
  );
  return (
    <Sheet title={exercise.name} subtitle={hasMove(exercise) || hasSteps(exercise) ? 'Cómo se hace' : 'Qué trabaja'} onClose={onClose} footer={footer}>
      <div className="flex flex-col gap-4">
        {exercise.animation && hasMove(exercise) && <MoveAnimation id={exercise.animation} primary={exercise.primaryMuscles} secondary={exercise.secondaryMuscles} />}
        {hasSteps(exercise) && !moveHasCues(exercise) && (
          <div className="card vol-soft">
            <div className="card-title">Cómo se hace</div>
            <ol className="mt-1 flex flex-col gap-2.5">
              {exercise.howTo.map((step, i) => (
                <li key={step} className="flex gap-2.5 text-[14px] leading-snug">
                  <span aria-hidden className="grid h-6 w-6 flex-none place-items-center rounded-full bg-surface2 text-[12px] font-bold tabular-nums text-ink2">{i + 1}</span>
                  <span className="min-w-0 flex-1">{step}</span>
                </li>
              ))}
            </ol>
            {exercise.stretch && <p className="mt-3 border-t border-grid pt-2 text-[12.5px] text-ink2">{exercise.warmup ? WARMUP_NOTE : STRETCH_NOTE}</p>}
          </div>
        )}
        <div className="card vol-soft">
          <div className="card-title">{exercise.warmup ? 'Qué calienta' : exercise.stretch ? 'Qué estira' : 'Dónde trabaja'}</div>
          {main && <p className="text-[14px] font-semibold leading-snug">{main.text}</p>}
          {!exercise.stretch && <div className="card-sub !mb-1">Cada barra, comparada con el músculo que más trabaja. {exercise.focus?.some((f) => f.parts.length) ? 'Toca un músculo para ver cómo se reparte entre sus partes.' : ''}</div>}
          <div className="mt-2 flex items-start gap-3">
            <div className="w-[128px] flex-none"><MuscleMap levels={exerciseLevels(exercise)} size={128} /></div>
            <div className="min-w-0 flex-1"><FocusBars focus={exercise.focus ?? []} highlight={main?.muscle ?? null} mark={main?.part ?? null} /></div>
          </div>
          <p className="mt-2 text-[12.5px] text-ink2"><span className="font-semibold text-muted">Material:</span> {EQUIPMENT_LABEL[exercise.equipment]}</p>
          <p className="mt-2 border-t border-grid pt-2 text-[12.5px] text-ink2">
            {MEASURED[amountMode(exercise)]}
            {exercise.source === 'ESTIMATED' && ' Ejercicio fuera del catálogo: intensidad y músculos estimados.'}
          </p>
        </div>
        {(around.warmup || around.stretch) && (
          <div className="card vol-soft !py-1">
            {around.warmup && link('Antes', around.warmup)}
            {around.stretch && link('Después', around.stretch)}
          </div>
        )}
      </div>
    </Sheet>
  );
}
