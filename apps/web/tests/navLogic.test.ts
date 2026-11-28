// Navegación por hash: pestañas, secciones de Ajustes, permisos de administrador y enlaces antiguos.
import { describe, expect, it } from 'vitest';
import { canonicalHash, parseRoute, TABS, turnHash } from '../lib/navLogic';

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
