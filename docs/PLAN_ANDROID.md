# Plan: app de Android

Estado: **aparcado** hasta liberar espacio en disco (22-11-2026). Nada de esto está hecho.

## Punto de partida (comprobado el 22-11-2026)

- En el portátil no hay Android Studio, SDK, `adb`, Java ni Gradle.
- C: tiene 9 GB libres; Android Studio + SDK + un emulador necesitan 15–25 GB.
- 31 GB de RAM y virtualización activa: el emulador irá bien.
- La web ya es instalable como PWA (manifiesto e icono), pero Android solo lo ofrece con HTTPS.

## Decisiones tomadas

1. **La app es solo la pantalla.** Agentes, PostgreSQL y la clave de Anthropic se quedan en un servidor.
   El Agent SDK necesita Node, y una clave dentro de un APK se puede extraer.
2. **Capacitor** en vez de app nativa: envuelve la web actual en un proyecto Android real, con cámara nativa.
   Reescribir en Kotlin serían semanas y hoy no aporta nada.
3. **Por fases:** primero contra el backend del portátil (solo en casa), después nube.

## Pendiente de decidir

- Dónde instalar Android Studio: liberar ~20 GB en C: u otra unidad.
- Si el móvil es personal o lo gestiona la empresa (puede tener bloqueada la depuración USB).
- Proveedor de nube (Google Cloud u Oracle Cloud) y tipo de login.

## Pasos

| # | Paso | Cómo se comprueba |
|---|---|---|
| 1 | Liberar disco e instalar Android Studio (trae Java, SDK y `adb`) | `adb version` responde |
| 2 | Crear `apps/android` con Capacitor apuntando al backend | El proyecto compila un APK de pruebas |
| 3 | Emulador (Pixel reciente). Desde él, el portátil es `10.0.2.2` | Se registra una comida con una foto simulada |
| 4 | Móvil real por USB: `adb install` del APK de pruebas | Foto real con la cámara → comida registrada |
| 5 | Nube: desplegar API + PostgreSQL, HTTPS y login | La app funciona fuera de casa |
| 6 | APK firmado (clave de firma guardada fuera del repositorio) | Instalación limpia sin depuración USB |

## Seguridad en el móvil

| Riesgo | Medida |
|---|---|
| La depuración USB da acceso amplio al teléfono a un ordenador autorizado | Autorizar solo este portátil. Al terminar: desactivarla y "Revocar autorizaciones de depuración USB" |
| Comandos `adb` | Solo instalar el APK, lanzarlo y leer los logs de esta app. Nada de leer datos del teléfono ni tocar otras apps. Cada comando se enseña antes de ejecutarlo |
| Permisos de la app | Solo cámara e internet. Sin contactos, ubicación ni almacenamiento general |
| Tráfico sin cifrar en la wifi de casa | HTTP permitido únicamente a la IP del portátil y únicamente en la versión de pruebas. En nube, HTTPS obligatorio |
| Clave de Anthropic | Nunca en el APK. La versión de nube no se publica sin login |
| Aviso de Play Protect al instalar fuera de la tienda | Es normal en una app propia. No se desactiva Play Protect |
| Móvil gestionado por la empresa | Usar un móvil personal |

## Atajo sin instalar nada

Cuando el backend tenga HTTPS, Chrome en Android ofrece "Instalar aplicación": icono propio y pantalla
completa. La cámara funciona igual. Puede bastar y ahorrarse los pasos 1–4 y 6.
