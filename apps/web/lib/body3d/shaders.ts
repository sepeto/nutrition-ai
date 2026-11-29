// Shaders del cuerpo 3D (GLSL, ligeros y sin post-procesado): piel holograma con fresnel, líneas de escaneo y visor
// en la cabeza; músculos sólidos con una rampa de un solo tono (nivel 0 ≈ piel), luz propia por nivel, contorno
// luminoso en el nivel intenso, fibras con brillo anisótropo que aparecen al acercar y contorno cian de selección;
// y la plataforma del suelo (un solo anillo). La luz va en espacio de cámara: se ve bien desde cualquier giro.

export const SKIN_VERT = /* glsl */ `
varying vec3 vN;
varying vec3 vV;
varying vec3 vW;
void main() {
  vec4 world = modelMatrix * vec4(position, 1.0);
  vec4 mv = viewMatrix * world;
  vN = normalMatrix * normal;
  vV = -mv.xyz;
  vW = world.xyz;
  gl_Position = projectionMatrix * mv;
}`;

export const SKIN_FRAG = /* glsl */ `
uniform vec3 uBase;
uniform vec3 uRim;
uniform float uTime;
uniform float uSweepY;
uniform float uSweep;
varying vec3 vN;
varying vec3 vV;
varying vec3 vW;
void main() {
  vec3 n = normalize(vN);
  vec3 v = normalize(vV);
  float ndv = abs(dot(n, v));
  float fr = pow(1.0 - ndv, 2.6);
  float key = max(dot(n, normalize(vec3(-0.45, 0.6, 0.66))), 0.0);
  float fill = max(dot(n, normalize(vec3(0.7, 0.1, 0.5))), 0.0);
  // Líneas de escaneo horizontales que suben despacio: se apagan de lejos (muaré) y también al acercar (estorban al detalle).
  float ph = vW.y * 250.0 - uTime * 1.4;
  float fw = fwidth(ph);
  float lines = smoothstep(0.8, 1.0, 0.5 + 0.5 * sin(ph)) * (1.0 - smoothstep(0.5, 1.5, fw)) * smoothstep(0.1, 0.34, fw);
  float sweep = exp(-pow((vW.y - uSweepY) * 22.0, 2.0)) * uSweep;
  // Visor: una banda luminosa en la cara, en vez de rasgos.
  float visor = smoothstep(1.674, 1.682, vW.y) * (1.0 - smoothstep(1.712, 1.72, vW.y)) * smoothstep(0.04, 0.062, vW.z);
  vec3 col = uBase * (0.34 + 0.86 * key + 0.24 * fill) + uRim * (fr * 0.7 + lines * 0.022 + sweep * 0.2);
  col = mix(col, uRim * (0.55 + 0.35 * key), visor * 0.85);
  float alpha = clamp(0.9 + fr * 0.1 + sweep * 0.1 + visor, 0.0, 1.0);
  gl_FragColor = vec4(col, alpha);
  #include <colorspace_fragment>
}`;

export const MUSCLE_VERT = /* glsl */ `
attribute float aBulge;
attribute float aRise;
attribute vec3 aTangent;
uniform float uSwell;
uniform vec3 uPartMin;
uniform vec3 uPartSize;
varying vec3 vQ;
varying vec3 vN;
varying vec3 vV;
varying vec2 vUv;
varying float vB;
varying float vR;
varying vec3 vT;
void main() {
  vT = normalMatrix * aTangent;
  // Hinchazón: solo empuja el vientre (aBulge = 0 en el borde), así las inserciones no se despegan de la base.
  vec3 p = position + normal * (uSwell * aBulge);
  vec4 mv = modelViewMatrix * vec4(p, 1.0);
  vN = normalMatrix * normal;
  vV = -mv.xyz;
  vUv = uv;
  // Posición dentro de la caja del músculo: m (de la línea media hacia fuera, igual en los dos lados), y, z; de 0 a 1.
  vec3 q = (position - uPartMin) / uPartSize;
  vQ = vec3(abs(q.x * 2.0 - 1.0), q.y, q.z);
  vB = aBulge;
  vR = aRise;
  gl_Position = projectionMatrix * mv;
}`;

export const MUSCLE_FRAG = /* glsl */ `
uniform vec3 uColor;
uniform float uPartOn;
uniform float uPartSel;
uniform vec4 uPartNum;
uniform vec4 uPartDen;
uniform float uPartGain;
uniform vec2 uPartOuter;
uniform vec2 uPartCuts;
uniform vec3 uPartColors[3];
uniform vec4 uPartDeep;
uniform vec3 uPartDeepColor;
varying vec3 vQ;
uniform vec3 uBase;
uniform vec3 uRim;
uniform vec3 uSelColor;
uniform float uWork;
uniform float uGlow;
uniform float uContour;
uniform float uSel;
uniform float uDim;
uniform float uFibres;
varying vec3 vN;
varying vec3 vV;
varying vec2 vUv;
varying float vB;
varying float vR;
varying vec3 vT;
void main() {
  // Partes del músculo (solo en el seleccionado): un abanico que sigue sus fibras (partT en logic.ts), cada parte con el color de su carga.
  float pt = clamp(0.5 + uPartGain * (dot(uPartNum.xyz, vQ) + uPartNum.w) / max(dot(uPartDen.xyz, vQ) + uPartDen.w, 0.05), 0.0, 1.0);
  float pIdx = step(uPartCuts.x, pt) + step(uPartCuts.y, pt);
  // Parte de fuera (los oblicuos): más allá de un borde vertical, sea cual sea su altura.
  float pOut = step(uPartOuter.x, vQ.x);
  pIdx = mix(pIdx, uPartOuter.y, pOut);
  vec3 pCol = pIdx < 0.5 ? uPartColors[0] : (pIdx < 1.5 ? uPartColors[1] : uPartColors[2]);
  vec3 cMus = mix(uColor, pCol, uPartOn);
  float pChosen = uPartSel < -0.5 ? 0.0 : 1.0 - step(0.5, abs(pIdx - uPartSel));
  float pOther = uPartSel < -0.5 ? 0.0 : 1.0 - pChosen;
  vec3 n = normalize(vN);
  if (!gl_FrontFacing) n = -n;
  vec3 v = normalize(vV);
  vec3 keyDir = normalize(vec3(-0.45, 0.6, 0.66));
  float key = max(dot(n, keyDir), 0.0);
  float fill = max(dot(n, normalize(vec3(0.7, 0.1, 0.5))), 0.0);
  float fr = pow(1.0 - max(dot(n, v), 0.0), 3.0);

  // Fibras a lo largo del músculo: invisibles de lejos, nítidas al acercar (dos escalas), con un leve ondulado.
  float f = vUv.x * uFibres + 0.9 * sin(vUv.y * 5.0 + vUv.x * 40.0);
  float fw = fwidth(f);
  float near = 1.0 - smoothstep(0.14, 0.62, fw);
  float fine = 1.0 - smoothstep(0.05, 0.22, fw);
  float fibres = 0.5 + 0.5 * sin(f);
  fibres = mix(fibres, fibres * (0.6 + 0.4 * (0.5 + 0.5 * sin(f * 3.17 + 1.7))), fine);
  fibres = mix(1.0, fibres, near);
  // Sombra en la inserción (donde el músculo asoma de la piel o se junta con el vecino).
  float crease = smoothstep(0.0, 0.4, vR);

  vec3 albedo = cMus * mix(0.72, 1.0, fibres) * mix(0.55, 1.0, crease);
  vec3 col = albedo * (0.18 + 0.8 * key + 0.24 * fill);
  col += cMus * uGlow * mix(0.5, 1.0, crease);

  // Brillo anisótropo: la luz se estira a través de las fibras.
  vec3 h = normalize(keyDir + v);
  float th = dot(normalize(vT), h);
  float aniso = pow(max(1.0 - th * th, 0.0), 28.0) * key;
  // «hot»: el mismo tono llevado a su máximo brillo (rojo vivo), sin blanquear.
  vec3 hot = cMus / max(max(cMus.r, max(cMus.g, cMus.b)), 0.05);
  hot = mix(hot, vec3(1.0), 0.06);
  col += mix(vec3(0.5, 0.7, 0.85), mix(hot, vec3(1.0), 0.35), uWork) * aniso * 0.16 * near * mix(0.75, 1.0, fibres);

  // Luz de contorno: cian en lo no trabajado (como la piel), del propio tono en lo trabajado. El nivel intenso suma
  // un filo luminoso en la silueta y una línea viva junto al borde del músculo: brilla el contorno, no el relleno.
  col += mix(uRim * 0.5, hot * 0.22, uWork) * fr;
  float border = smoothstep(0.04, 0.14, vR) * (1.0 - smoothstep(0.14, 0.4, vR));
  col += hot * uContour * (fr * 0.7 + border * 0.42);

  // Compresión que conserva el tono: el rojo intenso sigue rojo aunque sume luz.
  float peak = max(col.r, max(col.g, col.b));
  col *= peak > 0.78 ? (0.78 + 0.22 * tanh((peak - 0.78) / 0.22)) / peak : 1.0;

  // El borde funde con la piel: donde el músculo asoma toma el color de la piel iluminada; lo hundido no se pinta
  // (el contorno lo da la isolínea, limpia, y no el cruce de dos mallas).
  if (vR < 0.03) discard;
  vec3 skin = uBase * (0.34 + 0.86 * key + 0.24 * fill) + uRim * fr * 0.6;
  col = mix(skin * 0.8, col, smoothstep(0.03, 0.11, vR));

  // Selección: contorno suave en cian donde el músculo asoma, y un velo leve.
  float px = max(vR - 0.03, 0.0) / max(fwidth(vR), 1e-4);
  float line = 1.0 - smoothstep(1.0, 3.5, px);
  col *= 1.0 + 0.04 * uSel;
  col = mix(col, uSelColor, line * 0.7 * uSel);
  col += uSelColor * uSel * 0.22 * fr;
  // La parte elegida se enciende y las otras se apagan; entre partes, una línea fina de luz.
  col *= 1.0 + uPartOn * (0.4 * pChosen - 0.58 * pOther);
  col += (cMus * 0.22 + vec3(0.1, 0.16, 0.2) * (0.4 + fr)) * uPartOn * pChosen;
  float pEdge = min(abs(pt - uPartCuts.x), abs(pt - uPartCuts.y));
  float pLine = (1.0 - smoothstep(0.6, 2.2, pEdge / max(fwidth(pt), 1e-5))) * (1.0 - pOut);
  pLine = max(pLine, 1.0 - smoothstep(0.6, 2.2, abs(vQ.x - uPartOuter.x) / max(fwidth(vQ.x), 1e-5)));
  col = mix(col, vec3(0.86, 0.96, 1.0), pLine * 0.8 * uPartOn);
  // Parte profunda (el core): una faja de rayas en espiga entre dos alturas, con el color de su carga, encima de las
  // demás. uPartDeep = (desde, hasta, hay faja, está elegida). Elegida, las rayas se encienden y se cierran.
  float dOn = uPartDeep.z * uPartOn * step(uPartDeep.x, vQ.y) * (1.0 - step(uPartDeep.y, vQ.y));
  float ds = (vQ.x * 0.8 + vQ.y) * 30.0;
  float dTri = abs(fract(ds) - 0.5) * 2.0;
  float dw = fwidth(ds) * 2.0;
  float dHalf = mix(0.5, 0.3, uPartDeep.w);
  float dStripe = smoothstep(dHalf - dw, dHalf + dw, dTri);
  vec3 dCol = uPartDeepColor * (0.42 + 0.8 * key + 0.2 * fill) * (1.0 + 0.5 * uPartDeep.w) + vec3(0.1, 0.16, 0.2) * (0.5 + fr) * uPartDeep.w;
  col = mix(col, dCol, dOn * dStripe * mix(0.72, 1.0, uPartDeep.w));
  float dEdge = min(abs(vQ.y - uPartDeep.x), abs(vQ.y - uPartDeep.y));
  float dLine = (1.0 - smoothstep(0.6, 2.2, dEdge / max(fwidth(vQ.y), 1e-5))) * uPartDeep.z * uPartOn;
  col = mix(col, vec3(0.86, 0.96, 1.0), dLine * mix(0.35, 0.85, uPartDeep.w));
  col *= 1.0 - 0.45 * uDim;
  gl_FragColor = vec4(col, 1.0);
  #include <colorspace_fragment>
}`;

export const FLOOR_VERT = /* glsl */ `
varying vec2 vP;
void main() {
  vP = position.xy;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}`;

export const FLOOR_FRAG = /* glsl */ `
uniform vec3 uRim;
varying vec2 vP;
void main() {
  float r = length(vP);
  // Un solo anillo fino y un resplandor suave bajo los pies.
  float w = fwidth(r) * 1.2 + 0.0025;
  float ringLine = 1.0 - smoothstep(0.0, w, abs(r - 0.38));
  float core = exp(-r * r * 9.0) * 0.16;
  float a = ringLine * 0.5 + core;
  gl_FragColor = vec4(uRim * a, a);
  #include <colorspace_fragment>
}`;
