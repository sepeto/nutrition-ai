'use client';
// Pantalla de entrada: email y contraseña. No hay registro: las cuentas las crea el administrador por consola.
// Los atributos autocomplete permiten que el navegador (y el gestor de contraseñas del móvil) guarde y rellene la contraseña.
import { useState, type FormEvent } from 'react';

export default function LoginPage() {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const res = await fetch('/api/auth/login', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ email, password }) });
      if (!res.ok) {
        setError(((await res.json().catch(() => ({}))) as { error?: string }).error ?? `Error ${res.status}`);
        return;
      }
      // Solo rutas internas: un ?next=https://otro-sitio no debe sacarte de la app.
      const next = new URLSearchParams(window.location.search).get('next');
      window.location.href = next && next.startsWith('/') && !next.startsWith('//') ? next : '/';
    } catch {
      setError('No hay conexión con el servidor');
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="flex min-h-dvh items-center justify-center px-4">
      <form onSubmit={submit} className="card flex w-full max-w-[360px] flex-col gap-3 p-5">
        <div>
          <div className="text-lg font-bold tracking-tight">🥗 Nutrition AI</div>
          <div className="text-[13px] text-muted">Entra con tu cuenta</div>
        </div>
        <label className="flex flex-col gap-1 text-[13px] font-semibold text-ink2">
          Email
          <input className="field text-[15px] font-normal text-ink" type="email" name="email" autoComplete="username" inputMode="email" required autoFocus
            value={email} onChange={(e) => setEmail(e.target.value)} />
        </label>
        <label className="flex flex-col gap-1 text-[13px] font-semibold text-ink2">
          Contraseña
          <input className="field text-[15px] font-normal text-ink" type="password" name="password" autoComplete="current-password" required
            value={password} onChange={(e) => setPassword(e.target.value)} />
        </label>
        {error && <div role="alert" className="text-[13px] text-crit">{error}</div>}
        <button type="submit" className="btn btn-primary py-2" disabled={busy}>{busy ? 'Entrando…' : 'Entrar'}</button>
        <div className="text-[12px] text-muted">¿Sin cuenta o sin contraseña? Pídesela al administrador.</div>
      </form>
    </div>
  );
}
