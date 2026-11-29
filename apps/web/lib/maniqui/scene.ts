// Escena del maniquí articulado, sin React: el cuerpo 3D detallado cortado en piezas rígidas (`pieces.ts`), movido por
// las posturas de los ejercicios (`rig.ts`) y pintado con three sobre un <canvas> que se gira con el dedo. Cumple el
// mismo contrato que el monigote (`move3d/scene.ts`: `MoveSceneOptions` → `MoveScene`), así que `MoveAnimation3D`
// monta uno u otro. Solo para movimientos dibujados de perfil. Materiales estándar: sin los sombreadores del cuerpo 3D.
import {
  BoxGeometry, BufferAttribute, BufferGeometry, Color, CylinderGeometry, DirectionalLight, DoubleSide, GridHelper, Group, HemisphereLight,
  Matrix4, Mesh, MeshStandardMaterial, PerspectiveCamera, Scene, SphereGeometry, SRGBColorSpace, Vector3, WebGLRenderer, type Material,
} from 'three';
import { BENCH_TOP, PULL_BAR, SEAT_HIP, STAGE, type P } from '../moveKit';
import type { MovePreset, MoveScene, MoveSceneOptions } from '../move3d/scene';
import { METERS_PER_UNIT as K, PIECE_IDS, REST, SIDES, buildPieces, type PieceId, type V3 } from './pieces';
import { createRig, handsPlanted, toWorld } from './rig';

const HOLO = { body: '#2f78b8', muscle: '#4a97d6', glow: '#0c2c4c', prop: '#9fc4e6', line: '#62d6ff' } as const;
const FOV = 28;
const ROTATE_SPEED = 0.0085;
const TILT_SPEED = 0.006;
const ELEVATION = { min: -0.12, max: 1.45, start: 0.12 };
const START_AZIMUTH = 0.5;
const FLY_MS = 380;
const ZOOM = { min: 0.5, max: 1.7 };
/** Rótulas: radio de la esfera que tapa el corte de cada articulación (metros). */
const JOINT = { shoulder: 0.06, elbow: 0.045, hip: 0.093, knee: 0.059, ankle: 0.037, neck: 0.064 };

const v3 = (p: V3, sign = 1) => new Vector3(p[0] * sign, p[1], p[2]);

export function createManiquiScene(canvas: HTMLCanvasElement, opts: MoveSceneOptions): MoveScene {
  const { move } = opts;
  const exact = handsPlanted(move);
  const renderer = new WebGLRenderer({ canvas, antialias: true, alpha: true, powerPreference: 'low-power' });
  renderer.setClearColor(0x000000, 0);
  renderer.outputColorSpace = SRGBColorSpace;
  const scene = new Scene();
  const camera = new PerspectiveCamera(FOV, 1, 0.05, 80);
  scene.add(camera);
  scene.add(new HemisphereLight(0xcfeaff, 0x0a1626, 1.25));
  // La luz va con la cámara: la figura queda iluminada desde quien mira, se gire como se gire.
  const key = new DirectionalLight(0xffffff, 1.7);
  key.position.set(-0.5, 0.9, 1);
  camera.add(key);

  const disposables: { dispose(): void }[] = [];
  const keep = <T extends { dispose(): void }>(x: T) => { disposables.push(x); return x; };
  // Dos caras: los cortes dejan ver el interior de la pieza cuando la rótula no los tapa del todo.
  const skin = keep(new MeshStandardMaterial({ color: HOLO.body, emissive: HOLO.glow, roughness: 0.55, side: DoubleSide }));
  const idle = keep(new MeshStandardMaterial({ color: HOLO.muscle, emissive: HOLO.glow, roughness: 0.5, side: DoubleSide }));
  const toneMat = {
    primary: keep(new MeshStandardMaterial({ color: opts.colors.primary, emissive: new Color(opts.colors.primary).multiplyScalar(0.45), roughness: 0.5, side: DoubleSide })),
    secondary: keep(new MeshStandardMaterial({ color: opts.colors.secondary, emissive: new Color(opts.colors.secondary).multiplyScalar(0.3), roughness: 0.5, side: DoubleSide })),
  };
  const propMat = keep(new MeshStandardMaterial({ color: HOLO.prop, roughness: 0.6, transparent: true, opacity: 0.8 }));
  const softMat = keep(new MeshStandardMaterial({ color: HOLO.prop, roughness: 0.6, transparent: true, opacity: 0.3, side: DoubleSide }));

  // ── Piezas: un grupo por hueso con su malla en reposo; cada fotograma solo cambia la matriz del grupo ──────────
  const rig = createRig();
  const groups = Object.fromEntries(PIECE_IDS.map((id) => {
    const g = new Group();
    g.matrixAutoUpdate = false;
    g.matrix = rig.matrices[id];
    scene.add(g);
    return [id, g];
  })) as Record<PieceId, Group>;
  for (const m of buildPieces().meshes) {
    const geometry = keep(new BufferGeometry());
    geometry.setAttribute('position', new BufferAttribute(m.positions, 3));
    geometry.setIndex(new BufferAttribute(m.indices, 1));
    geometry.computeVertexNormals();
    const t = m.muscle ? opts.tone(m.muscle) : null;
    groups[m.piece].add(new Mesh(geometry, !m.muscle ? skin : t ? toneMat[t] : idle));
  }
  const BALL = keep(new SphereGeometry(1, 28, 20));
  const joint = (piece: PieceId, at: Vector3, rx: number, ry = rx, rz = rx) => {
    const m = new Mesh(BALL, skin);
    m.position.copy(at);
    m.scale.set(rx, ry, rz);
    groups[piece].add(m);
  };
  joint('pelvis', v3(REST.waist), 0.15, 0.085, 0.098);
  joint('head', new Vector3(0, 1.5, -0.006), JOINT.neck);
  for (const s of SIDES) {
    joint(`upperArm${s.key}`, v3(REST.shoulder, s.sign), JOINT.shoulder);
    joint(`forearm${s.key}`, v3(REST.elbow, s.sign), JOINT.elbow);
    joint(`thigh${s.key}`, v3(REST.hip, s.sign), JOINT.hip);
    joint(`shin${s.key}`, v3(REST.knee, s.sign), JOINT.knee);
    joint(`foot${s.key}`, v3(REST.ankle, s.sign), JOINT.ankle);
  }

  // ── Atrezo (las mismas piezas que el monigote, en metros) ──────────────────────────────────────────────────────
  const CYL = keep(new CylinderGeometry(1, 1, 1, 24, 1));
  const BOX = keep(new BoxGeometry(1, 1, 1));
  const fixed = (g: BufferGeometry, m: Material) => { const o = new Mesh(g, m); o.matrixAutoUpdate = false; scene.add(o); return o; };
  const tmpX = new Vector3();
  const tmpY = new Vector3();
  const tmpZ = new Vector3();
  /** Cilindro de `a` a `b` con radio `r`. */
  const setRod = (o: Mesh, a: Vector3, b: Vector3, r: number) => {
    const y = tmpY.copy(b).sub(a);
    const length = y.length() || 1e-6;
    y.normalize();
    const x = tmpX.set(0, 0, 1).cross(y);
    if (x.lengthSq() < 1e-8) x.set(1, 0, 0);
    x.normalize();
    const z = tmpZ.crossVectors(x, y);
    o.matrix.makeBasis(x.multiplyScalar(r), y.multiplyScalar(length), z.multiplyScalar(r)).setPosition((a.x + b.x) / 2, (a.y + b.y) / 2, (a.z + b.z) / 2);
  };
  const rod = (a: Vector3, b: Vector3, r: number, m: Material = propMat) => { const o = fixed(CYL, m); setRod(o, a, b, r); return o; };
  const box = (c: Vector3, sx: number, sy: number, sz: number, m: Material = propMat, turn = 0) => {
    fixed(BOX, m).matrix.makeRotationZ(turn).multiply(new Matrix4().makeScale(sx, sy, sz)).setPosition(c);
  };
  const has = (p: string) => (move.props as string[]).includes(p);
  const at = (p: P, z = 0) => toWorld(p).setZ(z);

  const grid = new GridHelper(18, 64, HOLO.line, HOLO.line);
  const gridMat = grid.material as Material;
  gridMat.transparent = true;
  gridMat.opacity = 0.16;
  gridMat.depthWrite = false;
  disposables.push(grid.geometry, gridMat);
  scene.add(grid);
  if (has('mat')) box(new Vector3(0, K, 0), 192 * K, 2 * K, 58 * K, softMat);
  if (has('bench')) {
    const { x0, x1 } = move.bench ?? { x0: SEAT_HIP[0] - 18, x1: SEAT_HIP[0] + 26 };
    const top = (STAGE.floor - (BENCH_TOP + 3)) * K;
    box(new Vector3(((x0 + x1) / 2 - STAGE.width / 2) * K, top, 0), (x1 - x0) * K, 6 * K, 40 * K);
    for (const x of [x0 + 8, x1 - 8]) box(new Vector3((x - STAGE.width / 2) * K, (top - 3 * K) / 2, 0), 3 * K, top - 3 * K, 32 * K);
  }
  if (has('bar')) {
    const c = at(PULL_BAR);
    rod(c.clone().setZ(-0.5), c.clone().setZ(0.5), 0.02);
    for (const z of [-0.5, 0.5]) rod(new Vector3(c.x, 0, z), new Vector3(c.x, c.y + 0.07, z), 0.024);
  }
  for (const l of move.lines ?? []) {
    const a = at([l[0], l[1]]);
    const b = at([l[2], l[3]]);
    const w = (l[4] ?? 3) * K;
    const length = a.distanceTo(b);
    const mid = a.clone().add(b).multiplyScalar(0.5);
    if (Math.abs(a.x - b.x) < 0.006 && w <= 3 * K && length > 130 * K) box(mid, 2 * K, length, 1.1, softMat); // pared
    else if (w >= 5 * K) box(mid, length, w, 0.42, propMat, Math.atan2(b.y - a.y, b.x - a.x)); // tablero
    else rod(a, b, w / 2);
  }
  for (const d of move.dots ?? []) {
    const o = fixed(BALL, softMat);
    o.matrix.makeScale(d[2] * K, d[2] * K, d[2] * K).setPosition(at([d[0], d[1]]));
  }
  // Lo que se lleva en las manos se recoloca en cada fotograma.
  const barbell = has('plate') ? { bar: fixed(CYL, propMat), plates: [fixed(CYL, propMat), fixed(CYL, propMat)] } : null;
  const dumbbells = has('dumbbell') ? [0, 1].map(() => ({ bar: fixed(CYL, propMat), heads: [fixed(CYL, propMat), fixed(CYL, propMat)] })) : [];
  const gloves = has('gloves') ? [fixed(BALL, propMat), fixed(BALL, propMat)] : [];
  const a3 = new Vector3();
  const b3 = new Vector3();
  const c3 = new Vector3();

  function pose(p: number) {
    rig.apply(move.pose(p), exact);
    const [left, right] = rig.palms;
    if (barbell) {
      const axis = c3.copy(left).sub(right);
      if (axis.lengthSq() < 1e-6) axis.set(0, 0, 1);
      axis.normalize();
      a3.copy(left).addScaledVector(axis, 0.3);
      b3.copy(right).addScaledVector(axis, -0.3);
      setRod(barbell.bar, b3, a3, 0.014);
      setRod(barbell.plates[0]!, a3, a3.clone().addScaledVector(axis, 0.04), 0.15);
      setRod(barbell.plates[1]!, b3, b3.clone().addScaledVector(axis, -0.04), 0.15);
    }
    dumbbells.forEach((d, i) => {
      const palm = rig.palms[i]!;
      const out = rig.outs[i]!;
      a3.copy(palm).addScaledVector(out, 0.085);
      b3.copy(palm).addScaledVector(out, -0.085);
      setRod(d.bar, b3, a3, 0.014);
      setRod(d.heads[0]!, a3, a3.clone().addScaledVector(out, 0.05), 0.05);
      setRod(d.heads[1]!, b3, b3.clone().addScaledVector(out, -0.05), 0.05);
    });
    gloves.forEach((g, i) => g.matrix.makeScale(0.075, 0.075, 0.075).setPosition(rig.palms[i]!));
  }

  // ── Cámara: encuadra el ciclo entero ───────────────────────────────────────────────────────────────────────────
  const min = new Vector3(Infinity, 0, Infinity);
  const max = new Vector3(-Infinity, -Infinity, -Infinity);
  for (let i = 0; i < 24; i++) { rig.apply(move.pose(i / 24), exact); for (const q of rig.reach) { min.min(q); max.max(q); } }
  for (const l of move.lines ?? []) for (const q of [at([l[0], l[1]]), at([l[2], l[3]])]) { min.min(q); max.max(q); }
  if (has('bar')) max.max(at(PULL_BAR));
  min.addScalar(-0.14).setY(0);
  max.addScalar(0.14);
  const size = max.clone().sub(min);
  const target = min.clone().add(max).multiplyScalar(0.5).setZ(0);
  const look = new Vector3();
  let zoom = 1;
  const orbit = { azimuth: START_AZIMUTH, elevation: ELEVATION.start };
  let fly: { from: typeof orbit; to: typeof orbit; t0: number } | null = null;
  let zoomFrom = 1;
  function placeCamera() {
    const half = Math.tan((FOV * Math.PI) / 360);
    // Al girar, lo ancho pasa a ser fondo y al revés: se encuadra para el peor caso, así la figura no cambia de tamaño.
    const wide = Math.max(size.x, size.z, 0.8);
    // El selector y la pista van arriba y las vistas abajo: la figura tiene que caber en la franja central (algo más
    // de la mitad del alto), así que a lo alto se deja mucho más margen que a lo ancho.
    const distance = Math.max((size.y / 2 / half) * 1.8, (wide / 2 / (half * camera.aspect)) * 1.25) * zoom;
    const ce = Math.cos(orbit.elevation);
    look.copy(target).y += distance * half * 0.04;
    camera.position.set(Math.sin(orbit.azimuth) * ce, Math.sin(orbit.elevation), Math.cos(orbit.azimuth) * ce).multiplyScalar(distance).add(look);
    camera.lookAt(look);
  }

  // ── Bucle ──────────────────────────────────────────────────────────────────────────────────────────────────────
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
      zoom = zoomFrom + (1 - zoomFrom) * e;
      if (t >= 1) fly = null;
      dirty = true;
    }
    if (moving || dirty) { pose(phase); placeCamera(); renderer.render(scene, camera); dirty = false; }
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

  // ── Giro y zoom con el dedo o el ratón (como el monigote: el lienzo se queda con todos los gestos) ─────────────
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
  const onTouchMove = (e: TouchEvent) => { if (e.cancelable) e.preventDefault(); };
  const onVisible = () => { if (!document.hidden) { last = 0; schedule(); } };
  canvas.addEventListener('pointerdown', onDown);
  canvas.addEventListener('pointermove', onMove);
  canvas.addEventListener('pointerup', onUp);
  canvas.addEventListener('pointercancel', onUp);
  canvas.addEventListener('wheel', onWheel, { passive: false });
  canvas.addEventListener('touchmove', onTouchMove, { passive: false });
  document.addEventListener('visibilitychange', onVisible);

  // La figura mira a +X: «de frente» es mirarla desde ahí.
  const PRESETS: Record<MovePreset, { azimuth: number; elevation: number }> = {
    side: { azimuth: 0, elevation: 0.06 },
    front: { azimuth: Math.PI / 2, elevation: 0.06 },
    top: { azimuth: Math.PI / 4, elevation: 0.95 },
  };

  return {
    setPaused(next) { paused = next; last = 0; schedule(); },
    setPreset(preset) {
      const to = PRESETS[preset];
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
      disposables.forEach((d) => d.dispose());
      renderer.dispose();
      renderer.forceContextLoss();
    },
  };
}
