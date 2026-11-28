'use client';
// Carcasa de la app: cabecera, navegación, cuenta y la pestaña activa (Chat · Hoy · Ejercicio · Ajustes). Las pestañas comparten
// datos vía SWR. Modelos y Monitor viven en Ajustes y son de administrador: a un usuario normal no se le muestran
// (y la API se los niega). Qué pestaña y qué sección se ven lo decide el hash (lib/navLogic.ts).
import { useEffect, useState } from 'react';
import { AccountMenu } from '@/components/AccountMenu';
import { ChatView } from '@/components/ChatView';
import { DashboardView } from '@/components/DashboardView';
import { ExerciseView } from '@/components/ExerciseView';
import { OfflineBanner, usePwa } from '@/components/PwaSetup';
import { SettingsView } from '@/components/SettingsView';
import { ToastHost } from '@/components/Toast';
import { useLiveRefresh, useMe } from '@/lib/api';
import { installClientLogging } from '@/lib/clientLog';
import { canonicalHash, parseRoute, TABS } from '@/lib/navLogic';

export default function Home() {
  const [hash, setHash] = useState('');
  const me = useMe();
  const isAdmin = !!me?.isAdmin;
  const { tab, section } = parseRoute(hash, isAdmin);
  useLiveRefresh();
  useEffect(installClientLogging, []);
  usePwa();

  // La pestaña vive en el hash: recargar o compartir el enlace conserva dónde estabas.
  useEffect(() => {
    const fromHash = () => {
      const raw = window.location.hash.slice(1);
      const path = canonicalHash(raw);
      // Enlaces antiguos (#models, #observability/turn/<id>): se reescriben a su sitio en Ajustes sin añadir historial.
      if (path !== raw) history.replaceState(null, '', `#${path}`);
      setHash(path);
    };
    fromHash();
    window.addEventListener('hashchange', fromHash);
    return () => window.removeEventListener('hashchange', fromHash);
  }, []);
  const go = (path: string) => {
    window.location.hash = path;
    setHash(path);
  };

  return (
    <div className="mx-auto flex h-dvh max-w-[1180px] flex-col">
      <header className="flex items-center gap-3 border-b border-line bg-surface px-4 py-2.5">
        <div className="whitespace-nowrap font-bold tracking-tight">🥗 Nutrition AI</div>
        <nav className="fixed inset-x-0 bottom-0 z-10 flex justify-around border-t border-line bg-surface px-2 pb-[calc(6px+env(safe-area-inset-bottom))] pt-1.5 md:static md:ml-4 md:justify-start md:gap-1 md:border-0 md:p-0">
          {TABS.map((t) => (
            <button key={t.id} onClick={() => go(t.id)} aria-current={tab === t.id}
              className={`flex flex-col items-center gap-px rounded-[10px] px-3 py-1 text-[11.5px] font-semibold md:flex-row md:gap-1.5 md:px-3.5 md:py-2 md:text-[15px] ${tab === t.id ? 'bg-bubble text-ink' : 'text-ink2'}`}>
              <span className="text-[19px] md:text-base">{t.icon}</span>
              {t.label}
            </button>
          ))}
        </nav>
        <AccountMenu />
      </header>
      <OfflineBanner />
      <main className="min-h-0 flex-1 pb-[62px] md:pb-0">
        {tab === 'chat' && <ChatView />}
        {tab === 'dashboard' && <DashboardView />}
        {tab === 'exercise' && <ExerciseView />}
        {tab === 'settings' && <SettingsView section={section} isAdmin={isAdmin} onNavigate={(s) => go(s ? `settings/${s}` : 'settings')} />}
      </main>
      <ToastHost />
    </div>
  );
}
