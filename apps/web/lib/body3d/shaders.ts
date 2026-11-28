// Shaders del cuerpo 3D (GLSL, ligeros y sin post-procesado): piel holograma con fresnel y líneas de escaneo,
// músculos sólidos con luz propia por nivel, fibras y contorno de selección, y la plataforma circular del suelo.
// La luz va en espacio de cámara: el modelo se ve bien iluminado desde cualquier giro.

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
  float fr = pow(1.0 - ndv, 2.4);
  float key = max(dot(n, normalize(vec3(-0.4, 0.55, 0.7))), 0.0);
  // Líneas de escaneo horizontales que suben despacio; se apagan de lejos para no hacer muaré.
  float ph = vW.y * 250.0 - uTime * 1.4;
  float lines = smoothstep(0.8, 1.0, 0.5 + 0.5 * sin(ph)) * (1.0 - smoothstep(0.5, 1.5, fwidth(ph)));
  float sweep = exp(-pow((vW.y - uSweepY) * 22.0, 2.0)) * uSweep;
  vec3 col = uBase * (0.5 + 1.0 * key) + uRim * (fr * 0.9 + lines * 0.035 + sweep * 0.28);
  float alpha = clamp(0.7 + fr * 0.3 + sweep * 0.2, 0.0, 1.0);
  gl_FragColor = vec4(col, alpha);
  #include <colorspace_fragment>
}`;

export const MUSCLE_VERT = /* glsl */ `
attribute float aBulge;
uniform float uSwell;
varying vec3 vN;
varying vec3 vV;
varying vec2 vUv;
varying float vB;
void main() {
  // Hinchazón: solo empuja el vientre (aBulge = 0 en el borde), así las inserciones no se despegan de la base.
  vec3 p = position + normal * (uSwell * aBulge);
  vec4 mv = modelViewMatrix * vec4(p, 1.0);
  vN = normalMatrix * normal;
  vV = -mv.xyz;
  vUv = uv;
  vB = aBulge;
  gl_Position = projectionMatrix * mv;
}`;

export const MUSCLE_FRAG = /* glsl */ `
uniform vec3 uColor;
uniform vec3 uRim;
uniform vec3 uSelColor;
uniform float uGlow;
uniform float uSel;
uniform float uDim;
uniform float uFibres;
varying vec3 vN;
varying vec3 vV;
varying vec2 vUv;
varying float vB;
void main() {
  vec3 n = normalize(vN);
  if (!gl_FrontFacing) n = -n;
  vec3 v = normalize(vV);
  vec3 keyDir = normalize(vec3(-0.45, 0.6, 0.66));
  float key = max(dot(n, keyDir), 0.0);
  float fill = max(dot(n, normalize(vec3(0.7, 0.1, 0.5))), 0.0);
  float fr = pow(1.0 - max(dot(n, v), 0.0), 3.0);
  float spec = pow(max(dot(n, normalize(keyDir + v)), 0.0), 36.0);
  // Fibras a lo largo del músculo y sombra en la inserción (borde del parche).
  float fibres = 0.5 + 0.5 * sin(vUv.x * uFibres);
  float crease = smoothstep(0.0, 0.42, vB);
  fibres = mix(1.0, fibres, 1.0 - smoothstep(0.35, 1.4, fwidth(vUv.x * uFibres)));
  vec3 albedo = uColor * mix(0.9, 1.0, fibres) * mix(0.5, 1.0, crease);
  vec3 col = albedo * (0.3 + 0.72 * key + 0.26 * fill);
  col += uColor * uGlow * mix(0.55, 1.0, crease);
  col += vec3(1.0) * spec * 0.16;
  col += uRim * fr * 0.55;
  // Selección: contorno fino sobre el borde del parche y un velo claro.
  // Grosor en píxeles (distancia al borde ≈ vB / gradiente), para que el contorno sea parejo en todo el perímetro.
  float px = vB / max(fwidth(vB), 1e-4);
  float line = 1.0 - smoothstep(2.6, 4.2, px);
  float halo = 1.0 - smoothstep(0.1, 0.5, vB);
  col *= 1.0 + 0.06 * uSel;
  col = mix(col, uSelColor, (line * 0.95 + halo * 0.08) * uSel);
  col += uSelColor * uSel * 0.2 * fr;
  col *= 1.0 - 0.5 * uDim;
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
uniform float uTime;
varying vec2 vP;
float gridLine(float x, float period) {
  float d = abs(fract(x / period + 0.5) - 0.5) * period;
  return 1.0 - smoothstep(0.0, fwidth(x) * 1.5, d);
}
void main() {
  float r = length(vP);
  float ang = atan(vP.y, vP.x);
  float rings = gridLine(r, 0.15);
  float spokes = gridLine(ang, 6.28318530718 / 24.0) * smoothstep(0.15, 0.3, r);
  float edge = 1.0 - smoothstep(0.0, 0.012, abs(r - 0.6));
  float fade = 1.0 - smoothstep(0.3, 1.0, r);
  float core = exp(-r * r * 14.0) * 0.4;
  float a = (rings * 0.3 + spokes * 0.14 + core) * fade + edge * 0.5;
  gl_FragColor = vec4(uRim * a, a);
  #include <colorspace_fragment>
}`;

export const RING_FRAG = /* glsl */ `
uniform vec3 uRim;
uniform float uSweep;
varying vec2 vP;
void main() {
  float r = length(vP);
  float a = (1.0 - smoothstep(0.0, 0.006, abs(r - 0.36))) * 0.28 * uSweep;
  gl_FragColor = vec4(uRim * a, a);
  #include <colorspace_fragment>
}`;
