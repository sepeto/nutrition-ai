# apps/web/ — interfaz (Next.js, React, Tailwind, Recharts)

@AGENTS.md

Móvil primero. Una sola página con cuatro pestañas (Chat, Dashboard, Modelos, Monitor); la pestaña activa va en el `#hash` de la URL.

- `app/page.tsx` — carcasa y navegación. `app/globals.css` — tokens de color (claro/oscuro) y piezas comunes.
- `app/api/[...path]/route.ts` — proxy de `/api/*` al backend. El navegador nunca habla con el 4200. Reenvía la cookie de sesión.
- `app/login/page.tsx` — pantalla de entrada. `proxy.ts` manda a ella si no hay cookie; la validez la decide la API.
- `components/AccountMenu.tsx` — menú de cuenta (cambiar contraseña, cerrar sesión). Modelos y Monitor solo se ven siendo admin (`useMe`).
- `components/ChatView.tsx` — conversación, fotos y artefactos (tarjetas, respuestas rápidas, propuestas de regla).
- `components/MicButton.tsx` — nota de voz: un toque graba sin dedo y otro termina; mantener pulsado también vale (soltar transcribe, deslizar cancela). El texto va a la caja, no se envía solo. Va siempre en el extremo derecho y no cambia de tamaño. Oculto si la API no tiene voz.
- `lib/micStream.ts` — abre el micro (el del teléfono si hay un Bluetooth conectado) y lo deja abierto 20 s. `lib/micLogic.ts` — sus reglas puras (qué micro, qué significa soltar, mensajes de nota vacía), con tests.
- `components/DashboardView.tsx` — objetivos, gráficos del día, semana, peso y comidas.
- `components/ProfileCard.tsx` — ficha del usuario y objetivo sugerido frente al vigente (Dashboard → Tú).
- `components/MealCard.tsx` — la tarjeta de comida, **la misma** en chat y dashboard.
- `components/SpendView.tsx` — sección Gasto de Monitor: periodo → día por horas → modelo / agente → mensaje.
- `components/ModelsView.tsx` — configuración de modelos y jueces, y panel de eficacia.
- `components/ObservabilityView.tsx` — Monitor: Flujo, Agentes LLM (ejecuciones con sus notas), Gasto y Aplicación (logs).
- `components/TurnMapView.tsx` — Monitor → Flujo: mapa de cada turno (mapa resumido, árbol desplegable con línea de
  tiempo y detalle por paso). Se abre directo con `#observability/turn/<turnId>`, que es el enlace «Ver cómo lo procesé» del chat.
- `components/AppLogsView.tsx` — Monitor → Aplicación: logs de servidor, móvil y agentes con filtros, seguimiento por #id y audio de notas fallidas.
- `components/EvaluationsView.tsx` — Monitor → Evaluaciones: nota media por agente, tendencia, fiabilidad del juez y mejoras propuestas.
- `lib/clientLog.ts` — `clog()` manda logs al servidor (agrupados; `sendBeacon` al ir a segundo plano) y captura errores globales.
- `lib/api.ts` — lectura con SWR, escritura con `send`, `useLiveRefresh` (refresco por eventos) y streaming del chat.
- `lib/theme.ts` — colores resueltos para Recharts. `lib/format.ts` — números y fechas en español.

## Reglas

- Lo que pueda fallar en el móvil (red, micrófono, permisos) se registra con `clog()` y el mismo id que la petición
  (`X-Request-Id`). Sin eso, un fallo en el teléfono de un usuario es invisible.

- La web no calcula nutrición: pinta lo que devuelve la API.
- Tras escribir no se toca el estado local: el backend anuncia el cambio por `/api/events` y SWR recarga.
  Si añades un endpoint de lectura, apúntalo en `AFFECTED` (`lib/api.ts`).
- Colores de macro fijos en toda la app: proteína azul, hidratos naranja, grasa verde, calorías violeta.
  El texto nunca lleva el color de la serie; el color va en el punto o la barra de al lado.
- Un solo eje por gráfico. Calorías y gramos van en gráficos separados.
- Referencia visual aprobada: `prototipo/index.html`.
