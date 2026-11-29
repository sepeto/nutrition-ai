# Imagen de producción: API (Fastify, vía tsx) y web (Next) en UN contenedor. La API escucha en 127.0.0.1:4200
# dentro del contenedor y solo la web (3200) es alcanzable, por Caddy. Es el mismo modelo que en local (DECISIONES §13).
# Se construye en el servidor: las dependencias se descargan allí, para Linux ARM, con `npm ci`.
#
# Todo lo de /app se instala y compila YA como el usuario `node`. Antes se hacía como root y al final un
# `chown -R node:node /app`, que obligaba a Docker a guardar una segunda copia entera de la carpeta (1,3 GB en la
# imagen y otro tanto en la caché de construcción, en cada despliegue). Tampoco se dejan dentro las cachés de
# descarga de npm y Prisma ni la del compilador de Next: solo sirven mientras se construye.
FROM node:26-bookworm-slim

# openssl: lo necesita el motor de Prisma. ca-certificates: llamadas HTTPS a Anthropic y Open Food Facts.
# ffmpeg: convierte las notas de voz (webm/opus, mp4/aac) a PCM para la transcripción.
RUN apt-get update && apt-get install -y --no-install-recommends openssl ca-certificates ffmpeg \
  && rm -rf /var/lib/apt/lists/* \
  && mkdir -p /app && chown node:node /app

ENV HOME=/home/node NEXT_TELEMETRY_DISABLED=1
USER node
WORKDIR /app

# 1) Dependencias primero (capa en caché mientras no cambien los package.json).
COPY --chown=node:node package.json package-lock.json ./
COPY --chown=node:node shared/package.json shared/
COPY --chown=node:node database/package.json database/
COPY --chown=node:node services/package.json services/
COPY --chown=node:node harness/package.json harness/
COPY --chown=node:node apps/api/package.json apps/api/
COPY --chown=node:node apps/web/package.json apps/web/
RUN npm ci --no-audit --no-fund \
  && npm cache clean --force && rm -rf /home/node/.npm /home/node/.cache

# 2) Código, cliente de Prisma y build de la web. Después, las carpetas que escribe la app (montadas como
#    volúmenes en el compose) y fuera las cachés de construcción.
COPY --chown=node:node . .
RUN npx prisma generate --schema database/prisma/schema.prisma \
  && npm run build -w @nutrition/web \
  && rm -rf apps/web/.next/cache /home/node/.npm /home/node/.cache \
  && mkdir -p data/uploads data/models logs harness/workspace/.claude/rules/learned /home/node/.claude

ENV NODE_ENV=production

EXPOSE 3200
# Al arrancar: aplica migraciones pendientes y levanta API + web. Si una de las dos cae, cae el contenedor y Docker lo reinicia.
CMD ["sh", "-c", "npx prisma migrate deploy --schema database/prisma/schema.prisma && exec npx concurrently -k -n api,web 'tsx apps/api/src/server.ts' 'npm run start -w @nutrition/web'"]
