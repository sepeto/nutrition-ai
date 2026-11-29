# Estado — dónde estamos

Índice corto: una línea por área. **El detalle se abre solo si hace falta**, en `estado/<área>.md`.
De dónde venimos: [DECISIONES.md](DECISIONES.md). A dónde vamos: [tareas/INDICE.md](../tareas/INDICE.md) (definido)
y [OBJETIVOS.md](OBJETIVOS.md) (por definir). Qué es el producto: [PRD.md](PRD.md).

**Actualizado: 2026-11-29** · En producción: commit `d0e9f98` · dirección en `data/produccion.local.md` (no se sube)

🟢 funciona · 🟡 funciona con problemas conocidos · 🔴 roto o bloqueado

| Área | | En una línea | Detalle |
|---|---|---|---|
| Chat y agentes | 🟡 | Registra por foto, texto y voz; casi la mitad de las fotos se corrigen y con foto tarda ~24 s | [chat-y-agentes](estado/chat-y-agentes.md) |
| Comida y «Hoy» | 🟢 | Objetivos, gráficos, calidad semanal, habituales, peso, suplementos y sueño | [comida-y-hoy](estado/comida-y-hoy.md) |
| Ejercicio | 🟢 | Cuerpo 3D con 16 músculos, catálogo animado, sesiones y rutina; poco uso real todavía | [ejercicio](estado/ejercicio.md) |
| Ajustes y cuenta | 🟡 | Ficha, objetivos, rutina y habituales; no se puede borrar ni exportar una cuenta | [ajustes-y-cuenta](estado/ajustes-y-cuenta.md) |
| App en el móvil | 🟡 | PWA instalable con avisos; nunca se ha visto llegar un aviso a un teléfono | [app-movil](estado/app-movil.md) |
| Monitor y jueces | 🟡 | Mapa de cada turno, evaluaciones y gasto; los jueces cuestan más que los agentes | [monitor-y-jueces](estado/monitor-y-jueces.md) |
| Infraestructura | 🟡 | Oracle Cloud con HTTPS y copias diarias; sin repositorio remoto | [infraestructura](estado/infraestructura.md) |
| Calidad y costes | 🟢 | 966 tests en verde; unos 9,5 $ al mes | [calidad-y-costes](estado/calidad-y-costes.md) |

## Lo último

- **29-11** · Maniquí: tercera vista de «Cómo se hace», con el cuerpo detallado moviéndose por piezas. El código está en GitHub (`sepeto/nutrition-ai`).
- **29-11** · La pantalla ya no se queda en blanco al deslizar y «atrás» deshace lo último abierto. Desplegado; falta
  probarlo en un teléfono ([NUT-011](../tareas/NUT-011-probar-en-el-telefono-scroll-y-atras.md)).
- **29-11** · Todos los ejercicios con su animación (175 movimientos), aductores y tibial como músculos.

## Cómo se mantiene

- Al cerrar un trabajo: se toca la línea del área aquí y su fichero de detalle, y se cambia la fecha de arriba.
- Cada cifra del detalle lleva su fecha. Una cifra sin comprobar hoy no se actualiza: se deja con su fecha antigua.
- «Lo último» guarda cinco entradas como mucho; lo anterior ya está en el historial de git y en DECISIONES.
- Los informes con fecha de `docs/` (`estado-…`, `avance-…`, `auditoria-…`) son fotos de un día: no se actualizan.
