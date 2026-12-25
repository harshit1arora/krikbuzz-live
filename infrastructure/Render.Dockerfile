FROM node:22-bookworm-slim AS build
WORKDIR /app
COPY package*.json ./
COPY apps/ apps/
COPY packages/ packages/
COPY infrastructure/build.mjs infrastructure/build.mjs
COPY tsconfig.json ./
RUN npm ci --no-audit --no-fund && npm run build && npm prune --omit=dev --no-audit --no-fund

FROM node:22-bookworm-slim
RUN apt-get update && apt-get install -y --no-install-recommends nginx redis-server tini && rm -rf /var/lib/apt/lists/*
WORKDIR /app
COPY --from=build /app/node_modules node_modules/
COPY --from=build /app/dist dist/
COPY --from=build /app/packages/database/migrations packages/database/migrations/
COPY --from=build /app/apps/web/dist public/
COPY infrastructure/nginx.conf site.conf
COPY infrastructure/render-start.sh infrastructure/relay.mjs ./
USER node
EXPOSE 10000
ENTRYPOINT ["tini","-g","--","bash","render-start.sh"]
