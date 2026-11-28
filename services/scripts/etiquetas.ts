// Etiqueta por palabras clave los alimentos del catálogo que aún no están revisados (envasados, investigados, estimados y
// del usuario) y rellena la graduación de las bebidas con alcohol. No pisa lo ya etiquetado (a mano en la semilla o por
// una pasada anterior). Sin red ni LLM. Se puede relanzar. Lánzalo DESPUÉS de `npm run db:seed`.
//   npm run catalogo:etiquetas            (en el servidor: `dc exec app npm run catalogo:etiquetas`)
//   npm run catalogo:etiquetas -- --rehacer   tras cambiar las reglas de `foodTags.ts`: vuelve a etiquetar también lo ya
//                                             revisado, MENOS el catálogo base (semilla, a mano). Solo escribe lo que cambia.
import { tagCatalog } from '../src/quality';

const redo = process.argv.includes('--rehacer');
const r = await tagCatalog((line) => console.log(line), {}, { redo });
console.log(`\nHecho · ${r.total} alimentos · ${r.reviewed} revisados (${r.tagged} con alguna etiqueta o planta) · ${r.unrecognized} sin reconocer · ${r.alcoholFilled} graduaciones rellenadas · ${r.withMicros} con micronutrientes${redo ? ` · ${r.retagged} reetiquetados` : ''}`);
process.exit(0);
