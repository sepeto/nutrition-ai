// Reglas puras del micrófono: qué micro se abre con un Bluetooth conectado, qué significa soltar el botón
// y qué se le dice al usuario cuando una nota vuelve vacía.
import { describe, expect, it } from 'vitest';
import { emptyNoteMessage, onRelease, pickBuiltInMic, TAP_MS } from '../lib/micLogic';

describe('elección de micrófono', () => {
  const phone = [
    { deviceId: 'default', label: 'Default' },
    { deviceId: 'a', label: 'Speakerphone' },
    { deviceId: 'b', label: 'Headset earpiece' },
  ];
  it('sin Bluetooth vale el micro por defecto', () => {
    expect(pickBuiltInMic(phone)).toBeNull();
  });
  it('con un Bluetooth conectado se abre el micro del teléfono', () => {
    expect(pickBuiltInMic([...phone, { deviceId: 'c', label: 'Bluetooth headset' }])).toBe('a');
    expect(pickBuiltInMic([{ deviceId: 'x', label: 'Galaxy Buds2 Pro' }, { deviceId: 'y', label: 'Micrófono integrado' }])).toBe('y');
  });
  it('antes de dar permiso las etiquetas vienen vacías: no se elige nada', () => {
    expect(pickBuiltInMic([{ deviceId: '', label: '' }, { deviceId: '', label: '' }])).toBeNull();
  });
  it('si solo hay Bluetooth no hay alternativa', () => {
    expect(pickBuiltInMic([{ deviceId: 'default', label: 'Default' }, { deviceId: 'c', label: 'Bluetooth headset' }])).toBeNull();
  });
});

describe('soltar el botón', () => {
  const base = { locked: false, fingerUp: false, started: true, cancelling: false };
  it('un toque corto deja la grabación en marcha, aunque el micro aún no haya arrancado', () => {
    expect(onRelease({ ...base, heldMs: TAP_MS - 1 })).toBe('lock');
    expect(onRelease({ ...base, heldMs: 120, started: false })).toBe('lock');
  });
  it('mantener y soltar termina; si el micro no llegó a arrancar, se avisa en vez de mandar un audio vacío', () => {
    expect(onRelease({ ...base, heldMs: 3000 })).toBe('finish');
    expect(onRelease({ ...base, heldMs: 1500, started: false })).toBe('not-ready');
  });
  it('deslizar para cancelar manda sobre lo demás', () => {
    expect(onRelease({ ...base, heldMs: 3000, cancelling: true })).toBe('cancel');
  });
  it('fijada: el dedo que la fijó no la para; el siguiente toque sí', () => {
    expect(onRelease({ ...base, locked: true, heldMs: 2000 })).toBe('ignore');
    expect(onRelease({ ...base, locked: true, fingerUp: true, heldMs: 9000 })).toBe('finish');
  });
});

describe('nota vacía', () => {
  it('explica el motivo que midió el servidor', () => {
    expect(emptyNoteMessage({ reason: 'unintelligible', narrowband: true })).toMatch(/Bluetooth/);
    expect(emptyNoteMessage({ reason: 'silence' })).toMatch(/Apenas se oye/);
    expect(emptyNoteMessage({ reason: 'unintelligible' })).toMatch(/No he entendido/);
  });
});
