FROM node:22-bookworm-slim AS dependencies
WORKDIR /app
COPY package*.json ./
COPY apps/web/package.json apps/web/
COPY apps/server/package.json apps/server/
COPY apps/worker/package.json apps/worker/
COPY packages/config/package.json packages/config/
COPY packages/database/package.json packages/database/
COPY packages/shared/package.json packages/shared/
COPY packages/ui/package.json packages/ui/
RUN npm ci --no-audit --no-fund
FROM dependencies AS build
COPY . .
RUN npm run build

FROM dependencies AS prod
RUN npm prune --omit=dev --no-audit --no-fund

FROM node:22-bookworm-slim AS runtime
WORKDIR /app
ENV NODE_ENV=production
COPY --from=prod /app/node_modules ./node_modules
COPY --from=build /app/dist ./dist
COPY --from=build /app/packages/database/migrations ./packages/database/migrations
RUN install -d -m 700 -o node -g node /app/keys
USER node
CMD ["node","dist/server.mjs"]

FROM nginx:alpine AS frontend
COPY infrastructure/nginx.conf /etc/nginx/conf.d/default.conf
COPY --from=build /app/apps/web/dist /usr/share/nginx/html


