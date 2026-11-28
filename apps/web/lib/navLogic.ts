// Navegación de la app, en puro: pestañas, secciones de Ajustes y cómo se lee el #hash (incluidos los enlaces
// antiguos #models y #observability, que ahora viven dentro de Ajustes). Sin React ni navegador, para testearlo.

/** Pestañas de la barra. Para añadir una basta una línea aquí y su vista en page.tsx. */
export const TABS = [
  { id: 'chat', label: 'Chat', icon: '💬' },
  { id: 'dashboard', label: 'Hoy', icon: '📊' }, // el id sigue siendo `dashboard`: los enlaces #dashboard no se rompen
  { id: 'exercise', label: 'Ejercicio', icon: '🏋️' },
  { id: 'settings', label: 'Ajustes', icon: '⚙️' },
] as const;
export type TabId = (typeof TABS)[number]['id'];

/** Secciones de Ajustes. Las de `admin` no se enseñan ni se abren sin serlo (la API las niega igualmente). */
export const SETTINGS_SECTIONS = [
  { id: 'profile', label: 'Mi ficha y objetivos', icon: '👤', hint: 'Tus datos, tu objetivo diario y el sugerido.', admin: false },
  { id: 'reminders', label: 'Avisos y app', icon: '🔔', hint: 'Avisos en el móvil, instalar la app y uso sin conexión.', admin: false },
  { id: 'routine', label: 'Mi rutina', icon: '🏋️', hint: 'Qué ejercicio haces cada día de la semana.', admin: false },
  { id: 'meals', label: 'Mis comidas habituales', icon: '⭐', hint: 'Lo que repites: regístralo con un toque.', admin: false },
  { id: 'portions', label: 'Mis raciones habituales', icon: '⚖️', hint: 'Cuánto sueles comer de cada alimento.', admin: false },
  { id: 'models', label: 'Modelos', icon: '🤖', hint: 'Qué modelo usa cada agente y cada juez.', admin: true },
  { id: 'monitor', label: 'Monitor', icon: '🔭', hint: 'Flujo de cada turno, evaluaciones, gasto y logs.', admin: true },
] as const;
export type SettingsSectionId = (typeof SETTINGS_SECTIONS)[number]['id'];

export interface Route {
  tab: TabId;
  /** Solo en Ajustes: la sección abierta, o `null` para la lista. */
  section: SettingsSectionId | null;
}

const LEGACY: Record<string, string> = { models: 'settings/models', observability: 'settings/monitor' };

/** Hash sin `#` y con las rutas antiguas traducidas: `observability/turn/x` → `settings/monitor/turn/x`. */
export function canonicalHash(hash: string): string {
  const path = hash.replace(/^#/, '');
  const [head, ...rest] = path.split('/');
  const moved = LEGACY[head ?? ''];
  return moved ? [moved, ...rest].join('/') : path;
}

/** Enlace al mapa de un turno (Ajustes → Monitor → Flujo). */
export const turnHash = (turnId: string) => `#settings/monitor/turn/${turnId}`;

/** Qué se pinta para un hash. Lo desconocido cae en Chat; una sección de administrador sin serlo, en la lista de Ajustes. */
export function parseRoute(hash: string, isAdmin: boolean): Route {
  const [head, sub] = canonicalHash(hash).split('/');
  const tab = TABS.find((t) => t.id === head)?.id ?? 'chat';
  if (tab !== 'settings') return { tab, section: null };
  const section = SETTINGS_SECTIONS.find((s) => s.id === sub && (!s.admin || isAdmin));
  return { tab, section: section?.id ?? null };
}
