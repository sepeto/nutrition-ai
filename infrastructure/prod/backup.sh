#!/usr/bin/env bash
# Copia diaria en el servidor (la lanza el timer de systemd, ver infrastructure/CLAUDE.md):
#   - PostgreSQL entero (comidas, chat, usuarios y también el texto de las reglas aprendidas). Guarda 14 días.
#   - Ficheros: fotos y reglas aprendidas (.md). Guarda 3 días (las fotos solo crecen: cada copia las lleva todas).
# La copia vive en ESTA máquina: para tenerla fuera, `npm run backup:traer` desde el portátil.
# Restaurar la base de datos: gunzip -c backups/nutrition-AAAA-MM-DD.sql.gz | sudo docker compose ... exec -T db psql -U nutrition -d nutrition
# Restaurar ficheros:         sudo docker compose ... exec -T app tar -xzf - -C /app < backups/ficheros-AAAA-MM-DD.tar.gz
# Si solo se restaura la base de datos, las reglas se reescriben con: sudo docker compose ... exec app npm run reglas:reconstruir
set -euo pipefail
BASE="$HOME/nutrition-ai"
DC=(sudo docker compose -f "$BASE/app/infrastructure/prod/docker-compose.yml" --env-file "$BASE/.env")
OUT="$BASE/backups/nutrition-$(date +%F).sql.gz"
FILES="$BASE/backups/ficheros-$(date +%F).tar.gz"
mkdir -p "$BASE/backups"
"${DC[@]}" exec -T db pg_dump -U nutrition -d nutrition --clean --if-exists | gzip > "$OUT"
"${DC[@]}" exec -T app tar -czf - -C /app data/uploads harness/workspace/.claude/rules/learned > "$FILES"
find "$BASE/backups" -name 'nutrition-*.sql.gz' -mtime +14 -delete
find "$BASE/backups" -name 'ficheros-*.tar.gz' -mtime +3 -delete
echo "$(date -Is) copia $OUT ($(du -h "$OUT" | cut -f1)) + $FILES ($(du -h "$FILES" | cut -f1))"
