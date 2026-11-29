// Navegación por hash: pestañas, secciones de Ajustes, permisos de administrador y enlaces antiguos.
import { describe, expect, it } from 'vitest';
import { canonicalHash, parseRoute, planNavigation, routePath, TABS, turnHash } from '../lib/navLogic';

describe('parseRoute', () => {
  it('pestañas: Chat · Hoy · Ejercicio · Ajustes; «Hoy» conserva el id dashboard', () => {
    expect(TABS.map((t) => t.label)).toEqual(['Chat', 'Hoy', 'Ejercicio', 'Ajustes']);
    expect(parseRoute('#exercise', false)).toEqual({ tab: 'exercise', section: null });
    expect(parseRoute('#dashboard', false)).toEqual({ tab: 'dashboard', section: null });
    expect(parseRoute('', false)).toEqual({ tab: 'chat', section: null });
    expect(parseRoute('#no-existe', true)).toEqual({ tab: 'chat', section: null });
  });

  it('Ajustes: lista y secciones de un nivel', () => {
    expect(parseRoute('#settings', false)).toEqual({ tab: 'settings', section: null });
    expect(parseRoute('#settings/profile', false)).toEqual({ tab: 'settings', section: 'profile' });
    expect(parseRoute('settings/meals', false).section).toBe('meals');
    expect(parseRoute('#settings/portions', false).section).toBe('portions');
    expect(parseRoute('#settings/reminders', false).section).toBe('reminders');
    expect(parseRoute('#settings/routine', false).section).toBe('routine');
    expect(parseRoute('#settings/otra', true).section).toBeNull();
  });

  it('Modelos y Monitor solo se abren siendo administrador', () => {
    expect(parseRoute('#settings/models', true).section).toBe('models');
    expect(parseRoute('#settings/monitor/turn/abc', true).section).toBe('monitor');
    expect(parseRoute('#settings/models', false)).toEqual({ tab: 'settings', section: null });
    expect(parseRoute('#observability/turn/abc', false)).toEqual({ tab: 'settings', section: null });
  });

  it('los enlaces antiguos llevan a su sección de Ajustes, conservando el turno', () => {
    expect(canonicalHash('#models')).toBe('settings/models');
    expect(canonicalHash('#observability')).toBe('settings/monitor');
    expect(canonicalHash('#observability/turn/abc123')).toBe('settings/monitor/turn/abc123');
    expect(canonicalHash('#chat')).toBe('chat');
    expect(parseRoute('#models', true)).toEqual({ tab: 'settings', section: 'models' });
    expect(parseRoute('#observability/turn/abc123', true)).toEqual({ tab: 'settings', section: 'monitor' });
  });

  it('el enlace al mapa de un turno lo sigue encontrando TurnMapView (busca «turn/<id>»)', () => {
    expect(turnHash('abc123')).toBe('#settings/monitor/turn/abc123');
    expect(turnHash('abc123').match(/turn\/([^/?#]+)/)?.[1]).toBe('abc123');
  });
});

describe('planNavigation: qué hace el historial al ir a un sitio', () => {
  it('el hash vacío es Chat', () => {
    expect(routePath('')).toBe('chat');
    expect(routePath('#models')).toBe('settings/models');
  });

  it('de Chat a una pestaña se apila: «atrás» vuelve a Chat', () => {
    expect(planNavigation('chat', 'exercise', [])).toEqual({ back: 0, write: { mode: 'push', path: 'exercise', trail: ['chat'] } });
  });

  it('entre pestañas que no son Chat se sustituye: «atrás» no las recorre una a una', () => {
    expect(planNavigation('exercise', 'dashboard', ['chat'])).toEqual({ back: 0, write: { mode: 'replace', path: 'dashboard', trail: ['chat'] } });
  });

  it('ir a Chat teniéndolo debajo es retroceder, no apilar otro Chat', () => {
    expect(planNavigation('dashboard', 'chat', ['chat'])).toEqual({ back: 1, write: null });
    expect(planNavigation('settings/profile', 'chat', ['chat', 'settings'])).toEqual({ back: 2, write: null });
  });

  it('abrir una sección de Ajustes apila y «‹ Ajustes» retrocede a la lista', () => {
    expect(planNavigation('settings', 'settings/profile', ['chat'])).toEqual({ back: 0, write: { mode: 'push', path: 'settings/profile', trail: ['chat', 'settings'] } });
    expect(planNavigation('settings/profile', 'settings', ['chat', 'settings'])).toEqual({ back: 1, write: null });
  });

  it('desde una sección a otra pestaña: sale de la sección y sustituye', () => {
    expect(planNavigation('settings/routine', 'dashboard', ['chat', 'settings'])).toEqual({ back: 1, write: { mode: 'replace', path: 'dashboard', trail: ['chat'] } });
  });

  it('abierta directamente en una sección (sin nada debajo), «‹ Ajustes» sustituye', () => {
    expect(planNavigation('settings/profile', 'settings', [])).toEqual({ back: 0, write: { mode: 'replace', path: 'settings', trail: [] } });
    expect(planNavigation('exercise', 'chat', [])).toEqual({ back: 0, write: { mode: 'replace', path: 'chat', trail: [] } });
  });

  it('ir a donde ya se está no hace nada', () => {
    expect(planNavigation('exercise', 'exercise', ['chat'])).toEqual({ back: 0, write: null });
  });
});
