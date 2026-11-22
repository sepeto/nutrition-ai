# Acceso desde fuera de casa (temporal)

Montado el 22-11-2026 para hacer pruebas con datos móviles. Es provisional: se cierra cuando ya no haga falta.

## Cómo funciona

`cloudflared` (programa oficial de Cloudflare, en `%LOCALAPPDATA%\cloudflared\`) abre un túnel desde el
portátil y da una dirección pública `https://<palabras-al-azar>.trycloudflare.com` que lleva a la web
(puerto 3200). No se abre ningún puerto del router. El backend sigue escuchando solo en localhost.

## Protección

Desde el 22-11-2026 la app tiene login propio (email + contraseña, sesiones, límite de intentos): ver
`docs/DECISIONES.md` §15. El antiguo candado HTTP Basic (`APP_PASSWORD`) ya no existe.

## Arrancar

```
& "$env:LOCALAPPDATA\cloudflared\cloudflared.exe" tunnel --no-autoupdate --url http://localhost:3200
```

La dirección sale en las primeras líneas. **Cambia cada vez que se arranca el túnel.**

## Cerrar

1. Parar el proceso `cloudflared` (Ctrl+C, o `Stop-Process -Name cloudflared`). La dirección deja de existir al momento.
2. Para quitar también la contraseña en casa: borrar `apps/web/.env.local`.

## Limitaciones

- Solo funciona con el portátil encendido, sin suspender, y con `npm run dev` y el túnel en marcha.
- El túnel gratuito no tiene garantía de servicio y no deja pasar el canal de avisos en vivo; la web lo
  detecta y refresca cada 15 s.
- La solución definitiva es desplegar en la nube con login (ver `docs/PLAN_ANDROID.md`).
