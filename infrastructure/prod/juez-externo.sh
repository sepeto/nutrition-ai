#!/usr/bin/env bash
# Juez externo contra producción, desde este portátil (lo usa la skill `juez-externo` de Claude Code).
#   bash infrastructure/prod/juez-externo.sh exportar [--horas 24] [--turno id] [--agente food-vision] [--rehacer]
#       → trae los casos (caso.md + fotos) a data/juez-externo/<fecha-hora>/ e imprime esa carpeta
#   bash infrastructure/prod/juez-externo.sh importar <modelo> <carpeta>/notas.json
#       → guarda las notas en producción como veredictos «<modelo> · claude-code» (el modelo real de la sesión)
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
    [[ "${2:-}" =~ ^claude-[a-z0-9.-]+$ ]] || { echo "Falta el modelo (p. ej. claude-opus-5-5)"; exit 1; }
    [ -f "${3:-}" ] || { echo "Falta el fichero de notas"; exit 1; }
    ssh "$HOST" "$DC npm run -s juez -- importar --modelo $2" < "$3"
    ;;
  *)
    echo "Uso: $0 exportar [--horas N] [--turno id] [--agente a] [--rehacer] | importar <modelo> <notas.json>"
    exit 1
    ;;
esac
