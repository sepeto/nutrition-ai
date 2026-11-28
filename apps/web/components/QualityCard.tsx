'use client';
// Tarjeta «Calidad de la semana» de la pestaña Hoy: contadores de los últimos 7 días (plantas distintas, fruta y verdura,
// fermentados, legumbres, pescado azul, ultraprocesados, alcohol) y, plegados, seis micronutrientes frente a su referencia.
// Solo pinta lo que devuelve `GET /api/quality/week`: los números y el «≥» (dato incompleto) los decide el backend.
import useSWR from 'swr';
import { MICRO_LABEL, MICRO_UNIT, type Covered, type WeeklyQualityDTO } from '@nutrition/shared';
import { fetcher } from '@/lib/api';
import { dec, int } from '@/lib/format';

/** «—» si no hay ningún dato; «≥» delante si falta el de parte de lo comido. */
const shown = (c: Covered, text: string) => (c.coverage <= 0 ? '—' : `${c.atLeast ? '≥ ' : ''}${text}`);
const times = (n: number) => `${int(n)} ${n === 1 ? 'vez' : 'veces'}`;

function Cell({ label, value, hint }: { label: string; value: string; hint: string }) {
  return (
    <div className="min-w-0">
      <div className="truncate text-[12px] font-semibold text-muted">{label}</div>
      <div className="text-[16px] font-bold leading-tight tabular-nums">{value}</div>
      <div className="truncate text-[11.5px] text-muted">{hint}</div>
    </div>
  );
}

export function QualityCard({ today }: { today: string }) {
  const { data: q } = useSWR<WeeklyQualityDTO>(`/api/quality/week?end=${today}`, fetcher);
  if (!q) return null;
  return (
    <div className="card">
      <div className="card-title">Calidad de la semana</div>
      <div className="card-sub">
        {q.daysWithData
          ? `Últimos 7 días, ${q.daysWithData} con registro. «≥» indica un mínimo: falta el dato de parte de lo comido.`
          : 'Aún no hay comidas registradas en los últimos 7 días.'}
      </div>
      {q.daysWithData > 0 && (
        <>
          <div className="grid grid-cols-2 gap-x-3 gap-y-3 md:grid-cols-4">
            <Cell label="Plantas distintas" value={shown(q.plants, `${int(q.plants.count)} de ${q.plants.target}`)} hint="verdura, fruta, legumbre, integral…" />
            <Cell label="Fruta y verdura" value={shown(q.fruitVeg, `${dec(q.fruitVeg.servingsPerDay)} al día`)} hint={`raciones de 80 g · ref. ${q.fruitVeg.reference}`} />
            <Cell label="Fermentados" value={shown(q.fermented, `${int(q.fermented.servings)} ${q.fermented.servings === 1 ? 'ración' : 'raciones'}`)} hint="yogur, kéfir, queso curado…" />
            <Cell label="Legumbres" value={shown(q.legumes, times(q.legumes.times))} hint="comidas con legumbre" />
            <Cell label="Pescado azul" value={shown(q.oilyFish, times(q.oilyFish.times))} hint="salmón, atún, sardina…" />
            <Cell label="Ultraprocesados" value={shown(q.ultraProcessed, `${int(q.ultraProcessed.pctKcal)} %`)} hint="de las kcal de la semana" />
            <Cell label="Alcohol" value={shown(q.alcohol, `${dec(q.alcohol.units)} ${q.alcohol.units === 1 ? 'unidad' : 'unidades'}`)} hint="1 unidad = 10 g de alcohol" />
          </div>
          {q.plants.names.length > 0 && <div className="mt-2.5 text-[12px] text-muted">Plantas de la semana: {q.plants.names.join(', ')}.</div>}

          <details className="mt-3 border-t border-line pt-2.5">
            <summary className="cursor-pointer text-[13px] font-semibold">Vitaminas y minerales</summary>
            <div className="mb-2 mt-1 text-[12px] text-muted">
              Media diaria frente al valor de referencia de las etiquetas (UE). Son valores de tablas, orientativos: solo cuentan los alimentos con dato.
            </div>
            <div className="flex flex-col gap-2">
              {q.micros.map((m) => {
                const unit = MICRO_UNIT[m.key];
                const amount = (n: number) => (Number.isInteger(n) ? int(n) : dec(n));
                return (
                  <div key={m.key}>
                    <div className="flex items-baseline justify-between gap-2 text-[12.5px]">
                      <span className="font-semibold">{MICRO_LABEL[m.key]}</span>
                      <span className="tabular-nums text-ink2">
                        {m.coverage <= 0 ? 'sin dato' : `${m.atLeast ? '≥ ' : ''}${amount(m.dailyAvg)} ${unit} · ${m.atLeast ? '≥ ' : ''}${int(m.pct)} % de ${amount(m.reference)} ${unit}`}
                      </span>
                    </div>
                    <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-surface2"><div className="h-full rounded-full bg-accent" style={{ width: `${Math.min(100, m.pct)}%` }} /></div>
                    {m.coverage > 0 && m.atLeast && <div className="mt-0.5 text-[11.5px] text-muted">Con dato: el {int(m.coverage * 100)} % de lo comido.</div>}
                  </div>
                );
              })}
            </div>
          </details>
        </>
      )}
    </div>
  );
}
