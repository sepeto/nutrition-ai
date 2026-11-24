'use client';
// Carcasa de la app: cabecera, navegación, cuenta y la pestaña activa. Las pestañas comparten datos vía SWR.
// Modelos y Monitor son de administrador: a un usuario normal no se le muestran (y la API se los niega).
import { useEffect, useState } from 'react';
import { AccountMenu } from '@/components/AccountMenu';
import { ChatView } from '@/components/ChatView';
import { DashboardView } from '@/components/DashboardView';
import { ModelsView } from '@/components/ModelsView';
import { ObservabilityView } from '@/components/ObservabilityView';
import { useLiveRefresh, useMe } from '@/lib/api';
import { installClientLogging } from '@/lib/clientLog';

const TABS = [
  { id: 'chat', label: 'Chat', icon: '💬', admin: false },
  { id: 'dashboard', label: 'Dashboard', icon: '📊', admin: false },
  { id: 'models', label: 'Modelos', icon: '⚙️', admin: true },
  { id: 'observability', label: 'Monitor', icon: '🔭', admin: true },
] as const;
type TabId = (typeof TABS)[number]['id'];

export default function Home() {
  const [tab, setTab] = useState<TabId>('chat');
  const me = useMe();
  const tabs = TABS.filter((t) => !t.admin || me?.isAdmin);
  useLiveRefresh();
  useEffect(installClientLogging, []);

  // La pestaña vive en el hash: recargar o compartir el enlace conserva dónde estabas.
  useEffect(() => {
    const fromHash = () => {
      const id = window.location.hash.slice(1).split('/')[0] as TabId; // #observability/turn/<id> abre el mapa de un turno
      if (TABS.some((t) => t.id === id)) setTab(id);
    };
    fromHash();
    window.addEventListener('hashchange', fromHash);
    return () => window.removeEventListener('hashchange', fromHash);
  }, []);
  const go = (id: TabId) => {
    window.location.hash = id;
    setTab(id);
  };

  return (
    <div className="mx-auto flex h-dvh max-w-[1180px] flex-col">
      <header className="flex items-center gap-3 border-b border-line bg-surface px-4 py-2.5">
        <div className="whitespace-nowrap font-bold tracking-tight">🥗 Nutrition AI</div>
        <nav className="fixed inset-x-0 bottom-0 z-10 flex justify-around border-t border-line bg-surface px-2 pb-[calc(6px+env(safe-area-inset-bottom))] pt-1.5 md:static md:ml-4 md:justify-start md:gap-1 md:border-0 md:p-0">
          {tabs.map((t) => (
            <button key={t.id} onClick={() => go(t.id)} aria-current={tab === t.id}
              className={`flex flex-col items-center gap-px rounded-[10px] px-3.5 py-1 text-[11.5px] font-semibold md:flex-row md:gap-1.5 md:px-3.5 md:py-2 md:text-[15px] ${tab === t.id ? 'bg-bubble text-ink' : 'text-ink2'}`}>
              <span className="text-[19px] md:text-base">{t.icon}</span>
              {t.label}
            </button>
          ))}
        </nav>
        <AccountMenu />
      </header>
      <main className="min-h-0 flex-1 pb-[62px] md:pb-0">
        {tab === 'chat' && <ChatView />}
        {tab === 'dashboard' && <DashboardView />}
        {tab === 'models' && me?.isAdmin && <ModelsView />}
        {tab === 'observability' && me?.isAdmin && <ObservabilityView />}
      </main>
    </div>
  );
}
