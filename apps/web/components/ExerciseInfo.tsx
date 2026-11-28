'use client';
// «Cómo se hace»: panel con la ficha de un ejercicio del catálogo. Si el movimiento tiene animación propia, la enseña
// con sus indicaciones de técnica; siempre, los músculos que trabaja (en la figura y en texto) y el material. Los
// ejercicios sin animación no dejan hueco: simplemente no hay bloque de animación. Se abre desde cualquier lista.
import type { ReactNode } from 'react';
import { EQUIPMENT_LABEL, type ExerciseDTO } from '@nutrition/shared';
import { amountMode, exerciseLevels, muscleNames } from '@/lib/exerciseLogic';
import { MoveAnimation } from './MoveAnimation';
import { MuscleMap } from './MuscleMap';
import { Sheet } from './Sheet';

const MEASURED = { minutes: 'Se apunta en minutos.', hold: 'Se apunta en series de segundos aguantando la postura.', reps: 'Se apunta en series × repeticiones.' } as const;

/** Texto corto de lo que trabaja un ejercicio: «pecho y tríceps · apoyo: hombros». */
export function musclesLine(e: Pick<ExerciseDTO, 'primaryMuscles' | 'secondaryMuscles'>): string {
  const main = muscleNames(e.primaryMuscles);
  const support = muscleNames(e.secondaryMuscles);
  if (!main && !support) return 'todo el cuerpo, suave';
  return [main, support && `${main ? 'apoyo: ' : ''}${support}`].filter(Boolean).join(' · ');
}

export function ExerciseInfoSheet({ exercise, onClose, footer }: { exercise: ExerciseDTO; onClose: () => void; footer?: ReactNode }) {
  return (
    <Sheet title={exercise.name} subtitle={exercise.animation ? 'Cómo se hace' : 'Qué trabaja'} onClose={onClose} footer={footer}>
      <div className="flex flex-col gap-4">
        {exercise.animation && <MoveAnimation id={exercise.animation} primary={exercise.primaryMuscles} secondary={exercise.secondaryMuscles} />}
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
