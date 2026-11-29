'use client';
// El movimiento de un ejercicio en 3D, para girarlo con el dedo: la misma figura y las mismas posturas que el dibujo
// plano (`MoveAnimation`), con volumen (lib/move3d). three.js se carga en diferido, como en el cuerpo 3D. Va dentro del
// marco de `MoveAnimation`, que es quien decide si se ve esto o el dibujo plano y quien lleva la pausa.
import { useEffect, useRef, useState } from 'react';
import type { MuscleId } from '@nutrition/shared';
import { clog } from '@/lib/clientLog';
import { moveFor } from '@/lib/moveFrames';
import { viewOf } from '@/lib/move3d/lift';
import type { MovePreset, MoveScene } from '@/lib/move3d/scene';

/** Color ya resuelto de un token CSS (three no entiende `var(--m3)`). */
function tokenColor(host: HTMLElement, token: string, fallback: string): string {
  const probe = document.createElement('span');
  probe.style.color = `var(${token})`;
  host.appendChild(probe);
  const color = getComputedStyle(probe).color;
  probe.remove();
  return /^rgba?\(/.test(color) ? color.replace(/^rgba\(([^,]+),([^,]+),([^,]+),[^)]+\)$/, 'rgb($1,$2,$3)') : fallback;
}

const PRESETS: { id: MovePreset; label: string }[] = [{ id: 'side', label: 'Lado' }, { id: 'front', label: 'Frente' }, { id: 'top', label: 'Arriba' }];

export function MoveAnimation3D({ id, primary, secondary, paused, aspect, figure = 'monigote', onUnavailable }: {
  id: string; primary: readonly MuscleId[]; secondary: readonly MuscleId[]; paused: boolean;
  /** Qué figura se mueve: el monigote de cilindros o el maniquí (el cuerpo detallado por piezas; solo de perfil). */
  figure?: 'monigote' | 'maniqui';
  /** Ancho / alto del marco: el mismo que el dibujo plano, para que al cambiar no salte nada. */
  aspect: number;
  /** No hay WebGL o no ha llegado el trozo de three: toca volver al dibujo plano. */
  onUnavailable: () => void;
}) {
  const hostRef = useRef<HTMLDivElement>(null);
  const sceneRef = useRef<MoveScene | null>(null);
  const pausedRef = useRef(paused);
  const failRef = useRef(onUnavailable);
  const [ready, setReady] = useState(false);
  const [hint, setHint] = useState(true);
  const [preset, setPreset] = useState<MovePreset | null>(null);
  const flatDrawing = viewOf(id) !== 'side';
  const muscles = `${primary.join(',')}|${secondary.join(',')}`;

  useEffect(() => { pausedRef.current = paused; sceneRef.current?.setPaused(paused); }, [paused]);
  useEffect(() => { failRef.current = onUnavailable; }, [onUnavailable]);
  // La pista de uso tapa la cabeza de las figuras altas: se retira sola a los pocos segundos (o antes, al girar).
  useEffect(() => {
    if (!ready || !hint) return;
    const t = window.setTimeout(() => setHint(false), 3500);
    return () => window.clearTimeout(t);
  }, [ready, hint]);

  useEffect(() => {
    const host = hostRef.current;
    const move = moveFor(id);
    if (!host || !move) return;
    let cancelled = false;
    let scene: MoveScene | null = null;
    // El lienzo es de un solo uso: al soltar la escena pierde su contexto WebGL, así que se crea y se quita aquí.
    const canvas = document.createElement('canvas');
    canvas.setAttribute('role', 'img');
    canvas.setAttribute('aria-label', `${move.title} en 3D: arrastra para girar`);
    canvas.style.cssText = 'position:absolute;inset:0;width:100%;height:100%;display:block;outline:none;cursor:grab;touch-action:none';
    host.appendChild(canvas);
    const [main, support] = muscles.split('|').map((list) => list.split(','));
    const load: Promise<typeof import('../lib/move3d/scene').createMoveScene> = figure === 'maniqui'
      ? import('../lib/maniqui/scene').then((m) => m.createManiquiScene)
      : import('../lib/move3d/scene').then((m) => m.createMoveScene);
    load
      .then((create) => {
        if (cancelled) return;
        scene = create(canvas, {
          move, view: viewOf(id), paused: pausedRef.current,
          tone: (m) => (main!.includes(m) ? 'primary' : support!.includes(m) ? 'secondary' : null),
          colors: { primary: tokenColor(host, '--m3', '#ff5a3c'), secondary: tokenColor(host, '--m1', '#ffb59e') },
          onInteract: () => setHint(false),
          onDrag: () => setPreset(null),
        });
        sceneRef.current = scene;
        setReady(true);
      })
      .catch((err: unknown) => {
        if (cancelled) return;
        clog('warn', 'movimiento 3D: no se pudo montar', { id, figure, err: err instanceof Error ? err.message : String(err) });
        failRef.current();
      });
    return () => {
      cancelled = true;
      scene?.dispose();
      sceneRef.current = null;
      canvas.remove();
      setReady(false);
      setPreset(null);
    };
  }, [id, muscles, figure]);

  return (
    <>
    <div ref={hostRef} className="relative w-full" style={{ aspectRatio: aspect }}>
      {!ready && <div className="absolute inset-0 grid place-items-center text-[12.5px] text-[#9fc4e6]" role="status">Cargando el 3D…</div>}
      {ready && hint && (
        <div className="pointer-events-none absolute left-1/2 top-[52px] -translate-x-1/2 whitespace-nowrap rounded-full border border-[rgba(130,210,255,0.3)] bg-[rgba(10,22,38,0.62)] px-2.5 py-1 text-[11.5px] font-semibold text-[#d7ecff]">
          ↔ Arrastra para girar · pellizca para acercar
        </div>
      )}
      {ready && (
        <div className="absolute bottom-2 left-1/2 flex -translate-x-1/2 gap-1.5" role="group" aria-label="Vista">
          {PRESETS.map((p) => (
            <button key={p.id} type="button" aria-pressed={preset === p.id}
              className={`press min-h-11 rounded-full border px-3.5 text-[12.5px] font-semibold ${preset === p.id ? 'border-[#62d6ff] bg-[#62d6ff] text-[#05080f]' : 'border-[rgba(130,210,255,0.3)] bg-[rgba(10,22,38,0.62)] text-[#d7ecff]'}`}
              onClick={() => { sceneRef.current?.setPreset(p.id); setPreset(p.id); }}>{p.label}</button>
          ))}
        </div>
      )}
    </div>
    {/* Lo dibujado de frente no trae fondo: girado de lado queda como una lámina, y es mejor decirlo que parecer un fallo. */}
    {flatDrawing && <p className="m-0 px-3 pb-2 pt-1 text-center text-[11.5px] text-[#9fc4e6]">Este movimiento está dibujado de frente: al girarlo de lado se ve plano.</p>}
    </>
  );
}
