'use client';
// Menú de cuenta de la cabecera: quién ha entrado, cambiar la contraseña y cerrar sesión.
import { useState, type FormEvent } from 'react';
import { logout, send, useMe } from '@/lib/api';

export function AccountMenu() {
  const me = useMe();
  const [open, setOpen] = useState(false);
  const [changing, setChanging] = useState(false);
  const [current, setCurrent] = useState('');
  const [next, setNext] = useState('');
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  if (!me) return null;

  async function change(e: FormEvent) {
    e.preventDefault();
    setMsg(null);
    try {
      await send('POST', '/api/auth/password', { current, next });
      setMsg({ ok: true, text: 'Contraseña cambiada. Las otras sesiones se han cerrado.' });
      setCurrent('');
      setNext('');
      setChanging(false);
    } catch (err) {
      setMsg({ ok: false, text: err instanceof Error ? err.message : 'No se pudo cambiar' });
    }
  }

  return (
    <div className="relative ml-auto">
      <button onClick={() => setOpen((o) => !o)} aria-expanded={open} title={me.email ?? me.name}
        className="flex h-8 w-8 items-center justify-center rounded-full bg-bubble text-[13px] font-bold text-ink">
        {me.name.slice(0, 1).toUpperCase()}
      </button>
      {open && (
        <div className="card absolute right-0 top-10 z-20 flex w-[280px] flex-col gap-2.5 shadow-lg">
          <div>
            <div className="card-title">{me.name}{me.isAdmin && <span className="chip ml-1.5">admin</span>}</div>
            <div className="text-[12.5px] text-muted">{me.email}</div>
          </div>
          {changing ? (
            <form onSubmit={change} className="flex flex-col gap-2">
              {/* El campo username oculto ayuda al gestor de contraseñas a saber de qué cuenta es la nueva. */}
              <input type="hidden" name="username" autoComplete="username" value={me.email ?? ''} />
              <input className="field" type="password" placeholder="Contraseña actual" autoComplete="current-password" required value={current} onChange={(e) => setCurrent(e.target.value)} />
              <input className="field" type="password" placeholder="Nueva (mín. 8 caracteres)" autoComplete="new-password" minLength={8} required value={next} onChange={(e) => setNext(e.target.value)} />
              <div className="flex gap-2">
                <button type="submit" className="btn btn-primary">Guardar</button>
                <button type="button" className="btn" onClick={() => setChanging(false)}>Cancelar</button>
              </div>
            </form>
          ) : (
            <button className="btn text-left" onClick={() => { setChanging(true); setMsg(null); }}>Cambiar contraseña</button>
          )}
          {msg && <div className={`text-[12.5px] ${msg.ok ? 'text-good' : 'text-crit'}`}>{msg.text}</div>}
          <button className="btn text-left" onClick={() => void logout()}>Cerrar sesión</button>
        </div>
      )}
    </div>
  );
}
