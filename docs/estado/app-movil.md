# Estado · App en el móvil (PWA, avisos, Android)

Actualizado: 2026-11-29.
Vuelve al índice: [ESTADO.md](../ESTADO.md). Cada cifra lleva la fecha en que se midió.

## Funciona

- PWA instalable: manifiesto, iconos y service worker servidos en producción (comprobado el 29-11).
- Lectura sin conexión de lo ya cargado y banda «Sin conexión».
- Avisos: kcal superadas y comida sin apuntar, activables por dispositivo en Ajustes → «Avisos y app».
- La página ya no se desplaza entera ni deja huecos en blanco; la barra inferior no tapa contenido (29-11).

## A medias

- App de Android (TWA): pasos 1 y 2 del plan hechos; faltan del 3 al 5.
- Teclado en pantalla: ajuste puesto para Android, sin probar; en iPhone puede necesitar otra solución.

## Problemas abiertos

- 0 dispositivos suscritos a los avisos: nunca se ha visto llegar uno a un teléfono (29-11).
- Empaquetado con Capacitor aparcado por falta de disco en el portátil.

## Pendiente sin tarea

- Activar los avisos en un móvil real y ver que llegan.
- Pasos 3 a 5 del plan de Android.

## Tareas de esta área

- [NUT-011](../../tareas/NUT-011-probar-en-el-telefono-scroll-y-atras.md) · backlog
- [NUT-012](../../tareas/NUT-012-teclado-en-android-encoge-la-app.md) · backlog

## De dónde salen los datos

- `apps/web/CLAUDE.md` (PWA, avisos y salud).
- `docs/PLAN_ANDROID.md`.
- `docs/auditoria-2026-11-29.html`.
