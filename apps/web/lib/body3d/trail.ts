// Estela del cuerpo 3D: al elegir un músculo, una flecha de luz sale de él y baja en curva hasta la pastilla
// «Ejercicios de…», dejando partículas, y al llegar estalla. Dice sin palabras que lo que se carga está debajo.
// Se pinta en un <canvas> 2D encima del visor (no toca la escena de three). La geometría es pura y tiene tests.

export type Pt = { x: number; y: number };

/** Cuánto dura el vuelo de la flecha y cuánto tardan en apagarse las últimas partículas. */
export const TRAIL_MS = { flight: 880, fade: 900 };

/** Punto de una curva cuadrática (origen, control, destino) en `t` de 0 a 1. */
export const curveAt = (a: Pt, c: Pt, b: Pt, t: number): Pt => {
  const u = 1 - t;
  return { x: u * u * a.x + 2 * u * t * c.x + t * t * b.x, y: u * u * a.y + 2 * u * t * c.y + t * t * b.y };
};

/**
 * Punto de control de la curva: en la vertical del destino y a un tercio de la bajada. Así la flecha sale del músculo
 * yendo hacia el centro y acaba cayendo en vertical sobre la pastilla (una caída, no una diagonal).
 */
export function controlOf(from: Pt, to: Pt): Pt {
  return { x: to.x, y: from.y + (to.y - from.y) * 0.35 };
}

/** Arranca despacio y cae acelerando, como algo que se suelta. */
export const fall = (t: number) => t * t * (1.6 - 0.6 * t);

interface Spark { x: number; y: number; vx: number; vy: number; born: number; life: number; size: number; white: boolean }

/**
 * Lanza la estela sobre `canvas` (que cubre el visor). `origin` da en cada fotograma dónde está el músculo, en
 * coordenadas del visor (la cámara aún está volando hacia él), y `target` es el centro de la pastilla. `onLand`
 * avisa al llegar. Solo cian y blanco: el rojo del visor ya significa «intenso». Devuelve cómo cancelarla.
 */
export function runTrail(canvas: HTMLCanvasElement, origin: () => Pt | null, target: Pt, onLand?: () => void): () => void {
  const ctx = canvas.getContext('2d');
  const first = origin();
  if (!ctx || !first) { onLand?.(); return () => undefined; }
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  const w = canvas.clientWidth;
  const h = canvas.clientHeight;
  canvas.width = Math.round(w * dpr);
  canvas.height = Math.round(h * dpr);
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

  // Por debajo de la pastilla están los botones del visor: ahí no se pinta nada.
  const floor = target.y + 20;
  const sparks: Spark[] = [];
  const COOL = '98, 214, 255';
  const spark = (p: Pt, now: number, speed: number, spread: number, dir = Math.random() * Math.PI * 2, life = 380 + Math.random() * 420) => {
    const a = dir + (Math.random() - 0.5) * spread;
    const v = speed * (0.35 + Math.random() * 0.65);
    sparks.push({ x: p.x, y: p.y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, born: now, life, size: 1 + Math.random() * 2.2, white: Math.random() < 0.3 });
  };

  let raf = 0;
  let start = 0;
  let last = 0;
  let landed = false;
  let from = first;
  const tick = (now: number) => {
    if (!start) { start = now; last = now; }
    const dt = Math.min(40, now - last);
    last = now;
    const t = Math.min(1, (now - start) / TRAIL_MS.flight);
    from = origin() ?? from;
    const ctrl = controlOf(from, target);
    const e = fall(t);
    const head = curveAt(from, ctrl, target, e);
    const before = curveAt(from, ctrl, target, Math.max(0, e - 0.02));
    const angle = Math.atan2(head.y - before.y, head.x - before.x);

    ctx.clearRect(0, 0, w, h);
    ctx.globalCompositeOperation = 'lighter';

    if (t < 1) {
      // Chispas que se quedan atrás, abiertas en abanico contra el sentido de la marcha.
      for (let i = 0; i < 5; i++) spark(head, now, 0.11, 2.1, angle + Math.PI);
      // Latido en el músculo de salida.
      const pulse = (now - start) / 420;
      ctx.strokeStyle = `rgba(${COOL}, ${Math.max(0, 0.7 - pulse * 0.7)})`;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(from.x, from.y, 8 + pulse * 22, 0, Math.PI * 2);
      ctx.stroke();
      // Cola de luz: el tramo recién recorrido, de transparente a brillante.
      const tail = 0.5;
      const N = 22;
      ctx.lineCap = 'round';
      ctx.shadowColor = `rgba(${COOL}, 0.9)`;
      ctx.shadowBlur = 10;
      for (let i = 0; i < N; i++) {
        const a = curveAt(from, ctrl, target, Math.max(0, e - tail * (1 - i / N)));
        const b = curveAt(from, ctrl, target, Math.max(0, e - tail * (1 - (i + 1) / N)));
        ctx.strokeStyle = `rgba(${COOL}, ${(i / N) * 0.9})`;
        ctx.lineWidth = 1.5 + (i / N) * 6;
        ctx.beginPath();
        ctx.moveTo(a.x, a.y);
        ctx.lineTo(b.x, b.y);
        ctx.stroke();
      }
      ctx.shadowBlur = 0;
      // Dos galones más tenues siguen a la punta: dan sensación de dirección aunque se mire un instante.
      for (const [back, alpha] of [[0.1, 0.55], [0.2, 0.3]] as const) {
        if (e <= back) continue;
        const p = curveAt(from, ctrl, target, e - back);
        const q = curveAt(from, ctrl, target, e - back - 0.02);
        ctx.save();
        ctx.translate(p.x, p.y);
        ctx.rotate(Math.atan2(p.y - q.y, p.x - q.x));
        ctx.strokeStyle = `rgba(242, 251, 255, ${alpha})`;
        ctx.lineWidth = 3;
        ctx.lineJoin = 'round';
        ctx.beginPath();
        ctx.moveTo(-7, -8);
        ctx.lineTo(3, 0);
        ctx.lineTo(-7, 8);
        ctx.stroke();
        ctx.restore();
      }
      // La punta de flecha, con su resplandor.
      ctx.save();
      ctx.translate(head.x, head.y);
      ctx.rotate(angle);
      ctx.shadowColor = `rgba(${COOL}, 0.95)`;
      ctx.shadowBlur = 20;
      ctx.fillStyle = '#dff6ff';
      ctx.beginPath();
      ctx.moveTo(11, 0);
      ctx.lineTo(-6.5, -7.5);
      ctx.lineTo(-2.5, 0);
      ctx.lineTo(-6.5, 7.5);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
    } else if (!landed) {
      landed = true;
      // Estallido corto: sale del contorno de la pastilla hacia fuera y hacia arriba, sin cruzarle el texto.
      for (let i = 0; i < 26; i++) {
        const a = Math.PI + Math.random() * Math.PI;
        spark({ x: target.x + Math.cos(a) * 62, y: target.y + Math.sin(a) * 17 }, now, 0.16, 0.5, a, 200 + Math.random() * 150);
      }
      onLand?.();
    }

    // Partículas: frenan, caen un poco y se apagan.
    for (let i = sparks.length - 1; i >= 0; i--) {
      const s = sparks[i]!;
      const age = (now - s.born) / s.life;
      if (age >= 1) { sparks.splice(i, 1); continue; }
      s.x += s.vx * dt;
      s.y += s.vy * dt;
      s.vx *= 0.94;
      s.vy = s.vy * 0.94 + 0.00035 * dt;
      const alpha = (1 - age) * (1 - age);
      if (s.y > floor) continue;
      ctx.fillStyle = `rgba(${s.white ? '223, 246, 255' : COOL}, ${alpha * 0.85})`;
      ctx.beginPath();
      ctx.arc(s.x, s.y, s.size * (1 - age * 0.5), 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalCompositeOperation = 'source-over';

    if (t < 1 || sparks.length > 0) raf = requestAnimationFrame(tick);
    else ctx.clearRect(0, 0, w, h);
  };
  raf = requestAnimationFrame(tick);
  return () => {
    cancelAnimationFrame(raf);
    ctx.clearRect(0, 0, w, h);
  };
}
