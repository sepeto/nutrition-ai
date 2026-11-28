'use client';
// «Cómo se hace»: panel con la ficha de un ejercicio del catálogo. Si el movimiento tiene animación propia, la enseña
// con sus indicaciones de técnica; siempre, los músculos que trabaja (en la figura y en texto) y el material. Los
// ejercicios sin animación no dejan hueco: simplemente no hay bloque de animación. Se abre desde cualquier lista.
import type { ReactNode } from 'react';
import { EQUIPMENT_LABEL, type ExerciseDTO } from '@nutrition/shared';
import { amountMode, exerciseLevels, muscleNames } from '@/lib/exerciseLogic';
import { moveFor } from '@/lib/moveFrames';
import { MoveAnimation } from './MoveAnimation';
import { MuscleMap } from './MuscleMap';
import { Sheet } from './Sheet';

const MEASURED = { minutes: 'Se apunta en minutos.', hold: 'Se apunta en series de segundos aguantando la postura.', reps: 'Se apunta en series × repeticiones.' } as const;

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

/** Texto corto de lo que trabaja un ejercicio: «pecho y tríceps · apoyo: hombros». */
export function musclesLine(e: Pick<ExerciseDTO, 'primaryMuscles' | 'secondaryMuscles'>): string {
  const main = muscleNames(e.primaryMuscles);
  const support = muscleNames(e.secondaryMuscles);
  if (!main && !support) return 'todo el cuerpo, suave';
  return [main, support && `${main ? 'apoyo: ' : ''}${support}`].filter(Boolean).join(' · ');
}

export function ExerciseInfoSheet({ exercise, onClose, footer }: { exercise: ExerciseDTO; onClose: () => void; footer?: ReactNode }) {
  return (
    <Sheet title={exercise.name} subtitle={hasMove(exercise) ? 'Cómo se hace' : 'Qué trabaja'} onClose={onClose} footer={footer}>
      <div className="flex flex-col gap-4">
        {exercise.animation && hasMove(exercise) && <MoveAnimation id={exercise.animation} primary={exercise.primaryMuscles} secondary={exercise.secondaryMuscles} />}
        <div className="card">
          <div className="card-title">Músculos que trabaja</div>
          <div className="mt-2 flex items-center gap-3">
            <div className="w-[150px] flex-none"><MuscleMap levels={exerciseLevels(exercise)} size={150} /></div>
            <dl className="min-w-0 flex-1 text-[13.5px]">
              {exercise.primaryMuscles.length > 0 && <><dt className="flex items-center gap-1.5 text-[12px] font-semibold text-muted"><i className="inline-block h-2 w-2 rounded-full bg-[var(--m3)]" />Principales</dt><dd className="mb-2 first-letter:uppercase">{muscleNames(exercise.primaryMuscles)}</dd></>}
              {exercise.secondaryMuscles.length > 0 && <><dt className="flex items-center gap-1.5 text-[12px] font-semibold text-muted"><i className="inline-block h-2 w-2 rounded-full bg-[var(--m1)]" />De apoyo</dt><dd className="mb-2 first-letter:uppercase">{muscleNames(exercise.secondaryMuscles)}</dd></>}
              <dt className="text-[12px] font-semibold text-muted">Material</dt>
              <dd>{EQUIPMENT_LABEL[exercise.equipment]}</dd>
            </dl>
          </div>
          <p className="mt-2 border-t border-grid pt-2 text-[12.5px] text-ink2">
            {MEASURED[amountMode(exercise)]}
            {exercise.source === 'ESTIMATED' && ' Ejercicio fuera del catálogo: intensidad y músculos estimados.'}
          </p>
        </div>
      </div>
    </Sheet>
  );
}
