// Reglas puras de la caja del chat: cuándo se puede enviar, Enter, dictado, formatos de foto, recuperación y SSE.
import { describe, expect, it } from 'vitest';
import type { ChatMessageDTO } from '@nutrition/shared';
import { appendDictation, enterSends, isSupportedPhotoType, parseSseBlock, sendBlocker, turnState, usualChips } from '../lib/chatLogic';

const base = { text: '', photos: [] as { status: 'preparing' | 'ready' }[], pending: false, sending: false, recording: false };

describe('sendBlocker', () => {
  it('foto aún comprimiéndose + texto: no se envía (antes salía el texto solo y la foto se quedaba)', () => {
    expect(sendBlocker({ ...base, text: 'con ketchup', photos: [{ status: 'preparing' }] })).toBe('preparing');
    expect(sendBlocker({ ...base, text: 'con ketchup', photos: [{ status: 'ready' }] })).toBeNull();
  });
  it('doble toque: con el envío en marcha (guardia síncrona) no sale un segundo', () => {
    expect(sendBlocker({ ...base, text: 'hola', sending: true })).toBe('busy');
    expect(sendBlocker({ ...base, text: 'hola', pending: true })).toBe('busy');
  });
  it('no se envía mientras se graba o transcribe', () => {
    expect(sendBlocker({ ...base, text: 'hola', recording: true })).toBe('recording');
  });
  it('vacío no se envía; solo foto sí', () => {
    expect(sendBlocker({ ...base, text: '   ' })).toBe('empty');
    expect(sendBlocker({ ...base, photos: [{ status: 'ready' }] })).toBeNull();
  });
});

describe('usualChips («lo de siempre»)', () => {
  const usual = ['café', 'tostada', 'yogur', 'plátano', 'ensalada', 'pollo'];
  it('con la caja vacía enseña las 5 primeras, en el orden del servidor', () => {
    expect(usualChips(usual, base)).toEqual(usual.slice(0, 5));
    expect(usualChips(usual, base, 3)).toHaveLength(3);
  });
  it('no estorba: fuera al escribir, con fotos, grabando o con un mensaje en curso', () => {
    expect(usualChips(usual, { ...base, text: 'he com' })).toEqual([]);
    expect(usualChips(usual, { ...base, photos: [{ status: 'ready' }] })).toEqual([]);
    expect(usualChips(usual, { ...base, recording: true })).toEqual([]);
    expect(usualChips(usual, { ...base, pending: true })).toEqual([]);
  });
  it('sin habituales (o aún cargando) no se pinta nada', () => {
    expect(usualChips([], base)).toEqual([]);
    expect(usualChips(undefined, base)).toEqual([]);
  });
});

describe('enterSends', () => {
  it('escritorio: Enter envía, Mayús+Enter salta de línea', () => {
    expect(enterSends({ key: 'Enter', shiftKey: false }, false)).toBe(true);
    expect(enterSends({ key: 'Enter', shiftKey: true }, false)).toBe(false);
  });
  it('móvil: Enter es salto de línea; tampoco envía mientras el teclado compone', () => {
    expect(enterSends({ key: 'Enter', shiftKey: false }, true)).toBe(false);
    expect(enterSends({ key: 'Enter', shiftKey: false, isComposing: true }, false)).toBe(false);
    expect(enterSends({ key: 'a', shiftKey: false }, false)).toBe(false);
  });
});

describe('appendDictation', () => {
  it('añade al texto existente con un espacio, no lo sustituye', () => {
    expect(appendDictation('dos huevos', 'y una tostada')).toBe('dos huevos y una tostada');
    expect(appendDictation('dos huevos  ', ' y pan ')).toBe('dos huevos y pan');
    expect(appendDictation('', 'un plátano')).toBe('un plátano');
    expect(appendDictation('algo', '   ')).toBe('algo');
  });
});

describe('isSupportedPhotoType', () => {
  it('JPEG/PNG/WebP sí; HEIC o vacío no (se avisa al adjuntar)', () => {
    expect(isSupportedPhotoType('image/jpeg')).toBe(true);
    expect(isSupportedPhotoType('image/webp')).toBe(true);
    expect(isSupportedPhotoType('image/heic')).toBe(false);
    expect(isSupportedPhotoType('')).toBe(false);
  });
});

const msg = (id: string, role: 'USER' | 'ASSISTANT', text = '', photoUrls: string[] = []) => ({ id, role, text, photoUrls }) as unknown as ChatMessageDTO;

describe('turnState', () => {
  const known = new Set(['a']);
  it('answered / saved / missing', () => {
    expect(turnState([msg('a', 'USER', 'hola')], known, 'hola', false)).toBe('missing');
    expect(turnState([msg('a', 'USER', 'x'), msg('b', 'USER', 'hola')], known, 'hola', false)).toBe('saved');
    expect(turnState([msg('a', 'USER', 'x'), msg('b', 'USER', 'hola'), msg('c', 'ASSISTANT', 'ok')], known, 'hola', false)).toBe('answered');
  });
  it('con foto basta con que el mensaje nuevo traiga fotos', () => {
    expect(turnState([msg('b', 'USER', 'otro', ['/u/1.jpg']), msg('c', 'ASSISTANT')], known, 'texto', true)).toBe('answered');
  });
});

describe('parseSseBlock', () => {
  it('evento bueno → objeto; trozo mal formado o comentario → null (no rompe el bucle)', () => {
    expect(parseSseBlock('data: {"type":"done"}')).toEqual({ type: 'done' });
    expect(parseSseBlock('data: {"type":"sta')).toBeNull();
    expect(parseSseBlock(': ping')).toBeNull();
  });
});
