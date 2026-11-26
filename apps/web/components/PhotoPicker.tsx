'use client';
// Botón 📷 del chat: un menú con «Hacer foto» (abre la cámara directamente) y «Galería».
// Por qué dos entradas: en Chrome de Android reciente, `<input accept="image/*" multiple>` abre el selector de fotos
// del sistema, que solo enseña la galería y NO ofrece la cámara (lo reportó un usuario el 26-11-2026). Con
// `capture="environment"` el navegador abre la cámara trasera sin pasar por ese selector.
// Cada apertura deja logs (Monitor → Aplicación, msg «fotos: …») con el dispositivo, para ver qué falla en cada móvil.
import { useEffect, useRef, useState } from 'react';
import { clog, deviceInfo } from '@/lib/clientLog';

type Mode = 'camera' | 'gallery';

export function PhotoPicker({ onFiles, disabled }: { onFiles: (files: FileList) => void; disabled?: boolean }) {
  const cameraRef = useRef<HTMLInputElement>(null);
  const galleryRef = useRef<HTMLInputElement>(null);
  const [open, setOpen] = useState(false);
  /** Selector abierto y aún sin respuesta: si la página vuelve a verse sin ficheros, el usuario canceló o falló. */
  const pending = useRef<{ mode: Mode; at: number } | null>(null);

  useEffect(() => {
    const onBack = () => {
      if (document.visibilityState !== 'visible' || !pending.current) return;
      const p = pending.current;
      // `change` llega justo después de volver; se espera un poco antes de darlo por cancelado.
      setTimeout(() => {
        if (pending.current !== p) return;
        pending.current = null;
        void deviceInfo().then((device) => clog('warn', 'fotos: selector cerrado sin foto', { mode: p.mode, ms: Date.now() - p.at, ...device }));
      }, 1500);
    };
    document.addEventListener('visibilitychange', onBack);
    window.addEventListener('focus', onBack);
    return () => {
      document.removeEventListener('visibilitychange', onBack);
      window.removeEventListener('focus', onBack);
    };
  }, []);

  function launch(mode: Mode) {
    setOpen(false);
    const input = mode === 'camera' ? cameraRef.current : galleryRef.current;
    pending.current = { mode, at: Date.now() };
    void deviceInfo().then((device) => clog('info', 'fotos: selector abierto', { mode, captureSupported: 'capture' in document.createElement('input'), ...device }));
    try {
      input?.click();
    } catch (e) {
      pending.current = null;
      clog('error', 'fotos: no se pudo abrir el selector', { mode, err: e instanceof Error ? e.message : String(e) });
    }
  }

  function picked(mode: Mode, files: FileList | null) {
    const p = pending.current;
    pending.current = null;
    const list = files ? Array.from(files) : [];
    clog(list.length ? 'info' : 'warn', list.length ? 'fotos: recibidas' : 'fotos: selector sin ficheros', {
      mode, count: list.length, ms: p ? Date.now() - p.at : undefined,
      files: list.slice(0, 4).map((f) => ({ type: f.type || '(vacío)', kb: Math.round(f.size / 1024) })),
    });
    if (files && list.length) onFiles(files);
  }

  return (
    <div className="relative flex-none">
      <input ref={cameraRef} type="file" accept="image/*" capture="environment" hidden onChange={(e) => { picked('camera', e.target.files); e.target.value = ''; }} />
      <input ref={galleryRef} type="file" accept="image/*" multiple hidden onChange={(e) => { picked('gallery', e.target.files); e.target.value = ''; }} />
      <button
        type="button"
        disabled={disabled}
        className="grid h-11 w-11 place-items-center rounded-full border border-line bg-surface text-[19px] disabled:opacity-50"
        onClick={() => setOpen((o) => !o)}
        aria-label="Adjuntar foto"
        aria-expanded={open}
      >
        📷
      </button>
      {open && (
        <>
          <button type="button" aria-label="Cerrar" className="fixed inset-0 z-10 cursor-default" onClick={() => setOpen(false)} />
          <div role="menu" className="absolute bottom-13 left-0 z-20 w-44 overflow-hidden rounded-2xl border border-line bg-surface shadow-lg">
            <button type="button" role="menuitem" className="flex w-full items-center gap-2.5 px-4 py-3 text-left text-[15px] hover:bg-page" onClick={() => launch('camera')}>
              <span aria-hidden>📸</span> Hacer foto
            </button>
            <button type="button" role="menuitem" className="flex w-full items-center gap-2.5 border-t border-line px-4 py-3 text-left text-[15px] hover:bg-page" onClick={() => launch('gallery')}>
              <span aria-hidden>🖼️</span> Galería
            </button>
          </div>
        </>
      )}
    </div>
  );
}
