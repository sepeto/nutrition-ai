// Etiquetado determinista de alimentos por palabras clave del nombre (sin LLM): qué etiquetas de calidad lleva
// (fruta y verdura, legumbre, integral, frutos secos, pescado azul, fermentado, alcohol) y qué plantas distintas contiene.
// Puro: sin base de datos ni red. El catálogo base se etiqueta a mano en la semilla; esto es para todo lo demás
// (Open Food Facts, investigados, estimados y del usuario), al crearlos y con `npm run catalogo:etiquetas`.
//
// Criterio: ante la duda, NO etiquetar. Un derivado no es la planta («leche de almendras», «zumo de naranja», «yogur
// sabor fresa», «Fanta naranja»), y en un plato solo manda su ingrediente principal («pollo con verduras» no es una
// ración de verdura). Lo mismo con fermentados y alcohol: el ingrediente de un elaborado no cuenta («helado de yogur»,
// «carrillera en salsa de vino», «levadura de cerveza», «cóctel de gambas»).
import { FOOD_TAGS, type FoodTag, type Macros } from '@nutrition/shared';
import { impliedAlcoholVol, MAX_ALCOHOL_VOL } from './research';

// Todas las palabras van ya normalizadas (sin tildes, ñ → n, minúsculas) y en singular: el plural en -s/-es se acepta solo.
// Formato de las plantas: 'clave|alias|alias'. La clave es el nombre con el que cuenta para la variedad; '-' = palabra
// genérica que da la etiqueta pero no una planta concreta («ensalada», «frutos secos»).
const PLANTS: [FoodTag | null, string[]][] = [
  ['FRUIT_VEG', [
    '-|ensalada|verdura|menestra|pisto|hortaliza|fruta|macedonia',
    'tomate', 'lechuga', 'pepino', 'zanahoria', 'cebolla|cebolleta', 'pimiento', 'brocoli', 'espinaca', 'calabacin', 'champinon', 'seta|hongo|boletus|shiitake',
    'judia verde', 'maiz dulce|mazorca', 'berenjena', 'calabaza', 'coliflor', 'col|repollo|col de bruselas', 'lombarda', 'acelga', 'alcachofa', 'esparrago',
    'puerro', 'apio', 'remolacha', 'rabano', 'nabo', 'guisante', 'endibia', 'escarola', 'rucula', 'canonigo', 'kale|col rizada', 'boniato|batata', 'aguacate|guacamole',
    'grelo', 'berro', 'hinojo',
    'platano|banana', 'manzana', 'naranja', 'fresa|freson', 'uva', 'sandia', 'melon', 'kiwi', 'arandano', 'pera', 'mandarina|clementina', 'melocoton', 'nectarina',
    'albaricoque', 'ciruela', 'cereza', 'pina', 'mango', 'papaya', 'frambuesa', 'mora', 'granada', 'higo|breva', 'pomelo', 'caqui', 'chirimoya', 'nispero',
    'datil', 'uva pasa|pasa', 'frutos rojos|frutas del bosque',
  ]],
  ['LEGUME', ['-|legumbre', 'lenteja', 'garbanzo|hummus', 'alubia|judia|judia blanca|judia pinta|frijol|faba|fabada|habichuela', 'haba', 'soja|tofu|edamame|soja texturizada', 'altramuz|altramuce']],
  // «integral» a secas NO está aquí: solo cuenta junto a un cereal (ver INTEGRAL_RE / CEREAL_RE).
  ['WHOLE_GRAIN', ['trigo integral', 'arroz integral', 'avena|porridge', 'quinoa', 'trigo sarraceno|alforfon', 'centeno', 'espelta', 'bulgur', 'mijo', 'cebada', 'palomita']],
  ['NUTS_SEEDS', [
    '-|fruto seco|semilla', 'nuez|nuec', 'almendra', 'cacahuete|mani|crema de cacahuete|mantequilla de cacahuete', 'avellana', 'pistacho', 'anacardo', 'pinon', 'castana',
    'nuez pecana|pecana', 'macadamia', 'girasol|pipa|pipa de girasol|semilla de girasol', 'pipa de calabaza|semilla de calabaza', 'chia', 'lino|linaza', 'sesamo|tahini|tahin',
  ]],
  // Cuentan para la variedad, pero no son ración de nada: patata, aceitunas, hierbas y especias.
  [null, ['patata', 'yuca', 'aceituna', 'ajo', 'limon', 'perejil', 'albahaca', 'cilantro', 'oregano', 'romero', 'tomillo', 'menta|hierbabuena', 'jengibre', 'curcuma', 'canela', 'comino', 'pimenton', 'nuez moscada']],
];

/** Etiquetas que no son plantas. */
const OTHER_TAGS: [FoodTag, string[]][] = [
  ['OILY_FISH', ['salmon', 'atun', 'bonito', 'sardina', 'caballa', 'boqueron', 'anchoa', 'arenque', 'jurel', 'chicharro', 'trucha', 'pez espada', 'emperador', 'melva', 'palometa', 'anguila']],
  // Solo fermentados que llegan vivos o son de fermentación larga: el queso fresco, la mozzarella o el pan no cuentan.
  ['FERMENTED', [
    'yogur', 'yogurt', 'kefir', 'chucrut', 'sauerkraut', 'kimchi', 'miso', 'tempeh', 'kombucha', 'natto',
    'queso curado', 'queso semicurado', 'queso viejo', 'queso anejo', 'queso manchego', 'manchego', 'parmesano', 'grana padano', 'pecorino', 'queso azul', 'roquefort',
    'cabrales', 'gouda', 'cheddar', 'emmental', 'gruyere', 'idiazabal', 'camembert', 'brie',
  ]],
  ['ALCOHOL', [
    'cerveza', 'vino', 'cava', 'champan', 'champagne', 'sidra', 'vermut', 'vermu', 'ginebra', 'gin tonic', 'gintonic', 'ron', 'whisky', 'whiskey', 'vodka', 'licor', 'tequila',
    'sangria', 'tinto de verano', 'mojito', 'cubata', 'brandy', 'conac', 'orujo', 'pacharan', 'aperol', 'spritz', 'coctel', 'radler', 'sake', 'calimocho', 'kalimotxo',
    'rebujito', 'chupito', 'pina colada', 'gin', 'jerez', 'oporto', 'clara con limon', 'clara de limon', 'clara con gaseosa', 'clara con casera',
  ]],
];

/** Refrescos de marca: no son la fruta de su nombre («Fanta naranja») y se reconocen como alimento sin etiquetas. */
const SOFT_DRINKS = ['fanta', 'kas', 'schweppes', 'trina', 'aquarius', 'nestea', 'sprite', 'pepsi', 'coca cola', 'cocacola', 'mirinda', 'seven up', '7up', 'gaseosa', 'tonica',
  'powerade', 'gatorade', 'monster', 'red bull', 'sunny delight', 'bifrutas'];

/**
 * Alimentos reconocibles que no llevan ninguna etiqueta (carne, lácteos, cereales refinados, dulces…). Sirven para dos
 * cosas: saber que el alimento está «revisado» aunque quede sin etiquetas, y saber que el ingrediente principal de un
 * plato no es la planta que aparece después («arroz con verduras»).
 */
const BASE = [
  'pollo', 'pavo', 'ternera', 'cerdo', 'carne', 'lomo', 'jamon', 'chorizo', 'salchicha', 'salchichon', 'fuet', 'bacon', 'panceta', 'hamburguesa', 'filete', 'chuleta', 'costilla',
  'cordero', 'conejo', 'pato', 'albondiga', 'solomillo', 'entrecot', 'pechuga', 'muslo', 'huevo', 'tortilla', 'revuelto', 'clara', 'merluza', 'pescadilla', 'bacalao', 'pescado', 'gula', 'lubina', 'dorada',
  'gamba', 'langostino', 'calamar', 'pulpo', 'mejillon', 'sepia', 'rape', 'lenguado', 'marisco', 'surimi', 'arroz', 'pasta', 'espagueti', 'macarron', 'fideo', 'noodle', 'pan',
  'pizza', 'bocadillo', 'sandwich', 'tostada', 'croqueta', 'empanada', 'empanadilla', 'paella', 'leche', 'queso', 'requeson', 'nata', 'mantequilla', 'margarina', 'aceite', 'azucar',
  'miel', 'agua', 'cafe', 'te', 'infusion', 'refresco', 'cola', 'galleta', 'chocolate', 'cacao', 'helado', 'bizcocho', 'tarta', 'cereal', 'cuscus', 'wrap', 'burrito', 'kebab',
  'sushi', 'lasana', 'canelon', 'risotto', 'sopa', 'caldo', 'proteina', 'zumo', 'bebida', 'batido', 'mayonesa', 'salsa', 'ketchup', 'tomate frito', 'croissant', 'donut', 'bollo',
  'magdalena', 'gominola', 'caramelo', 'mermelada', 'vinagre', 'sal', 'ensaladilla', 'flan', 'natillas', 'turron', 'harina', 'levadura',
  ...SOFT_DRINKS,
];

/**
 * Derivados: la planta que viene justo detrás no se ha comido como tal («zumo de naranja», «leche de almendras»,
 * «galletas de avena», «atún en aceite de oliva»). Se ignoran hasta 3 palabras, o hasta un «con» / «y».
 */
const DERIVED_DRINKS = ['zumo', 'nectar', 'bebida', 'leche', 'licor', 'refresco', 'yogur', 'yogurt', 'kefir', 'batido', 'infusion', 'te', 'cerveza', 'vino', 'ginebra', 'vodka', 'ron', 'agua',
  ...SOFT_DRINKS];
/**
 * Elaborados: lo que va detrás es un ingrediente o un sabor. Además de a las plantas, protegen de FERMENTED y ALCOHOL
 * («helado de yogur», «salsa de vino tinto», «tarta al whisky»). Las bebidas de arriba no: «té kombucha» sigue siendo kombucha.
 */
const DERIVED_PROCESSED = ['aceite', 'sirope', 'mermelada', 'confitura', 'vinagre', 'helado', 'galleta', 'salsa', 'sabor', 'aroma', 'caramelo', 'chicle', 'gominola', 'tarta', 'bizcocho',
  'magdalena', 'gelatina', 'sorbete', 'polo'];
const DERIVED = [...DERIVED_DRINKS, ...DERIVED_PROCESSED];

const EDGE_L = '(?<![a-z0-9])';
const EDGE_R = '(?![a-z0-9])';
/** «judia verde» casa también con «judias verdes». */
const pattern = (alias: string) => alias.split(' ').map((w) => `${w}(?:s|es)?`).join(' ');

/**
 * Dónde se busca cada palabra: las plantas, en el texto sin derivados; fermentados y alcohol, en el texto sin la cola de
 * los elaborados; el resto (pescado azul, alimentos base), en el nombre entero.
 */
type Zone = 'plant' | 'tail' | 'full';
interface Entry { re: RegExp; length: number; zone: Zone; plant: boolean; key: string | null; tag: FoodTag | null }
const entry = (alias: string, zone: Zone, key: string | null, tag: FoodTag | null, re = pattern(alias)): Entry =>
  ({ re: new RegExp(EDGE_L + re + EDGE_R), length: alias.length, zone, plant: zone === 'plant', key, tag });
const ENTRIES: Entry[] = [
  ...PLANTS.flatMap(([tag, list]) => list.flatMap((line) => {
    const [key, ...aliases] = line.split('|') as [string, ...string[]];
    return (key === '-' ? aliases : [key, ...aliases]).map((a) => entry(a, 'plant', key === '-' ? null : key, tag));
  })),
  ...OTHER_TAGS.flatMap(([tag, list]) => list.map((a) => entry(a, tag === 'OILY_FISH' ? 'full' : 'tail', null, tag))),
  // Medidas de cerveza. «Caña» no cuenta si es «de algo» o «algo de caña» (caña de lomo, azúcar de caña, miel de caña),
  // ni «tercio» / «quinto» si son de otra cosa que cerveza.
  entry('cana', 'tail', null, 'ALCOHOL', '(?<!de )canas?(?! de )'),
  entry('tercio', 'tail', null, 'ALCOHOL', '(?:tercio|quinto)s?(?! de (?!cerveza))'),
  ...BASE.map((a) => entry(a, 'full', null, null)),
].sort((a, b) => b.length - a.length); // primero lo más largo: «arroz integral» antes que «arroz»

// Con límite de palabra también por la derecha: «aguacate» no es «agua», ni «nectarina» es «néctar».
const derivedRe = (heads: string[]) => new RegExp(`${EDGE_L}(?:${heads.join('|')})(?:s|es)?${EDGE_R}(?: (?!(?:con|y|e)(?: |$))[a-z0-9%]+){0,3}`, 'g');
const DERIVED_RE = derivedRe(DERIVED);
const PROCESSED_RE = derivedRe(DERIVED_PROCESSED);
/**
 * Bebida usada para cocinar, en salsa, en vinagre o como levadura: no es una bebida con alcohol («pollo al vino»,
 * «en salsa de vino tinto», «vinagre de sidra», «levadura de cerveza»).
 */
const COOKED_RE = new RegExp(`${EDGE_L}(?:al|a la|vinagre de|salsa de|salsa al|reduccion de|levadura de|(?:estofad|guisad|cocid|marinad)[oa]s? (?:al|a la|con|en)) (?:vino|cerveza|sidra|jerez|oporto|ron|whisky|brandy|conac|cava|vermut|licor)${EDGE_R}`, 'g');
/** «Cóctel de gambas», «cóctel de frutos secos»: ahí «cóctel» es una mezcla, no una copa. (Un «cóctel de ron» sigue contando por el ron.) */
const COCKTAIL_MIX_RE = new RegExp(`${EDGE_L}coctel(?:es)? de${EDGE_R}`, 'g');
/** «Cerveza sin», «Mahou sin», «sin alcohol», «0,0», «desalcoholizado». Una cerveza «sin gluten» sí lleva alcohol. */
const NO_ALCOHOL_RE = /(?<![a-z0-9])(?:sin alcohol|0 0|sin$|cerveza sin(?! gluten| filtrar| pasteurizar)|desalcoholizad[oa])(?![a-z0-9])/;
/** «Integral» solo cuenta junto a un cereal o algo hecho de cereal: el «azúcar moreno integral» no es un cereal integral. */
const INTEGRAL_RE = new RegExp(`${EDGE_L}integral(?:es)?${EDGE_R}`);
const CEREAL_RE = new RegExp(`${EDGE_L}(?:pan|pasta|arroz|harina|avena|cereal|trigo|espagueti|macarron|fideo|tallarin|penne|fusilli|espiral|tostada|biscote|centeno|espelta|cuscus|tortita|copo|muesli|noodle|bulgur|maiz|pico|colin|cracker|wrap|bocadillo|sandwich)(?:s|es)?${EDGE_R}`);
const blank = (s: string, re: RegExp) => s.replace(re, (m) => ' '.repeat(m.length));

const normalize = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9% ]/g, ' ').replace(/\s+/g, ' ').trim();

export interface FoodTagging {
  tags: FoodTag[];
  /** Plantas distintas que lleva (claves normalizadas), para la variedad semanal. */
  plants: string[];
  /** false = el nombre no dice nada reconocible: el alimento queda «sin revisar» y baja la cobertura. */
  recognized: boolean;
}

/** Etiquetas y plantas de un alimento a partir de su nombre. */
export function tagFood(name: string): FoodTagging {
  const clean = normalize(name);
  // `full` es el nombre sin lo cocinado; en `plant` se han borrado además los derivados y en `tail`, la cola de los elaborados.
  const full = blank(blank(clean, COOKED_RE), COCKTAIL_MIX_RE);
  const texts: Record<Zone, string> = { full, plant: blank(full, DERIVED_RE), tail: blank(full, PROCESSED_RE) };
  const wholeGrain = INTEGRAL_RE.test(texts.plant) && CEREAL_RE.test(texts.plant);
  let recognized = full !== clean || wholeGrain;
  const hits: { at: number; e: Entry }[] = [];
  for (const e of ENTRIES) {
    const m = e.re.exec(texts[e.zone]);
    if (!m) continue;
    hits.push({ at: m.index, e });
    const cut = (s: string) => s.slice(0, m.index) + ' '.repeat(m[0].length) + s.slice(m.index + m[0].length);
    for (const zone of ['full', 'plant', 'tail'] as const) texts[zone] = cut(texts[zone]);
  }
  recognized ||= hits.length > 0;

  const tags = new Set<FoodTag>();
  for (const h of hits) if (!h.e.plant && h.e.tag) tags.add(h.e.tag);
  if (NO_ALCOHOL_RE.test(clean)) tags.delete('ALCOHOL');
  // De las plantas, solo la primera da etiqueta de grupo, y solo si no va detrás de otro ingrediente principal.
  const plantHits = hits.filter((h) => h.e.plant).sort((a, b) => a.at - b.at);
  const first = plantHits[0];
  if (first?.e.tag && !hits.some((h) => !h.e.plant && h.at < first.at)) tags.add(first.e.tag);
  // Un cereal «integral» lo es vaya donde vaya la palabra («pan integral», «pasta integral»).
  const keys = new Set(plantHits.map((h) => h.e.key).filter((k): k is string => k !== null));
  if (wholeGrain) {
    tags.add('WHOLE_GRAIN');
    if (!plantHits.some((h) => h.e.key !== null && h.e.tag === 'WHOLE_GRAIN')) keys.add(/(?<![a-z0-9])arroz/.test(clean) ? 'arroz integral' : 'trigo integral');
  }
  if (keys.has('trigo integral') || keys.has('arroz integral')) tags.add('WHOLE_GRAIN');
  if (keys.has('trigo integral') && [...keys].some((k) => k !== 'trigo integral' && plantHits.some((h) => h.e.key === k && h.e.tag === 'WHOLE_GRAIN'))) keys.delete('trigo integral');
  return { tags: FOOD_TAGS.filter((t) => tags.has(t)), plants: [...keys].sort(), recognized };
}

/**
 * Graduación (% vol) que se guarda: la declarada si es válida; si no, y el alimento es una bebida con alcohol, la que
 * explican las kcal que sus macros no cubren. null = no se sabe.
 */
export function alcoholVolFor(tags: readonly string[], per100: Macros, declared?: number | null): number | null {
  if (typeof declared === 'number' && Number.isFinite(declared) && declared > 0 && declared <= MAX_ALCOHOL_VOL) return Math.round(declared * 10) / 10;
  if (!tags.includes('ALCOHOL')) return null;
  const implied = impliedAlcoholVol(per100);
  return implied >= 0.5 && implied <= MAX_ALCOHOL_VOL ? Math.round(implied * 10) / 10 : null;
}

/** Columnas de calidad de `FoodCatalog` para un alimento nuevo. */
export function qualityColumns(name: string, per100: Macros, declaredAlcoholVol?: number | null) {
  const t = tagFood(name);
  return { tags: t.tags, plants: t.plants, tagsReviewed: t.recognized, alcoholVol: alcoholVolFor(t.tags, per100, declaredAlcoholVol) };
}
