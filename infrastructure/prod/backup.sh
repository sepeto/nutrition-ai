#!/usr/bin/env bash
# Copia diaria de PostgreSQL en el servidor (la lanza cron, ver infrastructure/CLAUDE.md). Guarda 14 días.
# Restaurar: gunzip -c backups/nutrition-AAAA-MM-DD.sql.gz | sudo docker compose ... exec -T db psql -U nutrition -d nutrition
set -euo pipefail
BASE="$HOME/nutrition-ai"
OUT="$BASE/backups/nutrition-$(date +%F).sql.gz"
mkdir -p "$BASE/backups"
sudo docker compose -f "$BASE/app/infrastructure/prod/docker-compose.yml" --env-file "$BASE/.env" exec -T db \
  pg_dump -U nutrition -d nutrition --clean --if-exists | gzip > "$OUT"
find "$BASE/backups" -name 'nutrition-*.sql.gz' -mtime +14 -delete
echo "$(date -Is) copia $OUT ($(du -h "$OUT" | cut -f1))"
