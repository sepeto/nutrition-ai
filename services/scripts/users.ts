// Gestión de usuarios por consola (no hay registro abierto en la web). Uso:
//   npm run user -- lista
//   npm run user -- crear --email ana@x.com --nombre Ana [--admin] [--password XXXXXXXX]
//   npm run user -- password <email|id> [--password XXXXXXXX]     (sin --password genera una y la muestra)
//   npm run user -- email <email|id> <email-nuevo>
//   npm run user -- admin <email|id> si|no
//   npm run user -- cerrar-sesiones <email|id>
// En el servidor: `docker compose exec api npm run user -- lista` (ver infrastructure/CLAUDE.md).
import { randomBytes } from 'node:crypto';
import { prisma } from '@nutrition/database';
import { auth } from '../src/index';

const [cmd, ...rest] = process.argv.slice(2);
const flags: Record<string, string | true> = {};
const pos: string[] = [];
for (let i = 0; i < rest.length; i++) {
  const a = rest[i]!;
  if (a.startsWith('--')) {
    const next = rest[i + 1];
    if (next && !next.startsWith('--')) (flags[a.slice(2)] = next), i++;
    else flags[a.slice(2)] = true;
  } else pos.push(a);
}
const flag = (k: string) => (typeof flags[k] === 'string' ? (flags[k] as string) : undefined);
const generated = () => randomBytes(12).toString('base64url'); // 16 caracteres

async function must(idOrEmail: string | undefined) {
  if (!idOrEmail) throw new Error('Falta el email o id del usuario');
  const u = await auth.findUser(idOrEmail);
  if (!u) throw new Error(`No existe el usuario ${idOrEmail}`);
  return u;
}

async function main() {
  switch (cmd) {
    case 'lista': {
      const rows = await auth.listUsers();
      console.table(rows.map((u) => ({ id: u.id, nombre: u.name, email: u.email ?? '—', admin: u.isAdmin ? 'sí' : '', contraseña: u.hasPassword ? 'sí' : 'NO', comidas: u.meals, sesiones: u.sessions })));
      if (rows.some((u) => !u.hasPassword)) console.log('Los usuarios sin contraseña no pueden entrar: `npm run user -- password <id>` (y `email` si no tienen).');
      return;
    }
    case 'crear': {
      const email = flag('email');
      if (!email) throw new Error('Falta --email');
      const password = flag('password') ?? generated();
      const u = await auth.createUser({ email, name: flag('nombre') ?? email.split('@')[0]!, password, isAdmin: flags.admin === true });
      console.log(`Usuario creado: ${u.name} <${u.email}>${u.isAdmin ? ' (admin)' : ''}`);
      if (!flag('password')) console.log(`Contraseña: ${password}   ← apúntala, no se vuelve a mostrar`);
      return;
    }
    case 'password': {
      const u = await must(pos[0]);
      const password = flag('password') ?? generated();
      await auth.setCredentials(u.id, { password });
      console.log(`Contraseña cambiada para ${u.name} <${u.email ?? 'sin email'}>. Sus sesiones abiertas se han cerrado.`);
      if (!flag('password')) console.log(`Contraseña: ${password}`);
      return;
    }
    case 'email': {
      const u = await must(pos[0]);
      if (!pos[1]) throw new Error('Falta el email nuevo');
      const r = await auth.setCredentials(u.id, { email: pos[1] });
      console.log(`Email de ${r.name}: ${r.email}`);
      return;
    }
    case 'admin': {
      const u = await must(pos[0]);
      const r = await auth.setCredentials(u.id, { isAdmin: pos[1] === 'si' || pos[1] === 'sí' });
      console.log(`${r.name}: ${r.isAdmin ? 'administrador' : 'usuario normal'}`);
      return;
    }
    case 'cerrar-sesiones': {
      const u = await must(pos[0]);
      const { count } = await prisma.session.deleteMany({ where: { userId: u.id } });
      console.log(`${count} sesiones cerradas de ${u.name}`);
      return;
    }
    default:
      console.log('Comandos: lista · crear --email E [--nombre N] [--admin] [--password P] · password <usuario> [--password P] · email <usuario> <nuevo> · admin <usuario> si|no · cerrar-sesiones <usuario>');
      process.exitCode = cmd ? 1 : 0;
  }
}

main()
  .catch((e) => {
    console.error(`Error: ${e instanceof Error ? e.message : String(e)}`);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
