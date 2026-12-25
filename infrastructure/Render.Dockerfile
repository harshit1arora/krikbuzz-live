FROM node:22-bookworm-slim AS build
WORKDIR /app
COPY package*.json ./
COPY apps/ apps/
COPY packages/ packages/
COPY infrastructure/build.mjs infrastructure/build.mjs
COPY tsconfig.json ./
RUN npm ci --no-audit --no-fund && npm run build && npm prune --omit=dev --no-audit --no-fund

FROM ollama/ollama:0.13.5 AS weights
ENV OLLAMA_HOST=127.0.0.1:11434 OLLAMA_MODELS=/weights
RUN ollama serve >/tmp/boot.log 2>&1 & pid=$!; sleep 3; ollama pull smollm2:135m-instruct-q4_K_M && kill "$pid" && test -f /weights/blobs/sha256-8030f04528538d47bda434f6f0bdf3952c40a58123e4d5e755332f23731a8684

FROM node:22-trixie-slim
COPY --from=weights /usr/bin/ollama /usr/bin/ollama
COPY --from=weights /usr/lib/ollama/libggml* /usr/lib/ollama/
COPY --from=weights --chown=node:node /weights /weights
ENV OLLAMA_MODELS=/weights OLLAMA_HOST=127.0.0.1:11434 OLLAMA_NUM_PARALLEL=1 OLLAMA_MAX_LOADED_MODELS=1 OLLAMA_NO_CLOUD=1
RUN apt-get update && apt-get install -y --no-install-recommends nginx redis-server tini && rm -rf /var/lib/apt/lists/*
WORKDIR /app
COPY --from=build /app/node_modules node_modules/
COPY --from=build /app/dist dist/
COPY --from=build /app/packages/database/migrations packages/database/migrations/
COPY --from=build /app/apps/web/dist public/
COPY infrastructure/nginx.conf site.conf
COPY infrastructure/render-start.sh ./
USER node
EXPOSE 10000
ENTRYPOINT ["tini","-g","--","bash","render-start.sh"]
