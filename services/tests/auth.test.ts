// Contraseñas: el hash se puede verificar, no contiene la contraseña y cada hash lleva su propia sal.
import { describe, expect, it } from 'vitest';
import { hashPassword, validatePassword, verifyPassword } from '../src/auth';

describe('contraseñas', () => {
  it('verifica la buena y rechaza la mala', async () => {
    const h = await hashPassword('mi-clave-segura');
    expect(h.startsWith('scrypt$')).toBe(true);
    expect(h).not.toContain('mi-clave-segura');
    expect(await verifyPassword('mi-clave-segura', h)).toBe(true);
    expect(await verifyPassword('mi-clave-segurA', h)).toBe(false);
  });

  it('la misma contraseña da hashes distintos (sal aleatoria)', async () => {
    expect(await hashPassword('repetida-123')).not.toBe(await hashPassword('repetida-123'));
  });

  it('un hash con otro formato no valida', async () => {
    expect(await verifyPassword('x', 'md5$abc')).toBe(false);
  });

  it('exige al menos 8 caracteres', () => {
    expect(() => validatePassword('corta')).toThrow(RangeError);
    expect(() => validatePassword('suficiente')).not.toThrow();
  });
});
