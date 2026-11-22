#!/usr/bin/env bash
# Juez externo contra producción, desde este portátil (lo usa la skill `juez-externo` de Claude Code).
#   bash infrastructure/prod/juez-externo.sh exportar [--horas 24] [--turno id] [--agente food-vision] [--rehacer]
#       → trae los casos (caso.md + fotos) a data/juez-externo/<fecha-hora>/ e imprime esa carpeta
#   bash infrastructure/prod/juez-externo.sh importar <carpeta>/notas.json
#       → guarda las notas en producción como veredictos «claude-fable-5-2 · claude-code»
set -euo pipefail

HOST="${DEPLOY_HOST:-ia-bots}"
DC="sudo docker compose -f ~/nutrition-ai/app/infrastructure/prod/docker-compose.yml --env-file ~/nutrition-ai/.env exec -T app"
cd "$(git rev-parse --show-toplevel)"

case "${1:-}" in
  exportar)
    shift
    OUT="data/juez-externo/$(date +%Y%m%d-%H%M%S)"
    mkdir -p "$OUT"
    # Los argumentos son flags fijas e ids: se citan para el shell remoto.
    ARGS="$(printf "'%s' " "$@")"
    ssh "$HOST" "$DC sh -c \"npm run -s juez -- exportar $ARGS --salida /tmp/juez-externo >&2 && tar -C /tmp/juez-externo -cf - .\"" | tar -xf - -C "$OUT"
    echo "$OUT"
    ;;
  importar)
    [ -f "${2:-}" ] || { echo "Falta el fichero de notas"; exit 1; }
    ssh "$HOST" "$DC npm run -s juez -- importar" < "$2"
    ;;
  *)
    echo "Uso: $0 exportar [--horas N] [--turno id] [--agente a] [--rehacer] | importar <notas.json>"
    exit 1
    ;;
esac
