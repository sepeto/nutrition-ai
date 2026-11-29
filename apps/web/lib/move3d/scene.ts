// Escena del monigote 3D de un movimiento, sin React: toma las posturas planas de lib/moveFrames.ts, les da volumen con
// `lift.ts` y las pinta con three.js sobre un <canvas> que se puede girar con el dedo. La figura son cilindros y esferas
// (uno por hueso) recolocados en cada fotograma; los músculos que trabajan van como un relieve de color en su cara del
// hueso. Lo carga `MoveAnimation3D.tsx` en diferido, igual que el cuerpo 3D carga su escena.
import {
  BoxGeometry, CircleGeometry, Color, CylinderGeometry, DirectionalLight, DoubleSide, GridHelper, HemisphereLight, Matrix4, Mesh,
  MeshBasicMaterial, MeshStandardMaterial, PerspectiveCamera, Scene, SphereGeometry, SRGBColorSpace, Vector3, WebGLRenderer,
  type BufferGeometry, type Material,
} from 'three';
import type { MuscleId } from '@nutrition/shared';
import { BENCH_TOP, PULL_BAR, SEAT_HIP, STAGE, type Move } from '../moveKit';
import { cross, frontOf, has, len, liftPose, moveBounds, norm, sub, toWorld, type MoveView, type V3 } from './lift';

export type MoveTone = 'primary' | 'secondary' | null;
export type MovePreset = 'side' | 'front' | 'top';

export interface MoveSceneOptions {
  move: Move;
  view: MoveView;
  /** Qué músculos trabajan (principal o de apoyo), como en el dibujo plano. */
  tone: (muscle: MuscleId) => MoveTone;
  /** Colores ya resueltos (hex o rgb()) de los tokens `--m3` y `--m1`. */
  colors: { primary: string; secondary: string };
  paused?: boolean;
  /** El usuario ha girado la figura por primera vez (para retirar la pista de uso). */
  onInteract?: () => void;
  /** El usuario empieza a girar a mano: ya no está en ninguna vista fija. */
  onDrag?: () => void;
}

export interface MoveScene {
  setPaused(paused: boolean): void;
  /** Lleva la cámara a una vista fija: de lado, de frente o desde arriba. */
  setPreset(preset: MovePreset): void;
  /** Giro actual, en radianes (para tests y capturas). */
  getOrbit(): { azimuth: number; elevation: number };
  /** Zoom actual: 1 = encuadre de salida, menos = más cerca. */
  getZoom(): number;
  /** Fija instante y giro y pinta en el acto (para capturas de comprobación). */
  seek(phase: number, azimuth: number, elevation: number): void;
  dispose(): void;
}

const HOLO = { body: '#2f78b8', glow: '#0c2c4c', prop: '#9fc4e6', line: '#62d6ff' } as const;
const FOV = 28;
const ROTATE_SPEED = 0.0085; // rad por píxel
const TILT_SPEED = 0.006;
const ELEVATION = { min: -0.12, max: 1.45, start: 0.12 };
/** Giro de salida: a tres cuartos, para que se vea de entrada que tiene volumen. */
const START_AZIMUTH = 0.5;
const FLY_MS = 380;
/** Cuánto se puede acercar (< 1) o alejar (> 1) respecto al encuadre de salida. */
const ZOOM = { min: 0.6, max: 1.6 };

const v = (p: V3) => new Vector3(p[0], p[1], p[2]);

export function createMoveScene(canvas: HTMLCanvasElement, opts: MoveSceneOptions): MoveScene {
  const { move, view } = opts;
  const renderer = new WebGLRenderer({ canvas, antialias: true, alpha: true, powerPreference: 'low-power' });
  renderer.setClearColor(0x000000, 0);
  renderer.outputColorSpace = SRGBColorSpace;

  const scene = new Scene();
  const camera = new PerspectiveCamera(FOV, 1, 1, 4000);
  scene.add(camera);
  scene.add(new HemisphereLight(0xcfeaff, 0x0a1626, 1.25));
  // La luz va con la cámara: la figura queda iluminada desde quien mira, se gire como se gire.
  const key = new DirectionalLight(0xffffff, 1.7);
  key.position.set(-0.5, 0.9, 1);
  camera.add(key);

  const geometries: BufferGeometry[] = [];
  const materials: Material[] = [];
  const geo = <G extends BufferGeometry>(g: G) => { geometries.push(g); return g; };
  const mat = <M extends Material>(m: M) => { materials.push(m); return m; };

  const CYL = geo(new CylinderGeometry(1, 1, 1, 18, 1));
  const BALL = geo(new SphereGeometry(1, 20, 14));
  const BOX = geo(new BoxGeometry(1, 1, 1));

  const bodyMat = mat(new MeshStandardMaterial({ color: HOLO.body, emissive: HOLO.glow, roughness: 0.55, metalness: 0 }));
  const propMat = mat(new MeshStandardMaterial({ color: HOLO.prop, roughness: 0.6, transparent: true, opacity: 0.8 }));
  const softMat = mat(new MeshStandardMaterial({ color: HOLO.prop, roughness: 0.6, transparent: true, opacity: 0.3, side: DoubleSide }));
  const toneMats: Record<'primary' | 'secondary', MeshStandardMaterial> = {
    primary: mat(new MeshStandardMaterial({ color: opts.colors.primary, emissive: new Color(opts.colors.primary).multiplyScalar(0.45), roughness: 0.5 })),
    secondary: mat(new MeshStandardMaterial({ color: opts.colors.secondary, emissive: new Color(opts.colors.secondary).multiplyScalar(0.3), roughness: 0.5 })),
  };
  const matOf = (muscle: MuscleId | null): MeshStandardMaterial | null => { const t = muscle && opts.tone(muscle); return t ? toneMats[t] : null; };

  const mesh = (g: BufferGeometry, m: Material) => {
    const o = new Mesh(g, m);
    o.matrixAutoUpdate = false;
    scene.add(o);
    return o;
  };

  // ── Colocación ─────────────────────────────────────────────────────────────
  const basis = new Matrix4();
  const X = new Vector3();
  const Y = new Vector3();
  const Z = new Vector3();
  /** Cilindro de `from` a `to`: `rx` de ancho (hacia los lados del hueso) y `rz` de fondo (hacia su cara delantera). */
  function tube(o: Mesh, from: V3, to: V3, rx: number, rz: number, front: V3 = [0, 0, 1]) {
    const d = sub(to, from);
    const l = len(d);
    if (l < 0.01) { o.visible = false; return; }
    o.visible = true;
    const dir = norm(d);
    const dot = front[0] * dir[0] + front[1] * dir[1] + front[2] * dir[2];
    let z: V3 = [front[0] - dir[0] * dot, front[1] - dir[1] * dot, front[2] - dir[2] * dot];
    if (len(z) < 1e-3) z = Math.abs(dir[1]) < 0.9 ? cross(dir, [0, 1, 0]) : [1, 0, 0];
    z = norm(z);
    const x = cross(dir, z);
    X.set(x[0], x[1], x[2]).multiplyScalar(rx);
    Y.set(dir[0], dir[1], dir[2]).multiplyScalar(l);
    Z.set(z[0], z[1], z[2]).multiplyScalar(rz);
    basis.makeBasis(X, Y, Z).setPosition((from[0] + to[0]) / 2, (from[1] + to[1]) / 2, (from[2] + to[2]) / 2);
    o.matrix.copy(basis);
  }
  function ball(o: Mesh, at: V3, r: number) {
    o.matrix.makeScale(r, r, r).setPosition(at[0], at[1], at[2]);
  }
  const shift = (p: V3, dir: V3, by: number): V3 => [p[0] + dir[0] * by, p[1] + dir[1] * by, p[2] + dir[2] * by];
  const along = (a: V3, b: V3, t: number): V3 => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];

  /** Un hueso: su cilindro, la esfera de su articulación y, si trabaja, el relieve del músculo en su cara. */
  interface Bone { tube: Mesh; joint: Mesh; plus: Mesh | null; minus: Mesh | null; rx: number; rz: number; torso: boolean }
  function bone(rx: number, rz: number, plus: MuscleId | null, minus: MuscleId | null, torso = false): Bone {
    const p = matOf(plus);
    const m = matOf(minus);
    return { tube: mesh(CYL, bodyMat), joint: mesh(BALL, bodyMat), plus: p && mesh(CYL, p), minus: m && mesh(CYL, m), rx, rz, torso };
  }
  function setBone(b: Bone, from: V3, to: V3) {
    const front = frontOf(from, to, view, b.torso);
    tube(b.tube, from, to, b.rx, b.rz, front);
    ball(b.joint, from, Math.min(b.rx, b.rz));
    const stripe = (o: Mesh | null, side: 1 | -1) => {
      if (!o) return;
      const off = side * b.rz * 0.5;
      // El tronco es ancho: su músculo ocupa casi todo el ancho; en brazos y piernas, algo más de la mitad.
      tube(o, shift(along(from, to, 0.12), front, off), shift(along(from, to, 0.88), front, off), b.rx * (b.torso ? 0.8 : 0.66), b.rz * 0.64, front);
    };
    stripe(b.plus, 1);
    stripe(b.minus, -1);
  }

  // ── Figura ─────────────────────────────────────────────────────────────────
  const back = opts.tone('dorsales') ? 'dorsales' : opts.tone('trapecio') ? 'trapecio' : null;
  const lowTorso = bone(13, 8.5, 'lumbares', 'abdominales', true);
  const upTorso = bone(14.5, 9, back, 'pecho', true);
  const neck = bone(4.2, 4.2, null, null);
  const head = mesh(BALL, bodyMat);
  const girdle = mesh(CYL, bodyMat);
  const pelvis = mesh(CYL, bodyMat);
  const gluteMat = matOf('gluteos');
  const glutes = gluteMat ? [mesh(BALL, gluteMat), mesh(BALL, gluteMat)] : [];
  const shoulderMat = matOf('hombros') ?? bodyMat;
  const side = () => ({
    shoulder: mesh(BALL, shoulderMat),
    upperArm: bone(5, 5, 'biceps', 'triceps'),
    forearm: bone(4.25, 4.25, 'antebrazos', null),
    hand: mesh(BALL, has(move, 'gloves') ? propMat : bodyMat),
    thigh: bone(6.75, 6.75, 'cuadriceps', 'isquios'),
    shin: bone(5.25, 5.25, 'tibial', 'gemelos'),
    foot: bone(4, 3.4, null, null),
    toe: mesh(BALL, bodyMat),
  });
  const limbs = { near: side(), far: side() };

  // ── Lo que se lleva en las manos ───────────────────────────────────────────
  const barbell = has(move, 'plate') ? { bar: mesh(CYL, propMat), plates: [mesh(CYL, propMat), mesh(CYL, propMat)] } : null;
  const dumbbells = has(move, 'dumbbell') ? (['near', 'far'] as const).map(() => ({ bar: mesh(CYL, propMat), heads: [mesh(BALL, propMat), mesh(BALL, propMat)] })) : [];

  // ── Atrezo fijo ────────────────────────────────────────────────────────────
  const floor = new Mesh(geo(new CircleGeometry(900, 64)), mat(new MeshBasicMaterial({ color: HOLO.line, transparent: true, opacity: 0.06, side: DoubleSide, depthWrite: false })));
  floor.rotation.x = -Math.PI / 2;
  scene.add(floor);
  const grid = new GridHelper(1520, 64, HOLO.line, HOLO.line);
  const gridMat = grid.material as Material;
  gridMat.transparent = true;
  gridMat.opacity = 0.16;
  gridMat.depthWrite = false;
  geometries.push(grid.geometry);
  materials.push(gridMat);
  scene.add(grid);

  const box = (cx: number, cy: number, cz: number, sx: number, sy: number, sz: number, m: Material = propMat, turn = 0) => {
    const o = mesh(BOX, m);
    o.matrix.makeRotationZ(turn).multiply(new Matrix4().makeScale(sx, sy, sz)).setPosition(cx, cy, cz);
    return o;
  };
  if (has(move, 'mat')) box(0, 1, 0, 192, 2, 58, softMat);
  if (has(move, 'bench')) {
    const { x0, x1 } = move.bench ?? { x0: SEAT_HIP[0] - 18, x1: SEAT_HIP[0] + 26 };
    const top = STAGE.floor - (BENCH_TOP + 3);
    const cx = (x0 + x1) / 2 - STAGE.width / 2;
    box(cx, top, 0, x1 - x0, 6, 34);
    for (const x of [x0 + 8, x1 - 8]) box(x - STAGE.width / 2, (top - 3) / 2, 0, 3, top - 3, 28);
  }
  if (has(move, 'bar')) {
    const c = toWorld(PULL_BAR);
    tube(mesh(CYL, propMat), [c[0], c[1], -38], [c[0], c[1], 38], 1.7, 1.7);
    for (const z of [-38, 38]) tube(mesh(CYL, propMat), [c[0], 0, z], [c[0], c[1] + 6, z], 2, 2);
  }
  for (const l of move.lines ?? []) {
    const a = toWorld([l[0], l[1]]);
    const b = toWorld([l[2], l[3]]);
    const w = l[4] ?? 3;
    const length = len(sub(b, a));
    const vertical = Math.abs(a[0] - b[0]) < 0.5;
    if (vertical && w <= 3 && length > 130) {
      // Un tramo vertical alto y fino es una pared: se pinta como un panel.
      box(a[0], (a[1] + b[1]) / 2, 0, 2, length, 90, softMat);
    } else if (w >= 5) {
      // Un tramo grueso es un tablero (banco inclinado, cajón, respaldo): tiene fondo.
      box((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, 0, length, w, 34, propMat, Math.atan2(b[1] - a[1], b[0] - a[0]));
    } else {
      tube(mesh(CYL, propMat), a, b, w / 2, w / 2);
    }
  }
  for (const d of move.dots ?? []) ball(mesh(BALL, softMat), toWorld([d[0], d[1]]), d[2]);

  // ── Postura de cada instante ───────────────────────────────────────────────
  function pose(p: number) {
    const s = liftPose(move.pose(p), view);
    setBone(lowTorso, s.hip, s.waist);
    setBone(upTorso, s.waist, s.chest);
    setBone(neck, s.chest, s.head);
    ball(head, s.head, 10);
    tube(girdle, s.arms.far.shoulder, s.arms.near.shoulder, 5.5, 5.5);
    tube(pelvis, s.legs.far.hip, s.legs.near.hip, 7, 7);
    if (glutes.length) {
      const backOfHip = frontOf(s.hip, s.waist, view, true);
      const across = norm(sub(s.legs.near.hip, s.legs.far.hip));
      glutes.forEach((g, i) => ball(g, shift(shift(s.hip, backOfHip, 4), len(sub(s.legs.near.hip, s.legs.far.hip)) < 0.01 ? [0, 0, 0] : across, i ? 5.5 : -5.5), 6.6));
    }
    for (const k of ['near', 'far'] as const) {
      const L = limbs[k];
      const a = s.arms[k];
      const g = s.legs[k];
      ball(L.shoulder, a.shoulder, 6.6);
      setBone(L.upperArm, a.shoulder, a.elbow);
      setBone(L.forearm, a.elbow, a.hand);
      ball(L.hand, a.hand, has(move, 'gloves') ? 6.5 : 4.8);
      setBone(L.thigh, g.hip, g.knee);
      setBone(L.shin, g.knee, g.ankle);
      setBone(L.foot, g.ankle, g.toe);
      ball(L.toe, g.toe, 3.4);
    }
    const hands: V3[] = [s.arms.near.hand, s.arms.far.hand];
    if (barbell) {
      const between = sub(hands[0]!, hands[1]!);
      const axis: V3 = len(between) < 1 ? [0, 0, 1] : norm(between);
      const ends = [shift(hands[0]!, axis, 24), shift(hands[1]!, axis, -24)];
      tube(barbell.bar, ends[1]!, ends[0]!, 1.5, 1.5);
      barbell.plates.forEach((pl, i) => tube(pl, shift(ends[i]!, axis, i ? 3.5 : -3.5), ends[i]!, 12.5, 12.5));
    }
    dumbbells.forEach((d, i) => {
      const h = hands[i]!;
      tube(d.bar, [h[0], h[1], h[2] - 7], [h[0], h[1], h[2] + 7], 1.4, 1.4);
      d.heads.forEach((b, j) => ball(b, [h[0], h[1], h[2] + (j ? 7 : -7)], 4.4));
    });
  }

  // ── Cámara ─────────────────────────────────────────────────────────────────
  const bounds = moveBounds(move, view);
  const size = sub(bounds.max, bounds.min);
  const target = v([(bounds.min[0] + bounds.max[0]) / 2, (bounds.min[1] + bounds.max[1]) / 2, 0]);
  const look = new Vector3();
  let zoom = 1;
  const orbit = { azimuth: START_AZIMUTH, elevation: ELEVATION.start };
  let fly: { from: typeof orbit; to: typeof orbit; t0: number } | null = null;
  let zoomFrom = 1;
  function placeCamera() {
    const half = Math.tan((FOV * Math.PI) / 360);
    // Al girar, lo ancho pasa a ser fondo y al revés: se encuadra para el peor caso, así la figura no cambia de tamaño.
    const wide = Math.max(size[0], size[2], 70);
    const distance = Math.max(size[1] / 2 / half, wide / 2 / (half * camera.aspect)) * 1.42 * zoom;
    const ce = Math.cos(orbit.elevation);
    // Se mira un poco por debajo del centro: la figura sube y los botones de vista, que van abajo, no le tapan los pies.
    look.copy(target).y -= distance * half * 0.2;
    camera.position.set(Math.sin(orbit.azimuth) * ce, Math.sin(orbit.elevation), Math.cos(orbit.azimuth) * ce).multiplyScalar(distance).add(look);
    camera.lookAt(look);
  }

  // ── Bucle ──────────────────────────────────────────────────────────────────
  let paused = !!opts.paused;
  let phase = paused ? move.still[1] : 0;
  let last = 0;
  let raf = 0;
  let dirty = true;
  let dragging = false;
  let disposed = false;
  const schedule = () => { if (!raf && !disposed) raf = requestAnimationFrame(tick); };
  function tick(now: number) {
    raf = 0;
    if (disposed) return;
    const dt = last ? Math.min(0.1, (now - last) / 1000) : 0;
    last = now;
    const moving = !paused && !document.hidden;
    if (moving) phase = (phase + dt / move.seconds) % 1;
    if (fly) {
      const t = Math.min(1, (now - fly.t0) / FLY_MS);
      const e = t * t * (3 - 2 * t);
      orbit.azimuth = fly.from.azimuth + (fly.to.azimuth - fly.from.azimuth) * e;
      orbit.elevation = fly.from.elevation + (fly.to.elevation - fly.from.elevation) * e;
      // Una vista fija devuelve también el tamaño de salida.
      zoom = zoomFrom + (1 - zoomFrom) * e;
      if (t >= 1) fly = null;
      dirty = true;
    }
    if (moving || dirty) {
      pose(phase);
      placeCamera();
      renderer.render(scene, camera);
      dirty = false;
    }
    if (moving || fly || dragging) schedule();
    else last = 0;
  }

  function resize() {
    const w = canvas.clientWidth;
    const h = canvas.clientHeight;
    if (!w || !h) return;
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    dirty = true;
    schedule();
  }
  const observer = new ResizeObserver(resize);
  observer.observe(canvas);
  resize();

  // ── Giro y zoom con el dedo o el ratón ─────────────────────────────────────
  // El lienzo se queda con todos los gestos (`touch-action: none`): con `pan-y` el navegador se llevaba como scroll
  // cualquier arrastre que empezara un poco en vertical y el giro con un dedo fallaba. Un dedo gira e inclina; dos
  // dedos acercan o alejan (pellizco); la rueda del ratón también.
  const pointers = new Map<number, { x: number; y: number }>();
  let pinch = 0;
  let moved = false;
  let interacted = false;
  const spread = () => { const [a, b] = [...pointers.values()]; return Math.hypot(a!.x - b!.x, a!.y - b!.y); };
  const zoomBy = (factor: number) => { zoom = Math.min(ZOOM.max, Math.max(ZOOM.min, zoom * factor)); dirty = true; };
  const noteMove = () => {
    if (!moved) { moved = true; opts.onDrag?.(); }
    if (!interacted) { interacted = true; opts.onInteract?.(); }
  };
  const onDown = (e: PointerEvent) => {
    try { canvas.setPointerCapture(e.pointerId); } catch { /* puntero ya liberado */ }
    pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (pointers.size === 1) moved = false;
    if (pointers.size === 2) pinch = spread();
    dragging = true;
    fly = null;
    schedule();
  };
  const onMove = (e: PointerEvent) => {
    const p = pointers.get(e.pointerId);
    if (!p) return;
    const dx = e.clientX - p.x;
    const dy = e.clientY - p.y;
    p.x = e.clientX;
    p.y = e.clientY;
    if (pointers.size >= 2) {
      const next = spread();
      if (next > 4 && pinch > 4) zoomBy(pinch / next);
      pinch = next;
      noteMove();
      return;
    }
    orbit.azimuth -= dx * ROTATE_SPEED;
    orbit.elevation = Math.min(ELEVATION.max, Math.max(ELEVATION.min, orbit.elevation + dy * TILT_SPEED));
    dirty = true;
    if (Math.abs(dx) + Math.abs(dy) > 1) noteMove();
  };
  const onUp = (e: PointerEvent) => {
    if (!pointers.delete(e.pointerId)) return;
    try { canvas.releasePointerCapture(e.pointerId); } catch { /* ya liberado */ }
    pinch = 0;
    dragging = pointers.size > 0;
  };
  const onWheel = (e: WheelEvent) => {
    e.preventDefault();
    zoomBy(Math.exp(Math.max(-80, Math.min(80, e.deltaY)) * 0.0016));
    noteMove();
    schedule();
  };
  // Con dos dedos, que ni el scroll ni el zoom de la página se lleven el gesto.
  const onTouchMove = (e: TouchEvent) => { if (e.cancelable) e.preventDefault(); };
  const onVisible = () => { if (!document.hidden) { last = 0; schedule(); } };
  canvas.addEventListener('pointerdown', onDown);
  canvas.addEventListener('pointermove', onMove);
  canvas.addEventListener('pointerup', onUp);
  canvas.addEventListener('pointercancel', onUp);
  canvas.addEventListener('wheel', onWheel, { passive: false });
  canvas.addEventListener('touchmove', onTouchMove, { passive: false });
  document.addEventListener('visibilitychange', onVisible);

  // «De frente» es mirar a la cara de la figura: de perfil está girada 90° respecto al dibujo; en las otras, es el dibujo.
  const faceAzimuth = view === 'side' ? Math.PI / 2 : 0;
  const PRESETS: Record<MovePreset, { azimuth: number; elevation: number }> = {
    side: { azimuth: faceAzimuth - Math.PI / 2, elevation: 0.06 },
    front: { azimuth: faceAzimuth, elevation: 0.06 },
    // «Arriba» es en picado y a tres cuartos: desde la vertical exacta una figura de pie es solo una cabeza.
    top: { azimuth: faceAzimuth - Math.PI / 4, elevation: 0.95 },
  };

  return {
    setPaused(next) {
      paused = next;
      last = 0;
      schedule();
    },
    setPreset(preset) {
      const to = PRESETS[preset];
      // Por el camino corto: el giro acumulado puede llevar varias vueltas.
      const turns = Math.round((orbit.azimuth - to.azimuth) / (2 * Math.PI));
      fly = { from: { ...orbit }, to: { azimuth: to.azimuth + turns * 2 * Math.PI, elevation: to.elevation }, t0: performance.now() };
      zoomFrom = zoom;
      if (!interacted) { interacted = true; opts.onInteract?.(); }
      schedule();
    },
    getOrbit: () => ({ ...orbit }),
    getZoom: () => zoom,
    seek(p, azimuth, elevation) {
      paused = true;
      fly = null;
      phase = p;
      orbit.azimuth = azimuth;
      orbit.elevation = elevation;
      pose(phase);
      placeCamera();
      renderer.render(scene, camera);
    },
    dispose() {
      disposed = true;
      cancelAnimationFrame(raf);
      observer.disconnect();
      canvas.removeEventListener('pointerdown', onDown);
      canvas.removeEventListener('pointermove', onMove);
      canvas.removeEventListener('pointerup', onUp);
      canvas.removeEventListener('pointercancel', onUp);
      canvas.removeEventListener('wheel', onWheel);
      canvas.removeEventListener('touchmove', onTouchMove);
      document.removeEventListener('visibilitychange', onVisible);
      geometries.forEach((g) => g.dispose());
      materials.forEach((m) => m.dispose());
      renderer.dispose();
      renderer.forceContextLoss();
    },
  };
}
