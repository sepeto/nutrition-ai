#!/usr/bin/env bash
# Despliegue a Oracle Cloud en un comando: `npm run deploy` (o `bash infrastructure/prod/deploy.sh`).
# Envía por SSH SOLO lo que está en git (último commit, sin node_modules, .env ni fotos), reconstruye y reinicia.
# Las migraciones de base de datos se aplican solas al arrancar el contenedor de la app.
# Servidor: host SSH `ia-bots` (~/.ssh/config). Carpeta: ~/nutrition-ai/{app/, .env, backups/}.
set -euo pipefail

HOST="${DEPLOY_HOST:-ia-bots}"
REMOTE="nutrition-ai"
cd "$(git rev-parse --show-toplevel)"

if [ -n "$(git status --porcelain)" ]; then
  echo "⚠  Hay cambios sin commit: NO se suben (solo va el último commit). Haz commit si los quieres en el servidor."
fi
REV="$(git rev-parse --short HEAD)"
echo "→ Subiendo $REV a $HOST:~/$REMOTE/app"

# Se sustituye la carpeta app/ entera; .env y backups/ quedan fuera y no se tocan.
git archive --format=tar HEAD | ssh "$HOST" "set -e; mkdir -p ~/$REMOTE/backups; rm -rf ~/$REMOTE/app.new; mkdir ~/$REMOTE/app.new; tar -x -C ~/$REMOTE/app.new; rm -rf ~/$REMOTE/app; mv ~/$REMOTE/app.new ~/$REMOTE/app; echo $REV > ~/$REMOTE/app/REVISION"

echo "→ Construyendo y arrancando (la primera vez tarda varios minutos)"
ssh "$HOST" "set -e; cd ~/$REMOTE/app/infrastructure/prod; sudo docker compose --env-file ~/$REMOTE/.env up -d --build --remove-orphans; sudo docker image prune -f >/dev/null"

echo "→ Esperando a que responda"
for i in $(seq 1 40); do
  if ssh "$HOST" "sudo docker compose -f ~/$REMOTE/app/infrastructure/prod/docker-compose.yml --env-file ~/$REMOTE/.env exec -T app node -e \"fetch('http://127.0.0.1:4200/api/health').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))\"" 2>/dev/null; then
    echo "✓ Desplegado $REV"
    exit 0
  fi
  sleep 3
done
echo "✗ No responde. Mira los logs: ssh $HOST 'sudo docker compose -f ~/$REMOTE/app/infrastructure/prod/docker-compose.yml --env-file ~/$REMOTE/.env logs --tail 80 app'"
exit 1
