'use client';
// Aviso «no has anotado tu peso»: las kcal de ejercicio dependen del peso corporal y, sin él, el servidor supone 70 kg.
// Permite anotarlo ahí mismo (POST /api/weights, el mismo registro de peso de la pestaña Hoy) sin salir de Ejercicio.
// Anotarlo sirve al momento: el servidor recalcula con el peso real las sesiones de ese día guardadas con el supuesto.
// Solo se enseña donde viene a cuento: con una sesión ya calculada con 70 kg, o en el paso de cantidades.
import { useState } from 'react';
import { revalidate, send } from '@/lib/api';
import { friendlyError } from '@/lib/usePreview';
import { toast } from './Toast';

export function WeightNudge({ assumedKg, onSaved }: { assumedKg: number; onSaved?: () => void }) {
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const kg = Number(text.trim().replace(',', '.'));
  const valid = text.trim() !== '' && kg >= 30 && kg <= 300;

  const save = async () => {
    if (!valid) { setError('Escribe tu peso en kilos (entre 30 y 300).'); return; }
    setBusy(true);
    setError('');
    try {
      await send('POST', '/api/weights', { weightKg: Math.round(kg * 10) / 10 });
      void revalidate('weights');
      void revalidate('exercise');
      toast('Peso anotado. Las kcal de hoy ya salen con tu peso.');
      onSaved?.();
    } catch (e) {
      setError(friendlyError(e, 'No se pudo anotar el peso'));
    } finally {
      setBusy(false);
    }
  };

  return (
    <form className="rounded-2xl border border-dashed border-axis bg-surface2 p-3 text-[13px] text-ink2" onSubmit={(e) => { e.preventDefault(); void save(); }}>
      <p><b className="text-ink">No has anotado tu peso.</b> Las kcal se están calculando con {assumedKg} kg. Anótalo y se recalculan a tu medida.</p>
      <div className="mt-2 flex items-center gap-2">
        <div className="relative min-w-0 flex-1">
          <input className="field h-11 w-full !pr-9 text-[16px] tabular-nums" inputMode="decimal" placeholder="Tu peso" value={text} onChange={(e) => setText(e.target.value)} aria-label="Tu peso en kilos" />
          <span className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-[12.5px] text-muted" aria-hidden>kg</span>
        </div>
        <button type="submit" className="btn-lg flex-none" disabled={busy}>{busy ? 'Guardando…' : 'Anotar peso'}</button>
      </div>
      {error && <p className="mt-1.5 text-crit" role="alert">{error}</p>}
    </form>
  );
}
