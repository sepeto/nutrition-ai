---
id: NUT-013
titulo: "`npm run dev` no arranca la API (se queda muda)"
estado: backlog
area: limpieza
impacto: bajo
esfuerzo: XS
rice:
  reach: 1
  impact: 1
  confidence: 0.8
  effort: 0.2
creada: 2026-11-29
cerrada:
origen: "Arreglo de scroll y «atrás» del 29-11-2026 (docs/DECISIONES.md): quedó sin probar en un teléfono real"
---

## Qué

Averiguar por qué `npm run dev -w @nutrition/api` (`tsx watch --env-file=../../.env src/server.ts`), lanzado desde `concurrently`, no llega a escuchar en el 4200 ni imprime error, y arreglarlo.

## Por qué

El 29-11-2026 la web arrancó pero la API no respondió en más de dos minutos; lanzada a mano sin `watch` (`npx tsx --env-file=../../.env src/server.ts`) escuchó a la primera. Solo afecta al desarrollo en local, pero es el primer comando que se usa.

## Resultado esperado

`npm run dev` deja la API escuchando en el 4200 y la web en el 3200 sin pasos manuales.

## Resultado
