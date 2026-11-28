'use client';
// Ajustes → Avisos y app: activar los avisos EN ESTE DISPOSITIVO (Web Push), elegir cuáles (objetivo de kcal superado;
// desayuno, comida o cena sin apuntar a una hora), mandar uno de prueba e instalar la app. Qué se envía y cuándo lo
// decide el servidor (services/reminders.ts); aquí solo se configura.
import { useState } from 'react';
import useSWR from 'swr';
import type { PushStateDTO, ReminderSettings } from '@nutrition/shared';
import { fetcher, send } from '@/lib/api';
import { useInstallPrompt, usePushDevice } from './PwaSetup';
import { toast, toastError } from './Toast';

const MEALS: { key: 'breakfast' | 'lunch' | 'dinner'; label: string; fallback: string }[] = [
  { key: 'breakfast', label: 'Desayuno sin apuntar', fallback: '12:00' },
  { key: 'lunch', label: 'Comida sin apuntar', fallback: '17:00' },
  { key: 'dinner', label: 'Cena sin apuntar', fallback: '23:00' },
];

function Switch({ checked, onChange, label }: { checked: boolean; onChange: (v: boolean) => void; label: string }) {
  return (
    <button type="button" role="switch" aria-checked={checked} aria-label={label} onClick={() => onChange(!checked)}
      className={`relative h-7 w-12 flex-none rounded-full transition-colors ${checked ? 'bg-accent' : 'bg-grid'}`}>
      <span className={`absolute top-0.5 h-6 w-6 rounded-full bg-surface shadow transition-[left] ${checked ? 'left-[22px]' : 'left-0.5'}`} />
    </button>
  );
}

export function RemindersCard() {
  const { data, mutate } = useSWR<PushStateDTO>('/api/push', fetcher);
  const device = usePushDevice();
  const { canInstall, installed, install } = useInstallPrompt();
  const [busy, setBusy] = useState(false);

  if (!data) return <div className="card text-muted">Cargando…</div>;
  const r = data.reminders;

  const run = async (work: () => Promise<unknown>, fallback: string) => {
    if (busy) return;
    setBusy(true);
    try {
      await work();
      await mutate();
    } catch (e) {
      toastError(e, fallback);
    } finally {
      setBusy(false);
    }
  };
  const turnOn = () => run(async () => {
    const subscription = await device.enable(data.publicKey!);
    if (!subscription) return;
    await send('POST', '/api/push/subscribe', { endpoint: subscription.endpoint, keys: subscription.keys });
    toast('Avisos activados en este dispositivo.');
  }, 'No se pudieron activar los avisos');
  const turnOff = () => run(async () => {
    const endpoint = await device.disable();
    if (endpoint) await send('POST', '/api/push/unsubscribe', { endpoint });
  }, 'No se pudieron apagar los avisos');
  const save = (next: ReminderSettings) => run(() => send('PUT', '/api/push/reminders', next), 'No se pudo guardar');
  const test = () => run(async () => {
    await send('POST', '/api/push/test');
    toast('Aviso de prueba enviado. Debería llegar en unos segundos.');
  }, 'No se pudo enviar el aviso de prueba');

  const deviceText: Record<typeof device.state, string> = {
    loading: 'Comprobando este dispositivo…',
    unsupported: 'Este navegador no admite avisos. En el móvil, abre la app con Chrome (Android) o instálala en la pantalla de inicio (iPhone).',
    'needs-install': 'En iPhone los avisos solo funcionan con la app instalada: en Safari, toca Compartir → «Añadir a pantalla de inicio», ábrela desde su icono y vuelve aquí.',
    denied: 'Los avisos están bloqueados para esta web en este dispositivo. Actívalos en los ajustes del navegador (permisos del sitio) y vuelve.',
    off: 'Los avisos están apagados en este dispositivo.',
    on: 'Los avisos están activados en este dispositivo.',
  };

  return (
    <>
      <div className="card flex flex-col gap-2.5">
        <div>
          <div className="card-title">Avisos en este dispositivo</div>
          <div className="text-[12.5px] text-muted">Cada móvil u ordenador se activa por separado. {data.devices > 0 && `Tienes ${data.devices} ${data.devices === 1 ? 'dispositivo activado' : 'dispositivos activados'}.`}</div>
        </div>
        {!data.enabled ? (
          <p className="text-[13.5px] text-ink2">El servidor todavía no tiene configurados los avisos (faltan sus claves). Cuando estén, aquí aparecerá el botón para activarlos.</p>
        ) : (
          <>
            <p className="text-[13.5px] text-ink2" aria-live="polite">{deviceText[device.state]}</p>
            <div className="flex flex-wrap gap-2">
              {device.state === 'off' && <button type="button" className="btn-lg btn-primary" disabled={busy} onClick={() => void turnOn()}>Activar avisos</button>}
              {device.state === 'on' && (
                <>
                  <button type="button" className="btn-lg" disabled={busy} onClick={() => void test()}>Enviar aviso de prueba</button>
                  <button type="button" className="btn-lg" disabled={busy} onClick={() => void turnOff()}>Apagar en este dispositivo</button>
                </>
              )}
            </div>
          </>
        )}
      </div>

      <div className="card flex flex-col">
        <div className="card-title">Qué avisos quieres</div>
        <div className="mb-1 text-[12.5px] text-muted">Como mucho uno de cada tipo al día. Si ya has apuntado esa comida, no se envía.</div>
        <div className="flex min-h-[52px] items-center gap-3 border-t border-grid py-2 text-[13.5px]">
          <span className="min-w-0 flex-1"><b>Objetivo de calorías superado</b><span className="block text-[12.5px] text-ink2">Al pasar tu objetivo del día (con el ejercicio ya sumado).</span></span>
          <Switch checked={r.overGoal} label="Avisar al superar el objetivo de calorías" onChange={(v) => void save({ ...r, overGoal: v })} />
        </div>
        {MEALS.map((m) => (
          <div key={m.key} className="flex min-h-[52px] items-center gap-3 border-t border-grid py-2 text-[13.5px]">
            <span className="min-w-0 flex-1"><b>{m.label}</b><span className="block text-[12.5px] text-ink2">Si a esta hora no hay nada apuntado:</span></span>
            <input type="time" className="field h-11 w-[104px] text-[16px] tabular-nums disabled:opacity-40" aria-label={`Hora del aviso: ${m.label.toLowerCase()}`}
              disabled={r[m.key] === null} value={r[m.key] ?? m.fallback} onChange={(e) => e.target.value && void save({ ...r, [m.key]: e.target.value })} />
            <Switch checked={r[m.key] !== null} label={`Avisar: ${m.label.toLowerCase()}`} onChange={(v) => void save({ ...r, [m.key]: v ? m.fallback : null })} />
          </div>
        ))}
      </div>

      <div className="card flex flex-col gap-2 text-[13.5px] text-ink2">
        <div className="card-title text-ink">La app en tu móvil</div>
        {installed ? <p>✓ La estás usando instalada.</p> : canInstall ? (
          <div className="flex items-center gap-3">
            <p className="min-w-0 flex-1">Instálala para abrirla desde su icono, a pantalla completa.</p>
            <button type="button" className="btn-lg btn-primary flex-none" onClick={() => void install()}>Instalar app</button>
          </div>
        ) : <p>Para instalarla: en Android, menú del navegador → «Instalar app» (o «Añadir a pantalla de inicio»); en iPhone, Compartir → «Añadir a pantalla de inicio».</p>}
        <p><b className="text-ink">Sin conexión</b> puedes ver lo último que cargaste: tu día, las gráficas, el ejercicio, el peso y el chat. Registrar comida o ejercicio nuevo necesita conexión.</p>
      </div>
    </>
  );
}
