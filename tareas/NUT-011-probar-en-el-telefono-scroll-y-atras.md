---
id: NUT-011
titulo: "Probar en el teléfono el scroll y el «atrás» nuevos"
estado: backlog
area: calidad
impacto: alto
esfuerzo: XS
rice:
  reach: 10
  impact: 2
  confidence: 0.8
  effort: 0.1
creada: 2026-11-29
cerrada:
origen: "Arreglo de scroll y «atrás» del 29-11-2026 (docs/DECISIONES.md): quedó sin probar en un teléfono real"
---

## Qué

Recorrer en el teléfono, con la app instalada, las cuatro pestañas: deslizar hasta el final en cada una, tocar un músculo, abrir «Añadir ejercicio» y sus dos pasos, entrar en una sección de Ajustes, y pulsar «atrás» en cada punto. Apuntar lo que no cuadre.

## Por qué

El arreglo (carcasa fija, barra inferior dentro del flujo, `lib/nav.ts`) se verificó solo en un navegador de escritorio emulando un móvil de 390 × 780. El botón «atrás» del sistema, el gesto de deslizar desde el borde y la barra de gestos solo existen en el teléfono.

## Resultado esperado

Ninguna pantalla en blanco al deslizar; «atrás» cierra panel → músculo → sección y desde una pestaña vuelve a Chat; nada tapado por la barra inferior.

## Resultado
