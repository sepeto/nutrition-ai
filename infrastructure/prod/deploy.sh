#!/usr/bin/env bash
# Despliegue a Oracle Cloud en un comando: `npm run deploy` (o `bash infrastructure/prod/deploy.sh`).
# Envía por SSH SOLO lo que está en git (último commit, sin node_modules, .env ni fotos), reconstruye y reinicia.
# Las migraciones de base de datos se aplican solas al arrancar el contenedor de la app. Después, ya con la app en
# marcha, se relanzan la semilla (`db:seed`) y el etiquetado del catálogo (`catalogo:etiquetas`): los dos son
# idempotentes y no pisan lo corregido a mano. Si uno falla, el despliegue acaba con error (la app queda arrancada).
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
ssh "$HOST" "set -e; cd ~/$REMOTE/app/infrastructure/prod; sudo docker compose --env-file ~/$REMOTE/.env up -d --build --remove-orphans; sudo docker image prune -f >/dev/null; sudo docker builder prune -af --filter until=72h >/dev/null"

DC="sudo docker compose -f ~/$REMOTE/app/infrastructure/prod/docker-compose.yml --env-file ~/$REMOTE/.env"

# Un `npm run` dentro del contenedor de la app. `-T` y `</dev/null`: que no se coma la entrada estándar del ssh.
# Enseña solo su última línea (el resumen); si falla, enseña el final de la salida y aborta el despliegue.
run_in_app() {
  local script="$1" out
  echo "→ npm run $script"
  if ! out="$(ssh "$HOST" "$DC exec -T app npm run $script" </dev/null 2>&1)"; then
    echo "$out" | tail -n 20
    echo "✗ Ha fallado «npm run $script» en el servidor. La app está arrancada con $REV, pero el catálogo puede estar a medias."
    echo "  Repítelo a mano: ssh $HOST '$DC exec -T app npm run $script'"
    exit 1
  fi
  echo "  $(echo "$out" | grep -v '^[[:space:]]*$' | tail -n 1)"
}

echo "→ Esperando a que responda"
UP=0
for i in $(seq 1 40); do
  if ssh "$HOST" "$DC exec -T app node -e \"fetch('http://127.0.0.1:4200/api/health').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))\"" </dev/null 2>/dev/null; then
    UP=1
    break
  fi
  sleep 3
done
if [ "$UP" != 1 ]; then
  echo "✗ No responde. Mira los logs: ssh $HOST '$DC logs --tail 80 app'"
  exit 1
fi

# Catálogo al día: primero la semilla (alimentos y ejercicios base) y después las etiquetas de lo que quede sin revisar.
run_in_app db:seed
run_in_app catalogo:etiquetas

echo "✓ Desplegado $REV"
