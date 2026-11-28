'use client';
// Tarjeta «Balance del día» de la pestaña Hoy: comido · gasto (basal + movimiento + ejercicio) · balance.
// Todas las cifras vienen de `DayDTO.energy`. Si la ficha está incompleta (`missing`), en vez de números va un aviso
// con enlace a Ajustes → ficha.
import type { EnergyDTO } from '@nutrition/shared';
import { int } from '@/lib/format';

const signed = (n: number) => `${n > 0 ? '+' : n < 0 ? '−' : ''}${int(Math.abs(n))}`;

export function EnergyCard({ energy: e }: { energy: EnergyDTO }) {
  const incomplete = e.missing.length > 0 || e.totalExpenditureKcal === null || e.balanceKcal === null;
  if (incomplete) {
    return (
      <div className="card !p-3 text-[13px] text-ink2">
        <div className="card-title text-ink">Balance del día</div>
        <p className="mt-0.5">
          Para calcular lo que gastas {e.missing.length ? <>falta en tu ficha: <b className="text-ink">{e.missing.join(', ')}</b>.</> : 'faltan datos en tu ficha.'}{' '}
          <a href="#settings/profile" className="font-semibold text-ink underline underline-offset-2">Completar la ficha</a>
        </p>
        <p className="mt-1 tabular-nums text-muted">Comido: {int(e.eatenKcal)} kcal · Ejercicio: {int(e.exerciseKcal)} kcal</p>
      </div>
    );
  }
  const balance = e.balanceKcal!;
  return (
    <div className="card !p-3">
      <div className="flex items-baseline justify-between gap-2">
        <div className="card-title">Balance del día</div>
        <div className="text-[11.5px] text-muted">kcal · comido − gasto</div>
      </div>
      <div className="mt-1.5 grid grid-cols-3 gap-2 tabular-nums">
        <div className="min-w-0">
          <div className="text-[12px] font-semibold text-muted">Comido</div>
          <div className="text-[19px] font-bold leading-tight">{int(e.eatenKcal)}</div>
        </div>
        <div className="min-w-0">
          <div className="text-[12px] font-semibold text-muted">Gasto</div>
          <div className="text-[19px] font-bold leading-tight">{int(e.totalExpenditureKcal!)}</div>
        </div>
        <div className="min-w-0">
          <div className="text-[12px] font-semibold text-muted">Balance</div>
          <div className="text-[19px] font-bold leading-tight">{signed(balance)}</div>
          <div className="text-[11.5px] text-muted">{balance < 0 ? 'déficit' : balance > 0 ? 'superávit' : 'en equilibrio'}</div>
        </div>
      </div>
      <div className="mt-1.5 flex flex-wrap gap-x-3 border-t border-grid pt-1.5 text-[12px] tabular-nums text-ink2">
        <span>Basal {int(e.bmrKcal ?? 0)}</span>
        <span>Día a día {int(e.dailyMovementKcal ?? 0)}</span>
        <span><i className="mr-1 inline-block h-1.5 w-1.5 rounded-full bg-move align-middle" />Ejercicio {int(e.exerciseKcal)}</span>
      </div>
    </div>
  );
}
