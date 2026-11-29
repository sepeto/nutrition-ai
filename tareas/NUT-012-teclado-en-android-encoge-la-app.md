---
id: NUT-012
titulo: "Comprobar que el teclado encoge la app en vez de empujarla (Android e iPhone)"
estado: backlog
area: calidad
impacto: medio
esfuerzo: S
rice:
  reach: 8
  impact: 1
  confidence: 0.5
  effort: 0.3
creada: 2026-11-29
cerrada:
origen: "Arreglo de scroll y «atrás» del 29-11-2026 (docs/DECISIONES.md): quedó sin probar en un teléfono real"
---

## Qué

Con el teclado abierto en el Chat y en los buscadores de los paneles, comprobar que la caja de texto queda visible y la cabecera no se va. En Android se confía en `interactive-widget=resizes-content` (`app/layout.tsx`); iPhone no lo admite y puede necesitar ajustar el alto con `visualViewport`.

## Por qué

El ajuste se puso el 29-11-2026 sin poder probarlo: el navegador de escritorio no tiene teclado en pantalla. Escribir en el chat es el gesto más repetido de la app.

## Resultado esperado

En ambos sistemas, al abrir el teclado la caja de texto y el último mensaje siguen a la vista y al cerrarlo la pantalla vuelve a su sitio.

## Resultado
