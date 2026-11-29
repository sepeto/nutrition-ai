# Nutrition AI

**Le mandas una foto de lo que comes y te lo apunta. Le cuentas qué has entrenado y te enseña el cuerpo que has trabajado.**

Una app personal de nutrición y ejercicio hecha con el Claude Agent SDK: unos agentes identifican la comida y el ejercicio, el código hace todas las cuentas y un panel lo enseña. Móvil primero, instalable, en español.

![Chat con la comida registrada, panel del día, cuerpo 3D con las partes del pecho y mapa de lo que hizo cada agente](docs/readme/portada.png)

<sub>Las capturas son de la app en uso real, con datos del autor.</sub>

## Qué hace

### Comes, lo cuentas, queda apuntado

Foto, texto o nota de voz. Un agente mira la foto, otro busca en la web lo que no está en el catálogo, y la comida queda registrada con sus macros, su grado de procesado (NOVA) y lo que falta para el objetivo del día. Si se equivoca, se corrige en la propia tarjeta.

![Tarjeta de una comida en el chat y panel del día con calorías, macros y balance](docs/readme/comida.png)

### El cuerpo que has trabajado, en 3D

Un cuerpo generado por código (sin modelos descargados) que se pinta según la carga de cada músculo. Se gira con el dedo, se toca un músculo y se abre en sus partes, con las series de cada una y los ejercicios que la trabajan.

![Cuerpo 3D con la carga del día, el pecho abierto en sus tres partes y sus ejercicios](docs/readme/ejercicio.png)

- 246 ejercicios en el catálogo, con calentamientos y estiramientos.
- 175 movimientos animados, también dibujados por código y girables en 3D.
- 16 músculos, varios con partes (pecho superior, medio e inferior; glúteo mayor, medio y menor…).

### Ese mismo cuerpo, haciendo el ejercicio

El cuerpo detallado se corta en trece piezas rígidas con una rótula en cada articulación y se mueve con las posturas de cada ejercicio. No hay animaciones grabadas: cada postura es una función, y el maniquí la sigue. Lo que trabaja se enciende en el propio músculo.

![Maniquí articulado en sentadilla, press de banca, dominadas, plancha, zancada y press de hombros](docs/readme/maniqui.png)

### Una rutina en seis toques, y todo a la vista

Un asistente pregunta lo justo y propone la semana. Y cada mensaje se puede abrir para ver qué agente hizo qué, con qué modelo, cuánto tardó y cuánto costó.

![Asistente de rutinas y mapa de un turno con sus agentes, tiempos y coste](docs/readme/asistente-y-monitor.png)

## Cómo está hecho

```mermaid
flowchart LR
  W["web · Next.js"] --> A["api · Fastify"]
  A --> H["harness · agentes de Claude"]
  H --> S["services · cálculo y CRUD, sin LLM"]
  S --> D[("PostgreSQL · Prisma")]
  A --> S
```

Monorepo de npm workspaces en TypeScript. Las dependencias van siempre en ese sentido y nunca al revés.

| Carpeta | Qué es |
|---|---|
| `apps/web/` | La interfaz: chat, panel del día, ejercicio y ajustes |
| `apps/api/` | HTTP: une la web con los servicios y los agentes |
| `harness/` | Todo lo agéntico: agentes, skills, reglas, herramientas, jueces y trazas |
| `services/` | Lógica determinista: macros, kcal, carga por músculo, agregados |
| `database/` | Esquema, migraciones y catálogos base |
| `shared/` | Tipos y esquemas que cruzan capas |
| `infrastructure/` | Docker: PostgreSQL, Langfuse y el despliegue |
| `docs/` | Producto, decisiones, estado y arquitectura |

Cinco agentes: `orchestrator` habla contigo y registra, `food-vision` mira las fotos, `food-research` investiga lo que falta, `nutrition-coach` analiza y `learning-memory` propone reglas a partir de tus correcciones.

### Las reglas que no se rompen

1. **La base de datos es la fuente de verdad.** Los agentes no recuerdan comidas: las leen con herramientas.
2. **Los números los calcula el código, no el modelo.** El modelo dice qué alimento es y cuántos gramos; las kcal, los macros, los músculos y el balance salen de `services/`.
3. **No se registra nada hipotético.** Solo lo comido y lo entrenado de verdad.
4. **Las reglas aprendidas las valida la persona.** El agente propone; solo al aceptar se escribe.
5. **La clave de Anthropic vive solo en el backend.** Nunca en la web ni en git.

## Ponerlo en marcha

Hace falta Node, Docker y una clave de Anthropic.

```bash
cp .env.example .env        # y pon tu ANTHROPIC_API_KEY
npm install
npm run db:up               # PostgreSQL en Docker (puerto 5544)
npm run db:migrate
npm run db:seed             # usuario, objetivos y catálogos
npm run dev                 # API en 4200 y web en 3200
```

```bash
npm test                    # vitest con el agente simulado: no gasta API
npm run typecheck
```

## Para saber más

- [docs/PRD.md](docs/PRD.md): qué es el producto y para qué.
- [docs/DECISIONES.md](docs/DECISIONES.md): por qué está hecho así, decisión a decisión.
- [docs/ESTADO.md](docs/ESTADO.md): dónde está cada área hoy.
- [CLAUDE.md](CLAUDE.md) y el de cada carpeta: la guía técnica.

Es un proyecto personal en marcha: se usa a diario y cambia cada semana.
