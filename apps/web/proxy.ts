// Candado de páginas (Next 16 "proxy", antes "middleware"): sin cookie de sesión, cualquier página lleva a /login.
// Solo mira si la cookie existe; si es válida lo decide la API, que protege todo /api/* (y la web redirige
// a /login cuando la API responde 401). Así la comprobación real vive en un único sitio.
import { NextResponse, type NextRequest } from 'next/server';

const SESSION_COOKIE = 'nai_session'; // el mismo nombre que en apps/api/src/lib/auth.ts

export function proxy(request: NextRequest) {
  const { pathname, search } = request.nextUrl;
  const hasSession = Boolean(request.cookies.get(SESSION_COOKIE)?.value);
  if (pathname === '/login') {
    // Ya dentro: no tiene sentido ver la pantalla de entrada.
    return hasSession && !request.nextUrl.searchParams.has('next') ? NextResponse.redirect(new URL('/', request.url)) : NextResponse.next();
  }
  if (hasSession) return NextResponse.next();
  const url = new URL('/login', request.url);
  if (pathname !== '/') url.searchParams.set('next', pathname + search);
  return NextResponse.redirect(url);
}

// Fuera del candado: la API (se protege sola), los recursos de Next, los iconos, el manifiesto de la PWA, su service worker (sw.js)
// y /.well-known/ (assetlinks.json, que Android lee sin sesión para dar por buena la app contenedora).
export const config = { matcher: ['/((?!api/|_next/|\\.well-known/|icon\\.svg|icon-\\d+\\.png|sw\\.js|manifest\\.webmanifest|favicon\\.ico).*)'] };
