// Rellena los productos envasados que ya estaban en el catálogo con lo que ahora se guarda de la etiqueta:
// fibra, azúcares, grasa saturada, sal, ingredientes, alérgenos y grado NOVA. No toca kcal ni macros. Se puede relanzar.
//   npm run catalogo:off            (en el servidor: `dc exec app npm run catalogo:off`)
import { backfillOpenFoodFacts } from '../src/catalog';

const r = await backfillOpenFoodFacts((line) => console.log(line));
console.log(`\nHecho · ${r.updated} actualizados · ${r.missing} sin datos`);
process.exit(0);
