'use client';
// Cuerpo humano 3D interactivo de la pestaña Ejercicio: envoltorio React fino sobre `lib/body3d/scene.ts`.
// three.js y el modelo se cargan en diferido (import dinámico dentro del efecto), así no pesan en la carga inicial.
// Solo pinta: los niveles (0-3) los calcula el backend. Los colores de los niveles salen de los tokens `--m1`…`--m3`.
// Mientras llega three.js enseña `placeholder` (o `fallback`: la figura plana) y funde al 3D cuando está listo; si no
// hay WebGL, se queda con `fallback` y avisa con `onUnavailable`.
// El visor es siempre una «ventana» oscura (estilos propios en línea), también con la app en tema claro.
import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import { runTrail } from '@/lib/body3d/trail';
import type { MuscleId, MusclePartId } from '@nutrition/shared';
import {
  ariaSummary, fullLevels, labelText, LEVEL_RAMP, LEVEL_WORD, PART_BANDS, bandParts, parseCssColor, rampFromTokens, rgbCss, VIEWER_INSETS,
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
  /**
   * Partes del músculo seleccionado (nivel 0-3 y series de cada una): se pintan sobre el propio modelo, cada una con
   * su etiqueta flotante. Si son de otro músculo (aún no han llegado las del nuevo), se ignoran.
   */
  parts?: Body3DPart[] | null;
  /** Parte elegida. */
  part?: MusclePartId | null;
  /** Se ha tocado una parte (en el modelo o en su etiqueta); la ya elegida devuelve `null`. */
  onPart?: (part: MusclePartId | null) => void;
}

export interface Body3DPart { part: MusclePartId; label: string; level: number; sets: number }

const FADE_MS = 450;
const INSETS = VIEWER_INSETS;

/** La tarjeta de ejercicios del músculo elegido, que `ExerciseView` pinta debajo del visor (`MuscleFocusCard`). */
const BELOW_ID = 'muscle-focus';
/** Del borde inferior del visor al centro de la pastilla (su `bottom` más media altura): ahí aterriza la estela. */
const BELOW_OFFSET = 58 + 19;
/** Animaciones de la pastilla «ejercicios abajo»: entra subiendo, tres puntos mientras carga y una flecha que bota. */
const BELOW_CSS = `
.b3d-below{font-size:12.5px;font-weight:700;animation:b3d-rise .28s ease-out both}
.b3d-arrow{display:inline-block;font-size:14px;animation:b3d-bounce .9s ease-in-out 5}
.b3d-dots{display:inline-flex;gap:3px}
.b3d-dots i{width:5px;height:5px;border-radius:5px;background:#05080f;animation:b3d-dot .9s ease-in-out infinite}
.b3d-dots i:nth-child(2){animation-delay:.15s}.b3d-dots i:nth-child(3){animation-delay:.3s}
@keyframes b3d-rise{from{opacity:0;margin-bottom:-8px}to{opacity:1;margin-bottom:0}}
@keyframes b3d-bounce{0%,100%{transform:translateY(0)}50%{transform:translateY(5px)}}
@keyframes b3d-dot{0%,100%{opacity:.25;transform:scale(.8)}50%{opacity:1;transform:scale(1.15)}}
@media (prefers-reduced-motion: reduce){.b3d-below,.b3d-arrow,.b3d-dots i{animation:none}}
`;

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
  below: {
    position: 'absolute', left: '50%', bottom: 58, transform: 'translateX(-50%)', display: 'inline-flex', alignItems: 'center', gap: 7,
    minHeight: 38, padding: '0 16px', borderRadius: 999, border: '1px solid #62d6ff', whiteSpace: 'nowrap',
    background: '#62d6ff', color: '#05080f', fontFamily: 'inherit', cursor: 'pointer',
    boxShadow: '0 8px 20px rgba(0, 0, 0, 0.45)',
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
  // Etiqueta de una parte: una pastilla «levantada» sobre el modelo, unida a su franja por una línea.
  partLabel: {
    position: 'absolute', top: 0, left: 0, opacity: 0, visibility: 'hidden', willChange: 'transform', minHeight: 40, padding: '5px 11px 6px 9px',
    display: 'flex', alignItems: 'center', gap: 7, borderRadius: 12, textAlign: 'left', whiteSpace: 'nowrap', cursor: 'pointer',
    touchAction: 'manipulation', color: '#f2f9ff', fontFamily: 'inherit',
    background: 'linear-gradient(180deg, rgba(28, 52, 82, 0.94), rgba(8, 18, 32, 0.94))',
    backdropFilter: 'blur(8px)', WebkitBackdropFilter: 'blur(8px)',
    transition: 'box-shadow 220ms ease, border-color 220ms ease, background 220ms ease',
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

/** Marca de «ya se recargó una vez porque no llegaba el modelo» (por pestaña): evita recargar en bucle. */
const RELOAD_KEY = 'ejercicio.3d.recarga';

export function Body3D({
  levels, selected, onSelect, height = 440, className, fallback = null, placeholder, compact = false, onUnavailable, onReady,
  parts = null, part = null, onPart,
}: Body3DProps) {
  const partLabels = useRef<(HTMLButtonElement | null)[]>([]);
  const partLines = useRef<(SVGLineElement | null)[]>([]);
  const partDots = useRef<(SVGCircleElement | null)[]>([]);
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
  const latest = useRef({ levels, selected, onSelect, onUnavailable, onReady, compact, parts, part, onPart });
  latest.current = { levels, selected, onSelect, onUnavailable, onReady, compact, parts, part, onPart };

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
          parts: { labels: partLabels.current, lines: partLines.current, dots: partDots.current },
          onPart: (p) => latest.current.onPart?.(latest.current.part === p ? null : p),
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
        try { window.sessionStorage.removeItem(RELOAD_KEY); } catch { /* da igual */ }
        latest.current.onReady?.(scene);
      })
      .catch((err: unknown) => {
        // Sin WebGL, o el trozo de three no ha llegado. Si lo que falla es la descarga (la app se actualizó con la
        // página abierta y ese fichero ya no existe), se recarga la página una vez: la nueva trae el fichero bueno.
        const chunk = !(err instanceof Error) || err.name === 'ChunkLoadError' || /chunk|dynamically imported|module script|importing/i.test(err.message);
        try {
          if (chunk && navigator.onLine && !window.sessionStorage.getItem(RELOAD_KEY)) {
            window.sessionStorage.setItem(RELOAD_KEY, '1');
            window.location.reload();
            return;
          }
        } catch { /* sin almacenamiento: se queda con la figura plana */ }
        unavailable();
      });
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

  // Partes del músculo seleccionado: solo si son suyas (al cambiar de músculo, las del anterior no valen).
  const bands = current ? PART_BANDS[current] : undefined;
  const own = bands && parts?.some((p) => bandParts(bands).includes(p.part)) ? parts : null;
  const partsKey = own ? own.map((p) => `${p.part}:${p.level}`).join('|') : '';
  useEffect(() => {
    const now = latest.current;
    const b = current ? PART_BANDS[current] : undefined;
    const mine = b && now.parts?.some((p) => bandParts(b).includes(p.part)) ? now.parts : null;
    sceneRef.current?.setParts(mine ? { levels: Object.fromEntries(mine.map((p) => [p.part, p.level])), selected: now.part && bandParts(b!).includes(now.part) ? now.part : null } : null);
  }, [partsKey, part, current, state]);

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

  // Al elegir un músculo, sus ejercicios aparecen DEBAJO del visor, a menudo fuera de pantalla: una pastilla lo anuncia
  // (primero «cargando», luego una flecha que bota) y, al tocarla, baja hasta la tarjeta. Antes, una flecha de luz con
  // estela de partículas baja del músculo hasta donde va a salir la pastilla (`lib/body3d/trail.ts`).
  const [below, setBelow] = useState<'loading' | 'ready' | null>(null);
  const fxRef = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    setBelow(null);
    if (compact || !current || state !== 'ready') return;
    let timer = 0;
    const land = () => {
      setBelow('loading');
      timer = window.setTimeout(() => setBelow(document.getElementById(BELOW_ID) ? 'ready' : null), 650);
    };
    const canvas = fxRef.current;
    const frame = frameRef.current;
    const body = sceneRef.current;
    let cancel = () => {};
    if (canvas && frame && body && !window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) {
      const origin = () => {
        const p = body.screenPointOf(current);
        const box = frame.getBoundingClientRect();
        return p ? { x: p.x - box.left, y: p.y - box.top } : null;
      };
      cancel = runTrail(canvas, origin, { x: frame.clientWidth / 2, y: frame.clientHeight - BELOW_OFFSET }, land);
    } else land();
    return () => { cancel(); window.clearTimeout(timer); };
  }, [current, compact, state]);
  // Con una parte elegida la tarjeta de abajo ya filtra por ella: la pastilla lo dice.
  const partName = part && own?.find((p) => p.part === part)?.label.toLowerCase();
  const goBelow = () => document.getElementById(BELOW_ID)?.scrollIntoView({ behavior: window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth', block: 'start' });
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
        {!compact && <canvas ref={fxRef} aria-hidden="true" style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', pointerEvents: 'none' }} />}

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

        {/* Partes del músculo ampliado: línea y punto sobre su franja, y etiqueta tocable. La escena las coloca. */}
        {!compact && (
          <>
            <svg aria-hidden="true" style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', pointerEvents: 'none', overflow: 'visible' }}>
              {[0, 1, 2, 3].map((i) => (
                <g key={i}>
                  <line ref={(el) => { partLines.current[i] = el; }} stroke="rgba(190, 232, 255, 0.85)" strokeWidth="1.2" strokeDasharray="3 3" style={{ visibility: 'hidden' }} />
                  <circle ref={(el) => { partDots.current[i] = el; }} r="3.6" fill="#f2f9ff" stroke="rgba(8, 18, 32, 0.9)" strokeWidth="1.4" style={{ visibility: 'hidden' }} />
                </g>
              ))}
            </svg>
            {[0, 1, 2, 3].map((i) => {
              const id = bands ? bandParts(bands)[i] : undefined;
              const data = id ? own?.find((p) => p.part === id) : undefined;
              const on = !!id && part === id;
              const tone = data && data.level > 0 ? rgbCss(ramp[Math.min(3, data.level)]!) : 'rgba(205, 230, 255, 0.55)';
              return (
                <button key={i} type="button" ref={(el) => { partLabels.current[i] = el; }} onPointerDown={stop}
                  onClick={() => { if (id) onPart?.(on ? null : id); }} tabIndex={data ? 0 : -1} aria-pressed={on}
                  aria-label={data ? `${data.label}: ${data.sets} series en 7 días, ${LEVEL_WORD[Math.min(3, data.level) as MuscleLevel].toLowerCase()}` : undefined}
                  style={{
                    ...S.partLabel,
                    border: `1.5px solid ${on ? '#f2f9ff' : 'rgba(130, 210, 255, 0.4)'}`,
                    boxShadow: on
                      ? `0 10px 26px rgba(0, 0, 0, 0.55), 0 0 0 3px rgba(242, 249, 255, 0.16), 0 0 22px ${tone}`
                      : '0 8px 20px rgba(0, 0, 0, 0.5), inset 0 1px 0 rgba(255, 255, 255, 0.14)',
                    background: on ? 'linear-gradient(180deg, rgba(52, 86, 128, 0.97), rgba(16, 32, 54, 0.97))' : S.partLabel!.background,
                  }}>
                  <span aria-hidden="true" style={{ width: 10, height: 10, borderRadius: 10, flex: 'none', boxSizing: 'border-box', background: data && data.level > 0 ? tone : 'transparent', border: data && data.level > 0 ? undefined : '1.5px solid rgba(205, 230, 255, 0.6)', boxShadow: data && data.level > 0 ? `0 0 8px ${tone}` : undefined }} />
                  <span>
                    <span style={{ display: 'block', fontSize: 13, fontWeight: 700, lineHeight: 1.15 }}>{data?.label ?? ''}</span>
                    <span style={{ display: 'block', fontSize: 11, lineHeight: 1.2, color: 'rgba(205, 230, 255, 0.82)' }}>{data ? `${String(data.sets).replace('.', ',')} ${data.sets === 1 ? 'serie' : 'series'} · 7 días` : ''}</span>
                  </span>
                </button>
              );
            })}
          </>
        )}

        {ready && !compact && below && text && (
          <button key={current} type="button" className="b3d-below" style={S.below} onPointerDown={stop} onClick={goBelow}
            aria-label={`Ver abajo los ejercicios de ${text.name.toLowerCase()}`}>
            <style>{BELOW_CSS}</style>
            {below === 'loading'
              ? <><span className="b3d-dots" aria-hidden="true"><i /><i /><i /></span>Cargando ejercicios…</>
              : <>Ejercicios de {text.name.toLowerCase()}{partName ? ` · ${partName}` : ''}<span className="b3d-arrow" aria-hidden="true">↓</span></>}
          </button>
        )}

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
                  onPart?.(null);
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
