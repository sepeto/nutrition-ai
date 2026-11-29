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
import { initNav, navigate } from '@/lib/nav';
import { parseRoute, TABS, type TabId } from '@/lib/navLogic';

/** Las pestañas. En el móvil van abajo, dentro del flujo (nada queda tapado); en escritorio, en la cabecera. */
function TabBar({ tab, go, className }: { tab: TabId; go: (path: string) => void; className: string }) {
  return (
    <nav className={className} aria-label="Pestañas">
      {TABS.map((t) => (
        <button key={t.id} onClick={() => go(t.id)} aria-current={tab === t.id}
          className={`flex flex-col items-center gap-px rounded-[10px] px-3 py-1 text-[11.5px] font-semibold md:flex-row md:gap-1.5 md:px-3.5 md:py-2 md:text-[15px] ${tab === t.id ? 'bg-bubble text-ink' : 'text-ink2'}`}>
          <span className="text-[19px] md:text-base">{t.icon}</span>
          {t.label}
        </button>
      ))}
    </nav>
  );
}

export default function Home() {
  const [hash, setHash] = useState('');
  const me = useMe();
  const isAdmin = !!me?.isAdmin;
  const { tab, section } = parseRoute(hash, isAdmin);
  useLiveRefresh();
  useEffect(installClientLogging, []);
  usePwa();

  // La pestaña vive en el hash: recargar o compartir el enlace conserva dónde estabas. Qué hace «atrás» lo lleva lib/nav.ts.
  useEffect(() => initNav(setHash), []);
  const go = (path: string) => void navigate(path);

  return (
    // Fija y sin desbordar: lo único que se desplaza es el contenido de cada pestaña, nunca la página entera.
    <div className="fixed inset-x-0 top-0 mx-auto flex h-dvh max-w-[1180px] flex-col overflow-clip">
      <header className="flex items-center gap-3 border-b border-line bg-surface px-4 py-2.5">
        <div className="whitespace-nowrap font-bold tracking-tight">🥗 Nutrition AI</div>
        <TabBar tab={tab} go={go} className="ml-4 hidden gap-1 md:flex" />
        <AccountMenu />
      </header>
      <OfflineBanner />
      <main className="relative min-h-0 flex-1">
        {tab === 'chat' && <ChatView />}
        {tab === 'dashboard' && <DashboardView />}
        {tab === 'exercise' && <ExerciseView />}
        {tab === 'settings' && <SettingsView section={section} isAdmin={isAdmin} onNavigate={(s) => go(s ? `settings/${s}` : 'settings')} />}
      </main>
      <TabBar tab={tab} go={go} className="flex flex-none justify-around border-t border-line bg-surface px-2 pb-[calc(6px+env(safe-area-inset-bottom))] pt-1.5 md:hidden" />
      <ToastHost />
    </div>
  );
}
