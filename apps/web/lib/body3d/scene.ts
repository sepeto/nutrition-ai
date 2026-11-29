// Núcleo de la escena del cuerpo 3D, sin React: monta el modelo procedural sobre un <canvas> con three.js, pinta cada
// músculo según su nivel, y lleva la cámara (giro, zoom, desplazamiento, inercia, vuelo al músculo), la selección por
// toque y el ciclo de vida (pausa fuera de pantalla, pérdida de contexto, `dispose`). Lo carga `Body3D.tsx` en diferido.
import {
  AdditiveBlending, Box3, BufferAttribute, BufferGeometry, CircleGeometry, Color, DoubleSide, Mesh, MeshBasicMaterial,
  PerspectiveCamera, Raycaster, Scene, ShaderMaterial, SRGBColorSpace, Vector2, Vector3, Vector4, WebGLRenderer,
} from 'three';
import { MUSCLES, type MuscleId, type MusclePartId } from '@nutrition/shared';
import {
  partIndex, bandParts, clampOrbit as clampOrbitRaw, easeInOut, focusView, PART_BANDS, stackLabels, FOV_DEG, fullLevels, hexToRgb, homeView as homeViewRaw, isTap, lerpOrbit,
  LEVEL_RAMP, levelColor, levelContour, levelGlow, levelSwell, ONE_SIDED, shortestAngle, SKIN_RGB, START_AZIMUTH,
  type MuscleLevel, type MuscleLevels, type OrbitState, type RGB,
} from './logic';
import { buildBase, buildMuscleParts } from './mesh';
import { FLOOR_FRAG, FLOOR_VERT, MUSCLE_FRAG, MUSCLE_VERT, SKIN_FRAG, SKIN_VERT } from './shaders';

export type BodyView = 'front' | 'back' | 'reset';

export interface BodySceneOptions {
  levels?: MuscleLevels;
  selected?: MuscleId | null;
  /** El usuario ha tocado un músculo (o fuera: null). La escena ya lo ha seleccionado y enfocado. */
  onSelect?: (muscle: MuscleId | null) => void;
  /** Elemento HTML que la escena coloca sobre el músculo seleccionado (el contenido lo pone quien lo crea). */
  label?: HTMLElement | null;
  /**
   * Etiquetas de las partes del músculo seleccionado (hasta tres), con su línea y su punto de anclaje: la escena las
   * coloca en columna junto al músculo y las une a su franja. El contenido lo pone quien las crea.
   */
  parts?: { labels: (HTMLElement | null)[]; lines: (SVGLineElement | null)[]; dots: (SVGCircleElement | null)[] };
  /** El usuario ha tocado una parte del músculo seleccionado, sobre el propio modelo. */
  onPart?: (part: MusclePartId) => void;
  /** Sin auto-giro, pulsos ni líneas en movimiento, y render solo cuando algo cambia. */
  reducedMotion?: boolean;
  /**
   * `ramp`: color sRGB (0-1) de los niveles 0-3 (lo normal: `rampFromTokens` con los tokens `--m1`…`--m3` del CSS).
   * `rim` (luz de contorno) y `base` (piel) en hex.
   */
  colors?: { ramp?: readonly RGB[]; rim?: string; base?: string };
  /** Píxeles del visor que ocupa el cromo (leyenda arriba, botones abajo): el encuadre completo los deja libres. */
  insets?: { top?: number; bottom?: number };
  /** Giro inicial en radianes (por defecto, de frente a tres cuartos). */
  startAzimuth?: number;
  /** Vuelta lenta de presentación al arrancar: se para tras una vuelta o al primer gesto. Por defecto, sí. */
  autoSpin?: boolean;
  /** El contexto WebGL se perdió y no ha vuelto: toca pintar la figura 2D. */
  onUnavailable?: () => void;
  /** El usuario ha empezado a interactuar por primera vez (para retirar la pista de uso). */
  onInteract?: () => void;
  maxPixelRatio?: number;
}

export interface BodySceneStats {
  meshes: number;
  muscleMeshes: number;
  triangles: number;
}

export interface BodyScene {
  setLevels(levels: MuscleLevels, immediate?: boolean): void;
  /** Selecciona desde fuera y, salvo `focus: false`, vuela a encuadrarlo. No llama a `onSelect`. */
  setSelected(muscle: MuscleId | null, opts?: { focus?: boolean }): void;
  setView(view: BodyView | Partial<OrbitState>, immediate?: boolean): void;
  /**
   * Pinta las partes del músculo seleccionado sobre el modelo: nivel 0-3 de cada una y cuál está elegida. `null` las
   * quita. Solo tiene efecto en los músculos que se dividen (`PART_BANDS`).
   */
  setParts(state: { levels: Partial<Record<MusclePartId, number>>; selected: MusclePartId | null } | null): void;
  /** Factor < 1 acerca, > 1 aleja. */
  zoomBy(factor: number): void;
  setReducedMotion(reduced: boolean): void;
  /** Músculo bajo un punto de la ventana (con la misma tolerancia que el toque), sin seleccionar. */
  pickAt(clientX: number, clientY: number): MuscleId | null;
  /** Punto de la ventana donde se ve un músculo ahora mismo (el lado más cercano a la cámara). */
  screenPointOf(muscle: MuscleId): { x: number; y: number } | null;
  getOrbit(): OrbitState;
  getStats(): BodySceneStats;
  dispose(): void;
}

/** No hay WebGL (o el navegador lo tiene bloqueado). */
export class Body3DUnavailableError extends Error {
  constructor(cause?: unknown) {
    super('WebGL no disponible');
    this.name = 'Body3DUnavailableError';
    this.cause = cause;
  }
}

// El sondeo crea un contexto WebGL: se hace UNA vez por página (los navegadores cortan a ~16 contextos vivos) y ese
// contexto se suelta en el acto. Solo se recuerda el «sí»: un «no» no ha creado nada y puede ser pasajero.
let webglProbed = false;

export function isWebGLAvailable(): boolean {
  if (webglProbed) return true;
  try {
    const probe = document.createElement('canvas');
    const gl = probe.getContext('webgl2');
    if (!gl) return false;
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    probe.width = probe.height = 0;
    webglProbed = true;
    return true;
  } catch {
    return false;
  }
}

const ROTATE_SPEED = 0.0085; // rad por píxel
const TILT_SPEED = 0.006;
const MAX_SPIN = 3.2; // rad/s de inercia como mucho
const SPIN_SPEED = 0.14; // rad/s de la vuelta de presentación (≈ 45 s la vuelta)
const LEVEL_MS = 400;
const FLY_MS = 750;
const SWEEP_PERIOD_S = 9;

interface Side {
  center: Vector3;
  box: Box3;
}

interface MuscleState {
  material: ShaderMaterial;
  from: number;
  to: number;
  t0: number;
  current: number;
  sel: number;
  dim: number;
  /** 0-1: cuánto se ven sus partes (sube al seleccionarlo con partes que enseñar). */
  part: number;
  sides: { izq: Side; der: Side; both: Side };
}

export function createBodyScene(canvas: HTMLCanvasElement, opts: BodySceneOptions = {}): BodyScene {
  // Se comprueba antes: three escribe errores en consola si intenta crear el contexto y no puede.
  if (!isWebGLAvailable()) throw new Body3DUnavailableError();
  let renderer: WebGLRenderer;
  try {
    renderer = new WebGLRenderer({ canvas, antialias: true, alpha: true, powerPreference: 'high-performance' });
  } catch (err) {
    throw new Body3DUnavailableError(err);
  }
  renderer.setClearColor(0x000000, 0);
  renderer.outputColorSpace = SRGBColorSpace;
  const maxPixelRatio = opts.maxPixelRatio ?? 2;

  const scene = new Scene();
  const camera = new PerspectiveCamera(FOV_DEG, 1, 0.05, 30);
  const disposables: { dispose(): void }[] = [];

  const srgb = (rgb: RGB) => new Color().setRGB(rgb[0], rgb[1], rgb[2], SRGBColorSpace);
  const hex = (value: string | undefined, fallback: string) => srgb(hexToRgb(value ?? '') ?? hexToRgb(fallback)!);
  const rimColor = hex(opts.colors?.rim, '#62d6ff');
  const baseColor = opts.colors?.base ? hex(opts.colors.base, '#16304a') : srgb(SKIN_RGB);
  const ramp: RGB[] = [0, 1, 2, 3].map((i) => opts.colors?.ramp?.[i] ?? LEVEL_RAMP[i]!);
  const shared = { uTime: { value: 0 }, uSweepY: { value: -1 }, uSweep: { value: 0 }, uRim: { value: rimColor } };

  // ----- Base: pasada de profundidad + piel translúcida (así no se transparentan las piezas interiores) -----
  const baseData = buildBase();
  const baseGeometry = new BufferGeometry();
  baseGeometry.setAttribute('position', new BufferAttribute(baseData.positions, 3));
  baseGeometry.setIndex(new BufferAttribute(baseData.indices, 1));
  baseGeometry.computeVertexNormals();
  baseGeometry.computeBoundingSphere();
  const depthMaterial = new MeshBasicMaterial({ colorWrite: false });
  const skinMaterial = new ShaderMaterial({
    vertexShader: SKIN_VERT,
    fragmentShader: SKIN_FRAG,
    uniforms: { ...shared, uBase: { value: baseColor } },
    transparent: true,
    depthWrite: false,
  });
  const depthMesh = new Mesh(baseGeometry, depthMaterial);
  depthMesh.renderOrder = -1;
  const skinMesh = new Mesh(baseGeometry, skinMaterial);
  skinMesh.renderOrder = 2;
  scene.add(depthMesh, skinMesh);
  disposables.push(baseGeometry, depthMaterial, skinMaterial);

  // ----- Músculos: una malla por pieza y lado; un material por grupo muscular -----
  const muscles = {} as Record<MuscleId, MuscleState>;
  const muscleMeshes: Mesh[] = [];
  const emptySide = (): Side => ({ center: new Vector3(), box: new Box3() });
  for (const m of MUSCLES) {
    const material = new ShaderMaterial({
      vertexShader: MUSCLE_VERT,
      fragmentShader: MUSCLE_FRAG,
      uniforms: {
        uRim: shared.uRim,
        uColor: { value: new Color() },
        uBase: { value: baseColor },
        uSelColor: { value: new Color().setRGB(0.42, 0.86, 1.0, SRGBColorSpace) },
        uWork: { value: 0 },
        uGlow: { value: 0 },
        uContour: { value: 0 },
        uSwell: { value: 0 },
        uSel: { value: 0 },
        uDim: { value: 0 },
        uFibres: { value: 900 }, // rad/m: una fibra cada ≈ 7 mm
        uPartMin: { value: new Vector3() },
        uPartSize: { value: new Vector3(1, 1, 1) },
        uPartNum: { value: new Vector4(0, 1, 0, -0.5) },
        uPartDen: { value: new Vector4(0, 0, 0, 1) },
        uPartGain: { value: 1 },
        uPartOuter: { value: new Vector2(9, 0) },
        uPartCuts: { value: new Vector2(2, 2) },
        uPartColors: { value: [new Color(), new Color(), new Color()] },
        uPartOn: { value: 0 },
        uPartSel: { value: -1 },
        uPartDeep: { value: new Vector4(0, 0, 0, 0) },
        uPartDeepColor: { value: new Color() },
      },
      side: DoubleSide,
      // Un pelo hacia la cámara: el borde del músculo, que va a ras de piel, no parpadea contra ella.
      polygonOffset: true,
      polygonOffsetFactor: -1.5,
      polygonOffsetUnits: -3,
    });
    disposables.push(material);
    muscles[m] = { material, from: 0, to: 0, t0: -1e9, current: 0, sel: 0, dim: 0, part: 0, sides: { izq: emptySide(), der: emptySide(), both: emptySide() } };
  }
  let triangles = baseData.indices.length / 3;
  for (const part of buildMuscleParts()) {
    const g = new BufferGeometry();
    g.setAttribute('position', new BufferAttribute(part.positions, 3));
    g.setAttribute('uv', new BufferAttribute(part.uvs, 2));
    g.setAttribute('aBulge', new BufferAttribute(part.bulge, 1));
    g.setAttribute('aRise', new BufferAttribute(part.rise, 1));
    g.setAttribute('aTangent', new BufferAttribute(part.tangents, 3));
    g.setIndex(new BufferAttribute(part.indices, 1));
    g.computeVertexNormals();
    g.computeBoundingBox();
    g.computeBoundingSphere();
    const mesh = new Mesh(g, muscles[part.muscle].material);
    mesh.name = part.id;
    mesh.userData.muscle = part.muscle;
    mesh.userData.side = part.side;
    scene.add(mesh);
    muscleMeshes.push(mesh);
    disposables.push(g);
    triangles += part.indices.length / 3;
    const st = muscles[part.muscle].sides;
    st[part.side].box.union(g.boundingBox!);
    st.both.box.union(g.boundingBox!);
  }
  for (const m of MUSCLES) for (const s of Object.values(muscles[m].sides)) s.box.getCenter(s.center);
  // Partes: la caja del músculo y su abanico (fijos; solo cambian color y elección).
  const boxSize = new Vector3();
  for (const m of MUSCLES) {
    const bands = PART_BANDS[m];
    if (!bands) continue;
    const u = muscles[m].material.uniforms;
    const box = muscles[m].sides.both.box;
    (u.uPartMin!.value as Vector3).copy(box.min);
    (u.uPartSize!.value as Vector3).copy(box.getSize(boxSize)).max(new Vector3(1e-4, 1e-4, 1e-4));
    (u.uPartNum!.value as Vector4).set(...bands.num);
    (u.uPartDen!.value as Vector4).set(...bands.den);
    u.uPartGain!.value = bands.gain;
    (u.uPartCuts!.value as Vector2).set(bands.cuts[0] ?? 2, bands.cuts[1] ?? 2);
    (u.uPartOuter!.value as Vector2).set(bands.outer?.m ?? 9, bands.outer?.index ?? 0);
    (u.uPartDeep!.value as Vector4).set(bands.deep?.y[0] ?? 0, bands.deep?.y[1] ?? 0, bands.deep ? 1 : 0, 0);
  }
  /** Un punto del modelo, medido dentro de la caja de su músculo: q = (m, y, z) de 0 a 1 (lo mismo que el sombreador). */
  const partQ = (m: MuscleId, p: Vector3): [number, number, number] => {
    const box = muscles[m].sides.both.box;
    const n = (v: number, lo: number, hi: number) => (v - lo) / Math.max(1e-6, hi - lo);
    return [Math.abs(n(p.x, box.min.x, box.max.x) * 2 - 1), n(p.y, box.min.y, box.max.y), n(p.z, box.min.z, box.max.z)];
  };

  // ----- Suelo: un solo anillo fino -----
  const floorGeometry = new CircleGeometry(1.0, 72);
  const floorMaterial = new ShaderMaterial({
    vertexShader: FLOOR_VERT, fragmentShader: FLOOR_FRAG, uniforms: shared,
    transparent: true, depthWrite: false, blending: AdditiveBlending, side: DoubleSide,
  });
  const floor = new Mesh(floorGeometry, floorMaterial);
  floor.rotation.x = -Math.PI / 2;
  floor.position.y = -0.004;
  floor.renderOrder = 1;
  scene.add(floor);
  disposables.push(floorGeometry, floorMaterial);

  // ----- Estado -----
  let width = 1;
  let height = 1;
  let aspect = 1;
  // Encuadre: el cromo del visor (px) se pasa a fracción del alto en cada cálculo.
  const insetsPx = { top: Math.max(0, opts.insets?.top ?? 0), bottom: Math.max(0, opts.insets?.bottom ?? 0) };
  const insets = () => ({ top: insetsPx.top / height, bottom: insetsPx.bottom / height });
  const homeView = (a: number, azimuth = 0) => homeViewRaw(a, azimuth, insets());
  const clampOrbit = (o: OrbitState, a: number) => clampOrbitRaw(o, a, insets());
  let orbit: OrbitState = homeViewRaw(1);
  let fly: { from: OrbitState; to: OrbitState; t0: number } | null = null;
  const velocity = { azimuth: 0, polar: 0 };
  let selected: MuscleId | null = null;
  let selectedSide: 'izq' | 'der' | 'both' = 'both';
  let partState: { levels: Partial<Record<MusclePartId, number>>; selected: MusclePartId | null } | null = null;
  /** Franjas que se están enseñando ahora (músculo seleccionado, con partes y con datos). */
  const activeBands = () => (selected && partState ? PART_BANDS[selected] ?? null : null);
  function applyParts() {
    const bands = activeBands();
    if (!bands || !selected || !partState) return;
    const u = muscles[selected].material.uniforms;
    bands.parts.forEach((p, i) => {
      const c = levelColor(partState!.levels[p] ?? 0, ramp);
      (u.uPartColors!.value as Color[])[i]!.setRGB(c[0], c[1], c[2], SRGBColorSpace);
    });
    // La profunda es el índice siguiente al de la última franja: elegida, todas las franjas se apagan y se enciende la faja.
    u.uPartSel!.value = partState.selected ? bandParts(bands).indexOf(partState.selected) : -1;
    if (bands.deep) {
      const c = levelColor(partState.levels[bands.deep.part] ?? 0, ramp);
      (u.uPartDeepColor!.value as Color).setRGB(c[0], c[1], c[2], SRGBColorSpace);
      (u.uPartDeep!.value as Vector4).w = partState.selected === bands.deep.part ? 1 : 0;
    }
  }
  let reduced = !!opts.reducedMotion;
  let lastInteraction = -1e9;
  let interacted = false;
  // Vuelta de presentación: radianes que quedan (0 = parada para siempre).
  let spinLeft = opts.autoSpin === false ? 0 : Math.PI * 2;
  let spinBlend = 0;
  let disposed = false;
  let visible = true;
  let contextLost = false;
  let lostTimer: ReturnType<typeof setTimeout> | null = null;
  let raf = 0;
  let dirty = true;
  let lastTick = 0;
  let ambientSkip = false;
  let firstFrame = true;
  const startTime = performance.now();
  const levelTargets = fullLevels(opts.levels);

  const now = () => performance.now();

  function applyLevel(m: MuscleId, level: number, time: number) {
    const st = muscles[m];
    st.current = level;
    const u = st.material.uniforms;
    const c = levelColor(level, ramp);
    (u.uColor!.value as Color).setRGB(c[0], c[1], c[2], SRGBColorSpace);
    u.uWork!.value = Math.min(1, level);
    u.uGlow!.value = levelGlow(level);
    // Pulso lento solo en el nivel intenso, y en el contorno (no en el relleno).
    const pulse = reduced ? 0 : 0.22 * Math.sin(time * 2.2);
    u.uContour!.value = levelContour(level) * (1 + pulse);
    u.uSwell!.value = levelSwell(level);
  }

  function touch() {
    lastInteraction = now();
    spinLeft = 0;
    if (!interacted) {
      interacted = true;
      opts.onInteract?.();
    }
  }

  function flyTo(to: OrbitState, immediate = false) {
    velocity.azimuth = 0;
    velocity.polar = 0;
    const target = clampOrbit(to, aspect);
    if (immediate || reduced) {
      orbit = target;
      fly = null;
    } else {
      fly = { from: { ...orbit, target: [...orbit.target] }, to: target, t0: now() };
    }
    invalidate();
  }

  function sideBox(m: MuscleId, side: 'izq' | 'der' | 'both') {
    const s = muscles[m].sides[side];
    const size = s.box.getSize(new Vector3());
    return { center: s.center.toArray() as [number, number, number], size: size.toArray() as [number, number, number] };
  }

  function focus(m: MuscleId, side: 'izq' | 'der' | null, force: boolean) {
    selectedSide = ONE_SIDED.has(m) ? (side ?? 'izq') : 'both';
    flyTo(focusView(m, sideBox(m, selectedSide), orbit, aspect, force, selectedSide === 'der'));
  }

  function select(m: MuscleId | null, side: 'izq' | 'der' | null, doFocus: boolean, force: boolean) {
    if (m !== selected) partState = null; // las partes son de un músculo: al cambiar, se esperan las del nuevo
    selected = m;
    if (m && doFocus) focus(m, side, force);
    invalidate();
  }

  // ----- Cámara -----
  const camPos = new Vector3();
  const camTarget = new Vector3();
  function updateCamera() {
    const sp = Math.sin(orbit.polar);
    camTarget.set(orbit.target[0], orbit.target[1], orbit.target[2]);
    camPos.set(sp * Math.sin(orbit.azimuth), Math.cos(orbit.polar), sp * Math.cos(orbit.azimuth)).multiplyScalar(orbit.radius).add(camTarget);
    camera.position.copy(camPos);
    camera.lookAt(camTarget);
    camera.updateMatrixWorld();
  }

  // ----- Etiqueta -----
  const anchor = new Vector3();
  function nearestSide(m: MuscleId): Side {
    const s = muscles[m].sides;
    if (selectedSide !== 'both' && selected === m) return s[selectedSide];
    return camPos.distanceToSquared(s.izq.center) <= camPos.distanceToSquared(s.der.center) ? s.izq : s.der;
  }
  function placeLabel() {
    const label = opts.label;
    if (!label) return;
    if (!selected) {
      label.style.opacity = '0';
      return;
    }
    // Con las partes a la vista, sus etiquetas ya dicen qué es: la del músculo se retira.
    if (activeBands()) {
      label.style.opacity = '0';
      return;
    }
    const side = nearestSide(selected);
    anchor.set(side.center.x, side.box.max.y, side.center.z).project(camera);
    const lw = label.offsetWidth || 120;
    const x = Math.min(width - lw / 2 - 8, Math.max(lw / 2 + 8, (anchor.x * 0.5 + 0.5) * width));
    const y = Math.min(height - 12, Math.max(label.offsetHeight + 12, (-anchor.y * 0.5 + 0.5) * height - 10));
    label.style.transform = `translate3d(${x.toFixed(1)}px, ${y.toFixed(1)}px, 0) translate(-50%, -100%)`;
    label.style.opacity = anchor.z < 1 ? '1' : '0';
  }

  // ----- Etiquetas de las partes: en columna junto al músculo, cada una unida por una línea a su franja -----
  const partPoint = new Vector3();
  function placeParts() {
    const o = opts.parts;
    if (!o) return;
    const bands = activeBands();
    const n = bands ? bandParts(bands).length : 0;
    const shown = selected ? muscles[selected].part : 0;
    const pts: { x: number; y: number }[] = [];
    if (bands && selected) {
      const side = nearestSide(selected);
      const whole = muscles[selected].sides.both.box;
      const midX = (whole.min.x + whole.max.x) / 2;
      const out = side.center.x >= midX ? 1 : -1;
      for (const a of bands.deep ? [...bands.anchors, bands.deep.anchor] : bands.anchors) {
        partPoint.set(side.center.x, whole.min.y + a[1] * (whole.max.y - whole.min.y), whole.min.z + a[2] * (whole.max.z - whole.min.z));
        // Vistas de frente (o de espaldas), el punto va a su sitio a lo ancho y se saca a la cara que mira a la cámara.
        if (bands.view === 'front') {
          partPoint.x = midX + out * a[0] * (whole.max.x - whole.min.x) / 2;
          partPoint.z = camPos.z >= side.center.z ? side.box.max.z : side.box.min.z;
        }
        partPoint.project(camera);
        pts.push({ x: (partPoint.x * 0.5 + 0.5) * width, y: (-partPoint.y * 0.5 + 0.5) * height });
      }
    }
    const meanX = pts.reduce((s, p) => s + p.x, 0) / Math.max(1, pts.length);
    const right = meanX <= width / 2; // la columna va al lado con más sitio
    const ys = stackLabels(pts.map((p) => p.y), 46, insetsPx.top + 30, height - insetsPx.bottom - 26);
    for (let i = 0; i < o.labels.length; i++) {
      const el = o.labels[i];
      const line = o.lines[i];
      const dot = o.dots[i];
      const on = i < n && shown > 0.02;
      if (el) {
        el.style.visibility = on ? 'visible' : 'hidden';
        el.style.pointerEvents = on && shown > 0.6 ? 'auto' : 'none';
      }
      if (line) line.style.visibility = on ? 'visible' : 'hidden';
      if (dot) dot.style.visibility = on ? 'visible' : 'hidden';
      if (!on || !el) continue;
      const p = pts[i]!;
      const lw = el.offsetWidth || 96;
      const edge = right
        ? Math.min(width - lw - 6, Math.max(p.x + 40, width * 0.56))
        : Math.max(lw + 6, Math.min(p.x - 40, width * 0.44));
      const y = ys[i]!;
      // Se «levantan»: entran desde el músculo hacia fuera mientras llega el zoom.
      const lift = (1 - shown) * (right ? -14 : 14);
      el.style.opacity = String(shown);
      el.style.transform = `translate3d(${(edge + lift).toFixed(1)}px, ${y.toFixed(1)}px, 0) translate(${right ? '0' : '-100%'}, -50%)`;
      if (line) {
        line.setAttribute('x1', p.x.toFixed(1));
        line.setAttribute('y1', p.y.toFixed(1));
        line.setAttribute('x2', (edge + lift).toFixed(1));
        line.setAttribute('y2', y.toFixed(1));
        line.style.opacity = String(shown * 0.9);
      }
      if (dot) {
        dot.setAttribute('cx', p.x.toFixed(1));
        dot.setAttribute('cy', p.y.toFixed(1));
        dot.style.opacity = String(shown);
      }
    }
  }

  // ----- Bucle: render bajo demanda; continuo solo mientras algo se anima -----
  function invalidate() {
    dirty = true;
    schedule();
  }
  function schedule() {
    if (raf || disposed || !visible || contextLost || document.hidden) return;
    raf = requestAnimationFrame(tick);
  }

  function tick(t: number) {
    raf = 0;
    if (disposed) return;
    const dt = Math.min(0.05, lastTick ? (t - lastTick) / 1000 : 0.016);
    lastTick = t;
    const time = (t - startTime) / 1000;
    let animating = false;

    if (fly) {
      const k = (t - fly.t0) / FLY_MS;
      orbit = lerpOrbit(fly.from, fly.to, easeInOut(k));
      if (k >= 1) {
        orbit = fly.to;
        fly = null;
      }
      animating = true;
    } else if (pointers.size === 0) {
      if (Math.abs(velocity.azimuth) + Math.abs(velocity.polar) > 0.002) {
        orbit.azimuth += velocity.azimuth * dt;
        orbit.polar += velocity.polar * dt;
        const decay = Math.exp(-dt * 5.5);
        velocity.azimuth *= decay;
        velocity.polar *= decay;
        animating = true;
      }
      if (spinLeft > 0 && !reduced && !selected) {
        // Arranca y frena con suavidad; al completar la vuelta se queda donde empezó.
        spinBlend = Math.min(1, spinBlend + dt * 0.5);
        const step = Math.min(spinLeft, SPIN_SPEED * spinBlend * Math.min(1, 0.15 + spinLeft / 0.5) * dt);
        orbit.azimuth += step;
        spinLeft -= step;
        if (spinLeft < 1e-4) spinLeft = 0;
        animating = true;
      }
    }
    orbit = clampOrbit(orbit, aspect);

    for (const m of MUSCLES) {
      const st = muscles[m];
      const k = Math.min(1, (t - st.t0) / LEVEL_MS);
      if (k < 1) animating = true;
      applyLevel(m, st.from + (st.to - st.from) * easeInOut(k), time);
      const selTarget = selected === m ? 1 : 0;
      const dimTarget = selected && selected !== m ? 1 : 0;
      const rate = reduced ? 1 : Math.min(1, dt * 9);
      st.sel += (selTarget - st.sel) * rate;
      st.dim += (dimTarget - st.dim) * rate;
      if (Math.abs(selTarget - st.sel) + Math.abs(dimTarget - st.dim) > 0.004) animating = true;
      st.material.uniforms.uSel!.value = st.sel;
      st.material.uniforms.uDim!.value = st.dim;
      const partTarget = selected === m && partState && PART_BANDS[m] ? 1 : 0;
      st.part += (partTarget - st.part) * (reduced ? 1 : Math.min(1, dt * 6));
      if (Math.abs(partTarget - st.part) > 0.004) animating = true;
      else st.part = partTarget;
      st.material.uniforms.uPartOn!.value = st.part;
    }

    // Ambiente (líneas de escaneo, barrido y pulsos): continuo pero a media cadencia cuando no pasa nada más.
    const ambient = !reduced;
    if (ambient) {
      shared.uTime.value = time;
      const phase = (time % SWEEP_PERIOD_S) / SWEEP_PERIOD_S;
      const up = Math.min(1, phase / 0.42);
      shared.uSweepY.value = -0.05 + up * 1.95;
      shared.uSweep.value = phase < 0.42 ? Math.sin(up * Math.PI) : 0;
    } else {
      shared.uSweep.value = 0;
    }

    const mustRender = dirty || animating || pointers.size > 0;
    ambientSkip = !ambientSkip;
    if (mustRender || (ambient && ambientSkip) || firstFrame) {
      updateCamera();
      placeLabel();
      placeParts();
      renderer.render(scene, camera);
      firstFrame = false;
      dirty = false;
    }
    if (animating || ambient || pointers.size > 0) schedule();
  }

  // ----- Tamaño -----
  function resize() {
    const w = Math.max(1, canvas.clientWidth);
    const h = Math.max(1, canvas.clientHeight);
    if (w === width && h === height) return;
    const wasHome = !interacted && !selected && !fly;
    width = w;
    height = h;
    aspect = w / h;
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, maxPixelRatio));
    renderer.setSize(w, h, false);
    camera.aspect = aspect;
    camera.updateProjectionMatrix();
    if (wasHome) orbit = homeView(aspect, orbit.azimuth);
    orbit = clampOrbit(orbit, aspect);
    invalidate();
  }
  const resizeObserver = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(resize) : null;
  resizeObserver?.observe(canvas);

  // ----- Selección por rayo, con tolerancia -----
  const raycaster = new Raycaster();
  const ndc = new Vector2();
  const pickables = [depthMesh, ...muscleMeshes];
  function firstHit(clientX: number, clientY: number): { muscle: MuscleId; side: 'izq' | 'der'; distance: number; point: Vector3 } | null {
    const rect = canvas.getBoundingClientRect();
    ndc.set(((clientX - rect.left) / rect.width) * 2 - 1, -((clientY - rect.top) / rect.height) * 2 + 1);
    if (Math.abs(ndc.x) > 1 || Math.abs(ndc.y) > 1) return null;
    updateCamera();
    raycaster.setFromCamera(ndc, camera);
    const hit = raycaster.intersectObjects(pickables, false)[0];
    const muscle = hit?.object.userData.muscle as MuscleId | undefined;
    return hit && muscle ? { muscle, side: hit.object.userData.side, distance: hit.distance, point: hit.point.clone() } : null;
  }
  function pick(clientX: number, clientY: number, tolerancePx: number) {
    const direct = firstHit(clientX, clientY);
    if (direct) return direct;
    // Nada justo debajo (piel o hueco): se mira un anillo alrededor y gana el músculo más repetido (y más cercano).
    const votes = new Map<MuscleId, { n: number; best: NonNullable<ReturnType<typeof firstHit>> }>();
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2;
      const h = firstHit(clientX + Math.cos(a) * tolerancePx, clientY + Math.sin(a) * tolerancePx);
      if (!h) continue;
      const v = votes.get(h.muscle);
      if (!v) votes.set(h.muscle, { n: 1, best: h });
      else {
        v.n++;
        if (h.distance < v.best.distance) v.best = h;
      }
    }
    let winner: { n: number; best: NonNullable<ReturnType<typeof firstHit>> } | null = null;
    for (const v of votes.values()) if (!winner || v.n > winner.n || (v.n === winner.n && v.best.distance < winner.best.distance)) winner = v;
    return winner?.best ?? null;
  }

  // ----- Gestos -----
  // Un dedo en horizontal gira (y, ya girando, inclina); dos dedos amplían y desplazan. El gesto vertical de un dedo
  // se deja al navegador (`touch-action: pan-y`): la página sigue haciendo scroll al pasar el dedo por encima del visor.
  const pointers = new Map<number, { x: number; y: number }>();
  let gesture: { x: number; y: number; t: number; moved: boolean; pan: boolean; ours: boolean; last: number } | null = null;
  let pinch: { dist: number; cx: number; cy: number } | null = null;
  let armed = false;
  canvas.style.touchAction = 'pan-y';

  function pinchState() {
    const [a, b] = [...pointers.values()];
    return { dist: Math.hypot(a!.x - b!.x, a!.y - b!.y), cx: (a!.x + b!.x) / 2, cy: (a!.y + b!.y) / 2 };
  }
  function panBy(dx: number, dy: number) {
    const perPx = (2 * orbit.radius * Math.tan((FOV_DEG * Math.PI) / 360)) / height;
    const cos = Math.cos(orbit.azimuth);
    const sin = Math.sin(orbit.azimuth);
    orbit.target = [orbit.target[0] - dx * perPx * cos, orbit.target[1] + dy * perPx, orbit.target[2] + dx * perPx * sin];
  }

  function onPointerDown(e: PointerEvent) {
    if (e.pointerType === 'mouse' && e.button > 2) return;
    try { canvas.setPointerCapture(e.pointerId); } catch { /* puntero ya liberado */ }
    pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    armed = true;
    fly = null;
    velocity.azimuth = 0;
    velocity.polar = 0;
    touch();
    if (pointers.size === 1) {
      gesture = {
        x: e.clientX, y: e.clientY, t: now(), moved: false, ours: false, last: e.timeStamp,
        pan: e.pointerType === 'mouse' && (e.button !== 0 || e.shiftKey),
      };
    } else if (pointers.size === 2) {
      pinch = pinchState();
      if (gesture) gesture.moved = true;
    }
    invalidate();
  }

  function onPointerMove(e: PointerEvent) {
    const p = pointers.get(e.pointerId);
    if (!p) return;
    const dx = e.clientX - p.x;
    const dy = e.clientY - p.y;
    p.x = e.clientX;
    p.y = e.clientY;
    touch();
    if (pointers.size >= 2 && pinch) {
      const next = pinchState();
      if (next.dist > 4 && pinch.dist > 4) orbit.radius *= pinch.dist / next.dist;
      panBy(next.cx - pinch.cx, next.cy - pinch.cy);
      pinch = next;
    } else if (gesture) {
      if (!gesture.moved) {
        const tx = e.clientX - gesture.x;
        const ty = e.clientY - gesture.y;
        if (isTap(tx, ty, 0)) return;
        gesture.moved = true;
        // Con el dedo, el gesto solo es nuestro si arranca en horizontal; si arranca en vertical es scroll de la página
        // (el navegador lo cancelará) y no se toca la cámara ni un grado.
        gesture.ours = e.pointerType !== 'touch' || Math.abs(tx) >= Math.abs(ty);
      }
      if (!gesture.ours) return;
      const dt = Math.min(0.1, Math.max(0.008, (e.timeStamp - gesture.last) / 1000));
      gesture.last = e.timeStamp;
      if (gesture.pan) panBy(dx, dy);
      else {
        orbit.azimuth -= dx * ROTATE_SPEED;
        orbit.polar -= dy * TILT_SPEED;
        // Velocidad suavizada y acotada para la inercia al soltar.
        const cap = (v: number) => Math.max(-MAX_SPIN, Math.min(MAX_SPIN, v));
        velocity.azimuth = cap(velocity.azimuth * 0.6 + ((-dx * ROTATE_SPEED) / dt) * 0.4);
        velocity.polar = cap(velocity.polar * 0.6 + ((-dy * TILT_SPEED) / dt) * 0.4) * 0.5;
      }
    }
    orbit = clampOrbit(orbit, aspect);
    invalidate();
  }

  function onPointerUp(e: PointerEvent) {
    if (!pointers.has(e.pointerId)) return;
    pointers.delete(e.pointerId);
    try { canvas.releasePointerCapture(e.pointerId); } catch { /* ya liberado */ }
    const g = gesture;
    if (pointers.size < 2) pinch = null;
    if (pointers.size === 0) {
      gesture = null;
      if (e.type === 'pointerup' && g && !g.moved && isTap(e.clientX - g.x, e.clientY - g.y, now() - g.t)) {
        velocity.azimuth = 0;
        velocity.polar = 0;
        const hit = pick(e.clientX, e.clientY, e.pointerType === 'touch' ? 18 : 10);
        const bands = activeBands();
        if (hit && bands && hit.muscle === selected) {
          // Tocar el músculo ya ampliado elige la parte que queda bajo el dedo (no lo suelta).
          opts.onPart?.(bands.parts[partIndex(bands, partQ(hit.muscle, hit.point))]!);
        } else {
          select(hit?.muscle ?? null, hit?.side ?? null, true, false);
          opts.onSelect?.(hit?.muscle ?? null);
        }
      } else if (g?.pan || now() - lastInteraction > 90) {
        // Soltar tras una pausa no lanza el modelo girando.
        velocity.azimuth = 0;
        velocity.polar = 0;
      }
    } else if (pointers.size === 1) {
      // Queda un dedo tras el pellizco: sigue como giro, pero ya no cuenta como toque.
      const rest = [...pointers.values()][0]!;
      gesture = { x: rest.x, y: rest.y, t: now(), moved: true, pan: false, ours: true, last: e.timeStamp };
    }
    touch();
    invalidate();
  }

  function onWheel(e: WheelEvent) {
    // La rueda solo amplía si el visor está «armado» (se ha pulsado dentro y el ratón no ha salido) o con Ctrl
    // (pellizco de trackpad). Si no, la página hace scroll normal al pasar por encima.
    if (!armed && !e.ctrlKey) return;
    e.preventDefault();
    fly = null;
    orbit.radius *= Math.exp(Math.max(-80, Math.min(80, e.deltaY)) * (e.ctrlKey ? 0.01 : 0.0016));
    orbit = clampOrbit(orbit, aspect);
    touch();
    invalidate();
  }
  function onPointerLeave() {
    if (pointers.size === 0) armed = false;
  }
  function onTouchMove(e: TouchEvent) {
    // Con dos dedos el gesto es nuestro (ampliar / desplazar): que no lo coja el scroll ni el zoom de la página.
    if (e.touches.length >= 2 && e.cancelable) e.preventDefault();
  }
  const onContextMenu = (e: Event) => e.preventDefault();

  canvas.addEventListener('pointerdown', onPointerDown);
  canvas.addEventListener('pointermove', onPointerMove);
  canvas.addEventListener('pointerup', onPointerUp);
  canvas.addEventListener('pointercancel', onPointerUp);
  canvas.addEventListener('pointerleave', onPointerLeave);
  canvas.addEventListener('wheel', onWheel, { passive: false });
  canvas.addEventListener('touchmove', onTouchMove, { passive: false });
  canvas.addEventListener('contextmenu', onContextMenu);

  // ----- Visibilidad y contexto -----
  const intersection = typeof IntersectionObserver !== 'undefined'
    ? new IntersectionObserver((entries) => {
        visible = entries[entries.length - 1]?.isIntersecting ?? true;
        if (visible) invalidate();
      })
    : null;
  intersection?.observe(canvas);
  const onVisibility = () => {
    if (!document.hidden) {
      lastTick = 0;
      invalidate();
    }
  };
  document.addEventListener('visibilitychange', onVisibility);

  function onContextLost(e: Event) {
    e.preventDefault(); // permite que el navegador lo restaure
    contextLost = true;
    if (raf) cancelAnimationFrame(raf);
    raf = 0;
    lostTimer = setTimeout(() => opts.onUnavailable?.(), 4000);
  }
  function onContextRestored() {
    contextLost = false;
    if (lostTimer) clearTimeout(lostTimer);
    lostTimer = null;
    lastTick = 0;
    invalidate();
  }
  canvas.addEventListener('webglcontextlost', onContextLost);
  canvas.addEventListener('webglcontextrestored', onContextRestored);

  // ----- Arranque -----
  resize();
  orbit = homeView(aspect, opts.startAzimuth ?? START_AZIMUTH);
  for (const m of MUSCLES) {
    muscles[m].from = muscles[m].to = levelTargets[m];
    applyLevel(m, levelTargets[m], 0);
  }
  if (opts.selected) {
    spinLeft = 0;
    select(opts.selected, null, true, true);
  }
  if (fly) {
    orbit = (fly as { to: OrbitState }).to;
    fly = null;
  }
  schedule();

  return {
    setLevels(levels, immediate = false) {
      const next = fullLevels(levels);
      const t = now();
      for (const m of MUSCLES) {
        const st = muscles[m];
        if (next[m] === st.to) continue;
        st.from = immediate || reduced ? next[m] : st.current;
        st.to = next[m] as MuscleLevel;
        st.t0 = immediate || reduced ? -1e9 : t;
      }
      invalidate();
    },
    setParts(state) {
      const arriving = !partState && !!state;
      partState = state;
      applyParts();
      // Las partes que van de delante atrás (hombros, cuello) no se distinguen de frente: al enseñarlas, la cámara
      // se va al costado (un poco hacia delante) para que se vean las tres a la vez.
      const bands = activeBands();
      if (arriving && bands?.view === 'side' && selected) {
        const x = nearestSide(selected).center.x;
        const want = (x < -0.01 ? -1 : 1) * (Math.PI / 2 - 0.3);
        const base = fly?.to ?? orbit;
        flyTo({ ...base, target: [...base.target], azimuth: orbit.azimuth + shortestAngle(orbit.azimuth, want) });
      }
      invalidate();
    },
    setSelected(muscle, o) {
      if (muscle === selected) return;
      if (muscle) spinLeft = 0;
      select(muscle, null, o?.focus !== false, true);
    },
    setView(view, immediate = false) {
      if (view === 'front') flyTo(homeView(aspect, orbit.azimuth + shortestAngle(orbit.azimuth, 0)), immediate);
      else if (view === 'back') flyTo(homeView(aspect, orbit.azimuth + shortestAngle(orbit.azimuth, Math.PI)), immediate);
      else if (view === 'reset') flyTo(homeView(aspect, orbit.azimuth + shortestAngle(orbit.azimuth, opts.startAzimuth ?? START_AZIMUTH)), immediate);
      else flyTo({ ...orbit, ...view, target: view.target ?? orbit.target }, immediate);
      lastInteraction = now();
      spinLeft = 0;
    },
    zoomBy(factor) {
      const base = fly ? fly.to : orbit;
      flyTo({ ...base, radius: base.radius * factor });
      lastInteraction = now();
      spinLeft = 0;
    },
    setReducedMotion(value) {
      reduced = value;
      if (value) spinLeft = 0;
      invalidate();
    },
    pickAt: (x, y) => pick(x, y, 10)?.muscle ?? null,
    screenPointOf(muscle) {
      updateCamera();
      const rect = canvas.getBoundingClientRect();
      const s = muscles[muscle].sides;
      const side = camPos.distanceToSquared(s.izq.center) <= camPos.distanceToSquared(s.der.center) ? s.izq : s.der;
      const p = side.center.clone().project(camera);
      return p.z < 1 ? { x: rect.left + (p.x * 0.5 + 0.5) * rect.width, y: rect.top + (-p.y * 0.5 + 0.5) * rect.height } : null;
    },
    getOrbit: () => ({ ...orbit, target: [...orbit.target] }),
    getStats: () => ({ meshes: muscleMeshes.length + 3, muscleMeshes: muscleMeshes.length, triangles: triangles + 72 }),
    dispose() {
      if (disposed) return;
      disposed = true;
      if (raf) cancelAnimationFrame(raf);
      if (lostTimer) clearTimeout(lostTimer);
      resizeObserver?.disconnect();
      intersection?.disconnect();
      document.removeEventListener('visibilitychange', onVisibility);
      canvas.removeEventListener('pointerdown', onPointerDown);
      canvas.removeEventListener('pointermove', onPointerMove);
      canvas.removeEventListener('pointerup', onPointerUp);
      canvas.removeEventListener('pointercancel', onPointerUp);
      canvas.removeEventListener('pointerleave', onPointerLeave);
      canvas.removeEventListener('wheel', onWheel);
      canvas.removeEventListener('touchmove', onTouchMove);
      canvas.removeEventListener('contextmenu', onContextMenu);
      canvas.removeEventListener('webglcontextlost', onContextLost);
      canvas.removeEventListener('webglcontextrestored', onContextRestored);
      scene.clear();
      for (const d of disposables) d.dispose();
      renderer.renderLists.dispose();
      // Se suelta el contexto WebGL ya, sin esperar al recolector: montar y desmontar muchas veces no acumula contextos.
      renderer.forceContextLoss();
      renderer.dispose();
      if (opts.label) opts.label.style.opacity = '0';
    },
  };
}

