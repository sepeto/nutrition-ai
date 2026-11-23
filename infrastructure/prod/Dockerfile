# Imagen de producción: API (Fastify, vía tsx) y web (Next) en UN contenedor. La API escucha en 127.0.0.1:4200
# dentro del contenedor y solo la web (3200) es alcanzable, por Caddy. Es el mismo modelo que en local (DECISIONES §13).
# Se construye en el servidor: las dependencias se descargan allí, para Linux ARM, con `npm ci`.
FROM node:26-bookworm-slim

# openssl: lo necesita el motor de Prisma. ca-certificates: llamadas HTTPS a Anthropic y Open Food Facts.
# ffmpeg: convierte las notas de voz (webm/opus, mp4/aac) a PCM para la transcripción.
RUN apt-get update && apt-get install -y --no-install-recommends openssl ca-certificates ffmpeg \
  && rm -rf /var/lib/apt/lists/*

WORKDIR /app

# 1) Dependencias primero (capa en caché mientras no cambien los package.json).
COPY package.json package-lock.json ./
COPY shared/package.json shared/
COPY database/package.json database/
COPY services/package.json services/
COPY harness/package.json harness/
COPY apps/api/package.json apps/api/
COPY apps/web/package.json apps/web/
RUN npm ci --no-audit --no-fund

# 2) Código, cliente de Prisma y build de la web.
COPY . .
RUN npx prisma generate --schema database/prisma/schema.prisma \
  && NEXT_TELEMETRY_DISABLED=1 npm run build -w @nutrition/web

# Carpetas que escribe la app (montadas como volúmenes en el compose).
RUN mkdir -p data/uploads data/models logs harness/workspace/.claude/rules/learned /home/node/.claude \
  && chown -R node:node /app /home/node
USER node
ENV NODE_ENV=production NEXT_TELEMETRY_DISABLED=1 HOME=/home/node

EXPOSE 3200
# Al arrancar: aplica migraciones pendientes y levanta API + web. Si una de las dos cae, cae el contenedor y Docker lo reinicia.
CMD ["sh", "-c", "npx prisma migrate deploy --schema database/prisma/schema.prisma && exec npx concurrently -k -n api,web 'tsx apps/api/src/server.ts' 'npm run start -w @nutrition/web'"]
