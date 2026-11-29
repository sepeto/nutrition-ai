# Nutrition AI — documento de producto (PRD)

Qué es la app, para quién y qué tiene que conseguir. Cambia poco: se toca cuando cambia el rumbo, no en cada mejora.
Lo técnico está en los `CLAUDE.md`; el porqué de cada decisión, en [DECISIONES.md](DECISIONES.md).

> Lo marcado **«Por decidir»** no está escrito en ningún sitio del proyecto: son huecos que solo puede rellenar Joseba.

## 1. Qué es

Una app personal para cuidar lo que comes y lo que entrenas sin llevar un diario a mano. Mandas una foto, un texto o
una nota de voz; unos agentes de Claude identifican qué es y cuánto, lo registran, y un panel te lo enseña.

**Promesa central: «registro automático, corrección después».** Apuntar tiene que costar un gesto; corregir, si hace
falta, se hace luego sobre lo ya registrado.

## 2. Para quién

- **Hoy:** uso personal y entorno cercano. Tres cuentas, sin registro abierto: las crea el administrador.
- **Por decidir:** si se queda en herramienta personal y de familia, o si aspira a tener usuarios de fuera.
  De eso dependen Google Play, la privacidad (borrar y exportar la cuenta) y el coste por persona.

## 3. Problema que resuelve

Los diarios de comida se abandonan porque apuntar es lento (buscar el alimento, pesar, teclear) y las cifras que dan
los asistentes de IA no son fiables (se inventan macros). Aquí el modelo solo dice **qué** es y **cuánto**; los
números salen siempre del código y de un catálogo con fuentes.

## 4. Objetivos

| Objetivo | Cómo se mide | Dónde estamos |
|---|---|---|
| Registrar una comida con foto es rápido | Foto registrada en menos de 12 s | Mediana con foto de 23,8 s (auditoría del 29-11) |
| Lo registrado es fiable | Menos del 25 % de las fotos se corrigen | 48 % (auditoría del 29-11) |
| Los agentes trabajan bien | Nota media de los jueces | 6,7 / 10 (auditoría del 29-11) |
| El coste no se dispara | Tope de 1 $ por persona y día; 0,25 $ por turno | Unos 9,5 $ al mes en total (informe del 28-11) |
| Se usa de verdad | **Por decidir** (¿días con registro por semana?) | Sin medir |

Los dos primeros objetivos son una propuesta de la auditoría del 29-11, aún no confirmada como compromiso.

**Rumbo declarado:** pasar «de diario de comidas a cuidado de salud integral» (comida, ejercicio, peso, sueño), sin
dejar de ser una herramienta que registra y enseña datos.

## 5. Qué hace hoy

Cuatro pestañas: **Chat** (fotos, texto, voz), **Hoy** (objetivos, gráficos, calidad de la dieta, peso), **Ejercicio**
(cuerpo en 3D, sesiones, rutina, catálogo animado) y **Ajustes** (ficha, objetivos, rutina, habituales, avisos).
Instalable en el móvil como PWA, con avisos y lectura sin conexión. El detalle y lo que falta, en [ESTADO.md](ESTADO.md).

## 6. Principios que no se rompen

1. La base de datos es la fuente de verdad: los agentes no «recuerdan», leen.
2. Los números los calcula el código, no el modelo.
3. No se registra nada hipotético: ni comidas que no se han comido ni ejercicio planeado.
4. Lo que el agente aprende lo valida el usuario antes de guardarse.
5. La clave de Anthropic vive solo en el servidor.
6. El código de negocio no depende de una nube concreta.

## 7. Lo que no es

- **No da pautas médicas ni de lesiones.** Enseña datos (un músculo sin trabajar, un micronutriente bajo) sin opinar.
- **No es una red social** ni tiene registro abierto.
- **No sustituye a un profesional** de nutrición o entrenamiento.

## 8. Negocio y distribución

- **Hoy no hay modelo de negocio:** es una app personal, sin ingresos, con un coste de API de unos 9,5 $ al mes.
- **Distribución actual:** PWA instalada desde el navegador. Hay un plan para empaquetarla como app de Android
  ([PLAN_ANDROID.md](PLAN_ANDROID.md)); publicarla en Google Play exige cuenta de desarrollador (25 $) y, con cuenta
  personal nueva, una prueba cerrada con 12 personas durante 14 días.
- **Por decidir:** si habrá usuarios de pago, a qué precio y con qué límite de coste por persona; si se publica en
  tiendas; y qué pasa con los datos de salud de terceros (aviso de privacidad, borrado y exportación).

## 9. A dónde va

- Lo ya definido: [tareas/INDICE.md](../tareas/INDICE.md).
- Lo que se quiere pero aún no está definido: [OBJETIVOS.md](OBJETIVOS.md).
