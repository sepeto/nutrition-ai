#!/usr/bin/env bash
# Trae al portátil la última copia del servidor (base de datos + fotos y reglas): `npm run backup:traer`.
# Es la copia FUERA de la máquina de producción: si se pierde el servidor, lo que hay aquí es lo que se salva.
# Se guarda en data/backups-prod/ (fuera de git). Con `--nueva` lanza antes una copia en el servidor.
set -euo pipefail
HOST="${DEPLOY_HOST:-ia-bots}"
cd "$(git rev-parse --show-toplevel)"
DEST="data/backups-prod"
mkdir -p "$DEST"
if [ "${1:-}" = "--nueva" ]; then
  echo "→ Lanzando una copia nueva en $HOST"
  ssh "$HOST" 'bash ~/nutrition-ai/app/infrastructure/prod/backup.sh'
fi
for pattern in 'nutrition-*.sql.gz' 'ficheros-*.tar.gz'; do
  last="$(ssh "$HOST" "ls -1t ~/nutrition-ai/backups/$pattern 2>/dev/null | head -1")"
  if [ -z "$last" ]; then echo "⚠  No hay ninguna copia $pattern en el servidor"; continue; fi
  scp -q "$HOST:$last" "$DEST/"
  f="$DEST/$(basename "$last")"
  gzip -t "$f"
  echo "✓ $f ($(du -h "$f" | cut -f1))"
done
# En el portátil se guardan las 5 últimas de cada tipo.
for pattern in 'nutrition-*.sql.gz' 'ficheros-*.tar.gz'; do
  ls -1t "$DEST"/$pattern 2>/dev/null | tail -n +6 | xargs -r rm -f
done
