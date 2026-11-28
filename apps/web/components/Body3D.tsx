'use client';
// Cuerpo humano 3D interactivo de la pestaña Ejercicio: envoltorio React fino sobre `lib/body3d/scene.ts`.
// three.js y el modelo se cargan en diferido (import dinámico dentro del efecto), así no pesan en la carga inicial.
// Solo pinta: los niveles (0-3) los calcula el backend. Si no hay WebGL, enseña `fallback` y avisa con `onUnavailable`.
// El visor es siempre una «ventana» oscura (estilos propios en línea), también con la app en tema claro.
import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import type { MuscleId } from '@nutrition/shared';
import { ariaSummary, fullLevels, labelText, LEVEL_RAMP, LEVEL_WORD, type MuscleLevel, type MuscleLevels } from '../lib/body3d/logic';
import type { BodyScene } from '../lib/body3d/scene';

export interface Body3DProps {
  /** Nivel por músculo: 0 sin trabajar, 1 ligero, 2 medio, 3 intenso. Los que falten cuentan como 0. */
  levels: MuscleLevels;
  selected: MuscleId | null;
  onSelect: (muscle: MuscleId | null) => void;
  /** Alto del visor en píxeles (por defecto 440). */
  height?: number;
  className?: string;
  /** Qué pintar si no hay WebGL (p. ej. la figura 2D). */
  fallback?: ReactNode;
  /** Aviso de que no hay WebGL o se perdió el contexto sin recuperarse. */
  onUnavailable?: () => void;
  /** La escena ya está lista (para pruebas o para mandarle vistas desde fuera). */
  onReady?: (scene: BodyScene) => void;
}

const css = (value: RGBTuple) => `rgb(${value.map((c) => Math.round(c * 255)).join(' ')})`;
type RGBTuple = readonly [number, number, number];

const S: Record<string, CSSProperties> = {
  frame: {
    position: 'relative', overflow: 'hidden', borderRadius: 20, isolation: 'isolate', userSelect: 'none', WebkitUserSelect: 'none',
    background: 'radial-gradient(120% 70% at 50% 18%, #17304c 0%, #0b1626 46%, #05080f 100%)',
    boxShadow: 'inset 0 0 0 1px rgba(120, 205, 255, 0.16), inset 0 0 60px rgba(40, 120, 200, 0.12)',
    color: '#d7ecff', fontFamily: 'system-ui, -apple-system, "Segoe UI", sans-serif',
  },
  canvas: { position: 'absolute', inset: 0, width: '100%', height: '100%', display: 'block', outline: 'none', cursor: 'grab' },
  bar: { position: 'absolute', left: 10, right: 10, bottom: 10, display: 'flex', justifyContent: 'space-between', gap: 8, pointerEvents: 'none' },
  group: { display: 'flex', gap: 6, pointerEvents: 'auto' },
  button: {
    minWidth: 42, height: 42, padding: '0 12px', borderRadius: 12, border: '1px solid rgba(130, 210, 255, 0.22)',
    background: 'rgba(10, 22, 38, 0.62)', color: '#d7ecff', fontSize: 13, fontWeight: 600, letterSpacing: 0.2,
    backdropFilter: 'blur(6px)', WebkitBackdropFilter: 'blur(6px)', cursor: 'pointer', touchAction: 'manipulation',
  },
  icon: { fontSize: 20, lineHeight: 1, padding: 0 },
  legend: {
    position: 'absolute', top: 12, left: 14, display: 'flex', alignItems: 'center', gap: 10, fontSize: 11, color: 'rgba(200, 228, 255, 0.72)',
    letterSpacing: 0.3, pointerEvents: 'none',
  },
  hint: {
    position: 'absolute', left: 14, top: 32, fontSize: 11, color: 'rgba(200, 228, 255, 0.5)', pointerEvents: 'none',
    transition: 'opacity 400ms',
  },
  label: {
    position: 'absolute', top: 0, left: 0, opacity: 0, pointerEvents: 'none', transition: 'opacity 180ms', willChange: 'transform',
    padding: '7px 11px 8px', borderRadius: 10, background: 'rgba(8, 18, 32, 0.86)', border: '1px solid rgba(150, 220, 255, 0.45)',
    boxShadow: '0 6px 24px rgba(0, 0, 0, 0.45), 0 0 18px rgba(90, 200, 255, 0.18)', whiteSpace: 'nowrap',
  },
  status: { position: 'absolute', inset: 0, display: 'grid', placeItems: 'center', fontSize: 13, color: 'rgba(200, 228, 255, 0.6)', pointerEvents: 'none' },
};

export function Body3D({ levels, selected, onSelect, height = 440, className, fallback = null, onUnavailable, onReady }: Body3DProps) {
  const frameRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const labelRef = useRef<HTMLDivElement>(null);
  const sceneRef = useRef<BodyScene | null>(null);
  const [state, setState] = useState<'loading' | 'ready' | 'unavailable'>('loading');
  const [current, setCurrent] = useState<MuscleId | null>(selected);
  const [hint, setHint] = useState(true);
  // Lo último recibido, para que el efecto de montaje (asíncrono) no trabaje con valores viejos.
  const latest = useRef({ levels, selected, onSelect, onUnavailable, onReady });
  latest.current = { levels, selected, onSelect, onUnavailable, onReady };

  useEffect(() => {
    let cancelled = false;
    let scene: BodyScene | null = null;
    const media = window.matchMedia?.('(prefers-reduced-motion: reduce)');
    const onMotion = () => scene?.setReducedMotion(!!media?.matches);
    const unavailable = () => {
      if (cancelled) return;
      scene?.dispose();
      scene = null;
      sceneRef.current = null;
      setState('unavailable');
      latest.current.onUnavailable?.();
    };
    import('../lib/body3d/scene')
      .then(({ createBodyScene }) => {
        const canvas = canvasRef.current;
        if (cancelled || !canvas) return;
        const move = getComputedStyle(frameRef.current ?? canvas).getPropertyValue('--move').trim();
        scene = createBodyScene(canvas, {
          levels: latest.current.levels,
          selected: latest.current.selected,
          label: labelRef.current,
          reducedMotion: !!media?.matches,
          colors: { level3: move || undefined },
          onSelect: (m) => {
            setCurrent(m);
            latest.current.onSelect(m);
          },
          onInteract: () => setHint(false),
          onUnavailable: unavailable,
        });
        sceneRef.current = scene;
        media?.addEventListener?.('change', onMotion);
        setState('ready');
        latest.current.onReady?.(scene);
      })
      .catch(unavailable); // sin WebGL, o el trozo de three no ha llegado (sin red)
    return () => {
      cancelled = true;
      media?.removeEventListener?.('change', onMotion);
      scene?.dispose();
      sceneRef.current = null;
    };
  }, []);

  const levelsKey = JSON.stringify(fullLevels(levels));
  useEffect(() => {
    sceneRef.current?.setLevels(latest.current.levels);
  }, [levelsKey, state]);

  useEffect(() => {
    setCurrent(selected);
    sceneRef.current?.setSelected(selected);
  }, [selected, state]);

  if (state === 'unavailable') return <>{fallback}</>;

  const full = fullLevels(levels);
  const text = current ? labelText(current, full[current]) : null;
  const scene = () => sceneRef.current;
  const stop = (e: { stopPropagation(): void }) => e.stopPropagation();

  return (
    <div ref={frameRef} className={className} style={{ ...S.frame, height }}>
      <canvas ref={canvasRef} role="img" aria-label={ariaSummary(levels)} style={S.canvas} />

      <div style={S.legend} aria-hidden="true">
        {([1, 2, 3] as MuscleLevel[]).map((l) => (
          <span key={l} style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}>
            <span style={{ width: 8, height: 8, borderRadius: 8, background: css(LEVEL_RAMP[l]), boxShadow: `0 0 8px ${css(LEVEL_RAMP[l])}` }} />
            {LEVEL_WORD[l]}
          </span>
        ))}
      </div>
      <div style={{ ...S.hint, opacity: hint && state === 'ready' ? 1 : 0 }} aria-hidden="true">
        Arrastra de lado para girar · toca un músculo
      </div>

      <div ref={labelRef} style={S.label} aria-live="polite">
        {text && (
          <>
            <div style={{ fontSize: 14, fontWeight: 700, color: '#f2f9ff', lineHeight: 1.2 }}>{text.name}</div>
            <div style={{ display: 'flex', alignItems: 'center', gap: 6, marginTop: 3, fontSize: 12, color: 'rgba(205, 230, 255, 0.82)' }}>
              <span style={{ width: 7, height: 7, borderRadius: 7, background: css(LEVEL_RAMP[full[current!]]) }} />
              {text.level}
            </div>
          </>
        )}
      </div>

      {state === 'loading' && <div style={S.status}>Cargando el modelo 3D…</div>}

      {state === 'ready' && (
        <div style={S.bar} onPointerDown={stop}>
          <div style={S.group}>
            <button type="button" style={S.button} onClick={() => scene()?.setView('front')} aria-label="Ver de frente">Frente</button>
            <button type="button" style={S.button} onClick={() => scene()?.setView('back')} aria-label="Ver de espaldas">Espalda</button>
            <button
              type="button"
              style={{ ...S.button, ...S.icon }}
              onClick={() => {
                setCurrent(null);
                scene()?.setSelected(null);
                scene()?.setView('reset');
                if (latest.current.selected) latest.current.onSelect(null);
              }}
              aria-label="Reiniciar la vista"
              title="Reiniciar la vista"
            >
              ⟲
            </button>
          </div>
          <div style={S.group}>
            <button type="button" style={{ ...S.button, ...S.icon }} onClick={() => scene()?.zoomBy(1.3)} aria-label="Alejar">−</button>
            <button type="button" style={{ ...S.button, ...S.icon }} onClick={() => scene()?.zoomBy(0.75)} aria-label="Acercar">+</button>
          </div>
        </div>
      )}
    </div>
  );
}

export default Body3D;
