'use client';
// Cuerpo humano 3D interactivo de la pestaña Ejercicio: envoltorio React fino sobre `lib/body3d/scene.ts`.
// three.js y el modelo se cargan en diferido (import dinámico dentro del efecto), así no pesan en la carga inicial.
// Solo pinta: los niveles (0-3) los calcula el backend. Los colores de los niveles salen de los tokens `--m1`…`--m3`.
// Mientras llega three.js enseña `placeholder` (o `fallback`: la figura plana) y funde al 3D cuando está listo; si no
// hay WebGL, se queda con `fallback` y avisa con `onUnavailable`.
// El visor es siempre una «ventana» oscura (estilos propios en línea), también con la app en tema claro.
import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import type { MuscleId } from '@nutrition/shared';
import {
  ariaSummary, fullLevels, labelText, LEVEL_RAMP, LEVEL_WORD, parseCssColor, rampFromTokens, rgbCss,
  type MuscleLevel, type MuscleLevels, type RGB,
} from '../lib/body3d/logic';
import type { BodyScene } from '../lib/body3d/scene';

export interface Body3DProps {
  /** Nivel por músculo: 0 sin trabajar, 1 ligero, 2 medio, 3 intenso. Los que falten cuentan como 0. */
  levels: MuscleLevels;
  selected: MuscleId | null;
  onSelect: (muscle: MuscleId | null) => void;
  /** Alto del visor en píxeles (por defecto 440). */
  height?: number;
  className?: string;
  /** Qué pintar si no hay WebGL (p. ej. la figura 2D). También hace de `placeholder` si no se pasa uno. */
  fallback?: ReactNode;
  /**
   * Qué enseñar mientras se descarga el 3D (centrado en el hueco del visor, recortado a su alto); al estar listo se
   * funde con el modelo. Por defecto, `fallback`. Sin ninguno de los dos, el visor oscuro vacío.
   */
  placeholder?: ReactNode;
  /** Visor pequeño (≈ 240 px, p. ej. en el panel de añadir): sin leyenda ni pista y con un solo botón (dar la vuelta). */
  compact?: boolean;
  /** Aviso de que no hay WebGL o se perdió el contexto sin recuperarse. */
  onUnavailable?: () => void;
  /** La escena ya está lista (para pruebas o para mandarle vistas desde fuera). */
  onReady?: (scene: BodyScene) => void;
}

const FADE_MS = 450;
/** Franjas del visor que ocupa el cromo, en px: el encuadre del cuerpo las deja libres. */
const INSETS = { full: { top: 34, bottom: 66 }, compact: { top: 4, bottom: 6 } };

const S: Record<string, CSSProperties> = {
  frame: {
    position: 'absolute', inset: 0, overflow: 'hidden', borderRadius: 20, isolation: 'isolate', userSelect: 'none', WebkitUserSelect: 'none',
    background: 'radial-gradient(120% 70% at 50% 18%, #17304c 0%, #0b1626 46%, #05080f 100%)',
    boxShadow: 'inset 0 0 0 1px rgba(120, 205, 255, 0.16), inset 0 0 60px rgba(40, 120, 200, 0.12)',
    color: '#d7ecff', fontFamily: 'system-ui, -apple-system, "Segoe UI", sans-serif', transition: `opacity ${FADE_MS}ms ease`,
  },
  host: { position: 'absolute', inset: 0 },
  placeholder: {
    position: 'absolute', inset: 0, display: 'grid', placeItems: 'center', overflow: 'hidden', transition: `opacity ${FADE_MS}ms ease`,
  },
  bar: { position: 'absolute', left: 8, right: 8, bottom: 8, display: 'flex', justifyContent: 'space-between', gap: 8, pointerEvents: 'none' },
  group: { display: 'flex', gap: 6, pointerEvents: 'auto' },
  button: {
    minWidth: 44, height: 44, padding: '0 12px', borderRadius: 12, border: '1px solid rgba(130, 210, 255, 0.22)',
    background: 'rgba(10, 22, 38, 0.62)', color: '#d7ecff', fontSize: 13, fontWeight: 600, letterSpacing: 0.2,
    backdropFilter: 'blur(6px)', WebkitBackdropFilter: 'blur(6px)', cursor: 'pointer', touchAction: 'manipulation',
  },
  icon: { width: 44, fontSize: 20, lineHeight: 1, padding: 0 },
  legend: {
    position: 'absolute', top: 12, left: 14, display: 'flex', alignItems: 'center', gap: 10, fontSize: 11, color: 'rgba(200, 228, 255, 0.72)',
    letterSpacing: 0.3, pointerEvents: 'none',
  },
  hint: {
    position: 'absolute', left: '50%', bottom: 58, transform: 'translateX(-50%)', padding: '6px 12px', borderRadius: 999,
    fontSize: 11.5, whiteSpace: 'nowrap', color: 'rgba(215, 236, 255, 0.86)', background: 'rgba(8, 18, 32, 0.72)',
    border: '1px solid rgba(130, 210, 255, 0.2)', pointerEvents: 'none', transition: 'opacity 400ms',
  },
  label: {
    position: 'absolute', top: 0, left: 0, opacity: 0, pointerEvents: 'none', transition: 'opacity 180ms', willChange: 'transform',
    padding: '7px 11px 8px', borderRadius: 10, background: 'rgba(8, 18, 32, 0.86)', border: '1px solid rgba(110, 215, 255, 0.5)',
    boxShadow: '0 6px 24px rgba(0, 0, 0, 0.45), 0 0 18px rgba(90, 200, 255, 0.18)', whiteSpace: 'nowrap',
  },
};

/** Color de un token CSS ya resuelto (también si es `color-mix()` o apunta a otra variable). Null si no existe. */
function readToken(host: HTMLElement, name: string): RGB | null {
  try {
    const raw = getComputedStyle(host).getPropertyValue(name).trim();
    if (!raw) return null;
    const direct = parseCssColor(raw);
    if (direct) return direct;
    const probe = document.createElement('span');
    probe.style.display = 'none';
    probe.style.color = `var(${name})`;
    host.appendChild(probe);
    const computed = getComputedStyle(probe).color;
    probe.remove();
    return parseCssColor(computed);
  } catch {
    return null;
  }
}

export function Body3D({
  levels, selected, onSelect, height = 440, className, fallback = null, placeholder, compact = false, onUnavailable, onReady,
}: Body3DProps) {
  const frameRef = useRef<HTMLDivElement>(null);
  const hostRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const labelRef = useRef<HTMLDivElement>(null);
  const sceneRef = useRef<BodyScene | null>(null);
  const [state, setState] = useState<'loading' | 'ready' | 'unavailable'>('loading');
  const [faded, setFaded] = useState(false);
  const [current, setCurrent] = useState<MuscleId | null>(selected);
  const [hint, setHint] = useState(true);
  const [back, setBack] = useState(false);
  const [ramp, setRamp] = useState<readonly RGB[]>(LEVEL_RAMP);
  // Lo último recibido, para que el efecto de montaje (asíncrono) no trabaje con valores viejos.
  const latest = useRef({ levels, selected, onSelect, onUnavailable, onReady, compact });
  latest.current = { levels, selected, onSelect, onUnavailable, onReady, compact };

  useEffect(() => {
    let cancelled = false;
    let scene: BodyScene | null = null;
    let canvas: HTMLCanvasElement | null = null;
    const media = window.matchMedia?.('(prefers-reduced-motion: reduce)');
    const onMotion = () => scene?.setReducedMotion(!!media?.matches);
    const drop = () => {
      scene?.dispose();
      scene = null;
      sceneRef.current = null;
      // El lienzo es de un solo uso: al soltar la escena se pierde su contexto WebGL, así que se quita del árbol.
      canvas?.remove();
      canvas = null;
      canvasRef.current = null;
    };
    const unavailable = () => {
      if (cancelled) return;
      drop();
      setState('unavailable');
      latest.current.onUnavailable?.();
    };
    import('../lib/body3d/scene')
      .then(({ createBodyScene }) => {
        const host = hostRef.current;
        const frame = frameRef.current;
        if (cancelled || !host || !frame) return;
        canvas = document.createElement('canvas');
        canvas.setAttribute('role', 'img');
        canvas.setAttribute('aria-label', ariaSummary(latest.current.levels));
        canvas.style.cssText = 'position:absolute;inset:0;width:100%;height:100%;display:block;outline:none;cursor:grab';
        host.appendChild(canvas);
        canvasRef.current = canvas;
        // Una sola rampa para toda la app: los tokens de la figura plana (`--m3` cae en `--move` si no existe).
        const colors = rampFromTokens({ m1: readToken(frame, '--m1'), m2: readToken(frame, '--m2'), m3: readToken(frame, '--m3') ?? readToken(frame, '--move') });
        setRamp(colors);
        scene = createBodyScene(canvas, {
          levels: latest.current.levels,
          selected: latest.current.selected,
          label: labelRef.current,
          reducedMotion: !!media?.matches,
          colors: { ramp: colors },
          insets: latest.current.compact ? INSETS.compact : INSETS.full,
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
      drop();
    };
  }, []);

  const levelsKey = JSON.stringify(fullLevels(levels));
  useEffect(() => {
    sceneRef.current?.setLevels(latest.current.levels);
    canvasRef.current?.setAttribute('aria-label', ariaSummary(latest.current.levels));
  }, [levelsKey, state]);

  useEffect(() => {
    setCurrent(selected);
    sceneRef.current?.setSelected(selected);
  }, [selected, state]);

  // Fundido: el marcador de carga se retira del árbol cuando ya no se ve; la pista se va sola a los pocos segundos.
  useEffect(() => {
    if (state !== 'ready') return;
    const fade = setTimeout(() => setFaded(true), FADE_MS + 50);
    const tip = setTimeout(() => setHint(false), 7000);
    return () => {
      clearTimeout(fade);
      clearTimeout(tip);
    };
  }, [state]);

  if (state === 'unavailable') return <>{fallback}</>;

  const ready = state === 'ready';
  const waiting = placeholder ?? fallback;
  const hasWaiting = waiting !== null && waiting !== undefined && waiting !== false;
  const full = fullLevels(levels);
  const text = current ? labelText(current, full[current]) : null;
  const scene = () => sceneRef.current;
  const stop = (e: { stopPropagation(): void }) => e.stopPropagation();
  const turn = (toBack: boolean) => {
    setBack(toBack);
    scene()?.setView(toBack ? 'back' : 'front');
  };

  return (
    <div className={className} style={{ position: 'relative', height }}>
      {hasWaiting && !faded && (
        <div style={{ ...S.placeholder, opacity: ready ? 0 : 1, pointerEvents: ready ? 'none' : 'auto' }} aria-hidden={ready || undefined}>
          {waiting}
        </div>
      )}

      <div ref={frameRef} style={{ ...S.frame, opacity: ready || !hasWaiting ? 1 : 0, pointerEvents: ready ? 'auto' : 'none' }}>
        <div ref={hostRef} style={S.host} />

        {!compact && (
          <div style={S.legend} aria-hidden="true">
            {([1, 2, 3] as MuscleLevel[]).map((l) => (
              <span key={l} style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}>
                <span style={{ width: 9, height: 9, borderRadius: 9, background: rgbCss(ramp[l]!), boxShadow: l === 3 ? `0 0 8px ${rgbCss(ramp[l]!)}` : undefined }} />
                {LEVEL_WORD[l]}
              </span>
            ))}
          </div>
        )}
        {!compact && (
          <div style={{ ...S.hint, opacity: hint && ready ? 1 : 0 }} aria-hidden="true">
            Arrastra para girar · pellizca para ampliar
          </div>
        )}

        <div ref={labelRef} style={S.label} aria-live="polite">
          {text && (
            <>
              <div style={{ fontSize: 14, fontWeight: 700, color: '#f2f9ff', lineHeight: 1.2 }}>{text.name}</div>
              <div style={{ display: 'flex', alignItems: 'center', gap: 6, marginTop: 3, fontSize: 12, color: 'rgba(205, 230, 255, 0.82)' }}>
                <span
                  style={{
                    width: 8, height: 8, borderRadius: 8, boxSizing: 'border-box',
                    background: full[current!] ? rgbCss(ramp[full[current!]]!) : 'transparent',
                    border: full[current!] ? undefined : '1.5px solid rgba(205, 230, 255, 0.6)',
                  }}
                />
                {text.level}
              </div>
            </>
          )}
        </div>

        {ready && compact && (
          <div style={{ ...S.bar, justifyContent: 'flex-end' }} onPointerDown={stop}>
            <div style={S.group}>
              <button type="button" style={{ ...S.button, ...S.icon }} onClick={() => turn(!back)}
                aria-label={back ? 'Ver de frente' : 'Ver de espaldas'} title={back ? 'Ver de frente' : 'Ver de espaldas'}>
                ⇄
              </button>
            </div>
          </div>
        )}
        {ready && !compact && (
          <div style={S.bar} onPointerDown={stop}>
            <div style={S.group}>
              <button type="button" style={S.button} onClick={() => turn(false)} aria-label="Ver de frente">Frente</button>
              <button type="button" style={S.button} onClick={() => turn(true)} aria-label="Ver de espaldas">Espalda</button>
              <button
                type="button"
                style={{ ...S.button, ...S.icon }}
                onClick={() => {
                  setCurrent(null);
                  setBack(false);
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
    </div>
  );
}

export default Body3D;
