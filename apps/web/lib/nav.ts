'use client';
// Navegación con el historial del navegador: pestañas y secciones (lib/navLogic.ts decide apilar, sustituir o volver)
// y las «capas» que se abren encima de una pantalla (paneles, músculo tocado). Cada capa abierta es una entrada del
// historial con la misma URL: el botón «atrás» del móvil cierra la de arriba en vez de cambiar de pestaña.
// El estado va en `history.state.nai` (junto al de Next, que se conserva): { trail, layer }.
import { useEffect, useRef } from 'react';
import { planNavigation, routePath } from './navLogic';

interface NavState { trail: string[]; layer: number }

const layers: Array<{ close: () => void }> = [];
let last: { path: string; trail: string[] } | null = null;
let busy = false;
let timer: ReturnType<typeof setTimeout> | null = null;

const currentPath = () => routePath(window.location.hash);
const readState = (): NavState | null => {
  const s = (history.state as { nai?: NavState } | null)?.nai;
  return s && Array.isArray(s.trail) ? { trail: s.trail, layer: s.layer ?? 0 } : null;
};
const withState = (nai: NavState) => ({ ...(history.state as object | null), nai });

/** Iguala el historial a las capas abiertas: una entrada por capa; las que sobran se retroceden. */
function reconcile() {
  timer = null;
  if (busy) return;
  const st = readState();
  if (!st) return;
  if (layers.length > st.layer) {
    for (let n = st.layer + 1; n <= layers.length; n++) history.pushState(withState({ trail: st.trail, layer: n }), '');
  } else if (layers.length < st.layer) {
    history.go(layers.length - st.layer);
  }
}
// Aplazado: cerrar un panel y abrir otro en el mismo gesto (o el doble montaje de React en desarrollo) no toca el historial.
const schedule = () => { timer ??= setTimeout(reconcile, 0); };

/** Tras moverse por el historial (atrás, adelante, enlace `#…`): cierra las capas que ya no tocan y anota dónde se está. */
function sync() {
  let st = readState();
  if (!st) {
    // Entrada que no creó la app (primera carga o un enlace `<a href="#…">`): se le pone su rastro.
    st = { trail: last && last.path !== currentPath() ? [...last.trail, last.path] : [], layer: 0 };
    history.replaceState(withState(st), '');
  }
  while (layers.length > st.layer) layers.pop()!.close();
  if (layers.length < st.layer) schedule();
  last = { path: currentPath(), trail: st.trail };
}

const settled = () => new Promise<void>((resolve) => {
  const done = () => { window.removeEventListener('popstate', done); clearTimeout(fallback); resolve(); };
  const fallback = setTimeout(done, 500);
  window.addEventListener('popstate', done);
});

/** Engancha la navegación. `onRoute` recibe la ruta (hash sin `#`) cada vez que cambia. Devuelve cómo desengancharla. */
export function initNav(onRoute: (path: string) => void): () => void {
  const onMove = () => {
    // Enlaces antiguos (#models, #observability/turn/<id>): se reescriben a su sitio en Ajustes sin añadir historial.
    const raw = window.location.hash.slice(1);
    if (raw && routePath(raw) !== raw) history.replaceState(history.state, '', `#${routePath(raw)}`);
    sync();
    onRoute(window.location.hash.slice(1));
  };
  onMove();
  window.addEventListener('popstate', onMove);
  window.addEventListener('hashchange', onMove);
  window.addEventListener('nai:route', onMove);
  return () => {
    window.removeEventListener('popstate', onMove);
    window.removeEventListener('hashchange', onMove);
    window.removeEventListener('nai:route', onMove);
  };
}

/** Ir a una pestaña o sección (`chat`, `settings/profile`…). Cierra antes las capas abiertas. */
export async function navigate(target: string): Promise<void> {
  if (busy) return;
  const st = readState() ?? { trail: [], layer: 0 };
  const plan = planNavigation(currentPath(), target, st.trail);
  if (plan.back === 0 && !plan.write) return;
  busy = true;
  try {
    while (layers.length) layers.pop()!.close();
    const back = st.layer + plan.back;
    if (back > 0) {
      history.go(-back);
      await settled();
    }
    if (plan.write) {
      const state = withState({ trail: plan.write.trail, layer: 0 });
      if (plan.write.mode === 'push') history.pushState(state, '', `#${plan.write.path}`);
      else history.replaceState(state, '', `#${plan.write.path}`);
    }
  } finally {
    busy = false;
  }
  window.dispatchEvent(new Event('nai:route'));
}

/**
 * Mientras `active`, lo que se ve cuenta como un paso: el «atrás» del navegador o del móvil llama a `onBack`
 * (cerrar el panel, soltar el músculo) en vez de salir de la pantalla. Cerrarlo a mano retira su entrada del historial.
 */
export function useBackLayer(active: boolean, onBack: () => void): void {
  const cb = useRef(onBack);
  cb.current = onBack;
  useEffect(() => {
    if (!active) return;
    const layer = { close: () => cb.current() };
    layers.push(layer);
    schedule();
    return () => {
      const i = layers.indexOf(layer);
      if (i < 0) return; // ya lo cerró el «atrás»
      layers.splice(i, 1);
      schedule();
    };
  }, [active]);
}
