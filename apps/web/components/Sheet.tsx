'use client';
// Panel modal: hoja inferior en el móvil y ventana centrada en escritorio. Atrapa el foco, se cierra con Esc o tocando
// fuera, devuelve el foco a quien lo abrió y lleva cabecera (título, «atrás» opcional, cerrar), cuerpo con scroll y un
// pie fijo para el botón principal. Lo usan «Añadir ejercicio», «Cómo se hace» y «Editar rutina».
import { useEffect, useId, useRef, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { useBackLayer } from '@/lib/nav';

/** Paneles abiertos, el último encima: solo ese responde al teclado. */
const stack: symbol[] = [];

const FOCUSABLE = 'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

/** `tall`: alto mínimo estable en el móvil (~85 % de la pantalla), para que el panel no salte al cargar su contenido. */
export function Sheet({ title, subtitle, onClose, onBack, footer, tall = false, children }: {
  title: string; subtitle?: ReactNode; onClose: () => void; onBack?: () => void; footer?: ReactNode; tall?: boolean; children: ReactNode;
}) {
  const panel = useRef<HTMLDivElement>(null);
  const titleId = useId();

  const close = useRef(onClose);
  close.current = onClose;
  // El «atrás» del móvil cierra el panel; con un paso anterior dentro del panel, primero vuelve a ese paso.
  useBackLayer(true, () => close.current());
  useBackLayer(!!onBack, () => onBack?.());

  useEffect(() => {
    const opener = document.activeElement as HTMLElement | null;
    const el = panel.current;
    (el?.querySelector<HTMLElement>('[data-autofocus]') ?? el)?.focus();
    const id = Symbol('sheet');
    stack.push(id);
    // En el documento y no en el panel: Esc y Tab funcionan aunque el foco se haya quedado fuera (p. ej. en <body>).
    const onKeyDown = (e: KeyboardEvent) => {
      if (stack.at(-1) !== id || !panel.current) return;
      if (e.key === 'Escape') {
        e.preventDefault();
        close.current();
        return;
      }
      if (e.key !== 'Tab') return;
      const items = [...panel.current.querySelectorAll<HTMLElement>(FOCUSABLE)].filter((i) => i.offsetParent !== null);
      if (!items.length) return;
      const first = items[0]!;
      const last = items.at(-1)!;
      const active = document.activeElement;
      const outside = !panel.current.contains(active);
      if (e.shiftKey && (outside || active === first || active === panel.current)) { e.preventDefault(); last.focus(); }
      else if (!e.shiftKey && (outside || active === last)) { e.preventDefault(); first.focus(); }
    };
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('keydown', onKeyDown);
      stack.splice(stack.indexOf(id), 1);
      opener?.focus?.();
    };
  }, []);

  return createPortal(
    <div className="ex-scope fixed inset-0 z-40 flex items-end justify-center md:items-center md:p-6">
      <div className="sheet-scrim absolute inset-0 bg-[var(--scrim)]" onClick={onClose} aria-hidden="true" />
      <div ref={panel} role="dialog" aria-modal="true" aria-labelledby={titleId} tabIndex={-1}
        className={`sheet-panel relative flex max-h-[92dvh] w-full flex-col ${tall ? 'min-h-[85dvh] md:min-h-[min(640px,80dvh)]' : ''} overflow-hidden rounded-t-3xl border border-line bg-page shadow-2xl outline-none md:max-h-[86dvh] md:max-w-[560px] md:rounded-3xl`}>
        <div className="flex flex-none items-center gap-2 border-b border-line bg-surface px-3 py-2">
          {onBack
            ? <button type="button" className="icon-btn" onClick={onBack} aria-label="Volver al paso anterior"><span aria-hidden>‹</span></button>
            : <span className="w-1" />}
          <div className="min-w-0 flex-1">
            <h2 id={titleId} className="truncate text-[16px] font-bold leading-tight">{title}</h2>
            {subtitle && <div className="truncate text-[12.5px] text-ink2">{subtitle}</div>}
          </div>
          <button type="button" className="icon-btn" onClick={onClose} aria-label="Cerrar"><span aria-hidden>×</span></button>
        </div>
        <div className="relative min-h-0 flex-1 overflow-y-auto overscroll-contain px-4 py-3">{children}</div>
        {footer && <div className="flex-none border-t border-line bg-surface px-4 pb-[calc(12px+env(safe-area-inset-bottom))] pt-3">{footer}</div>}
      </div>
    </div>,
    document.body,
  );
}
