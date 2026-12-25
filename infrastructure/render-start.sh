#!/usr/bin/env bash
set -euo pipefail
cd /app
: "${DATABASE_URL:?}" "${JWT_SECRET:?}" "${RENDER_EXTERNAL_URL:?}"
export HOST=127.0.0.1 WEB_ORIGINS="$RENDER_EXTERNAL_URL" TRUST_GATEWAY=true
export REDIS_URL=redis://127.0.0.1:6379
export NODE_ENV=production
# Only the managed edge port accepts external traffic.
sed -e 's/api:4300/127.0.0.1:4300/' -e 's/api2:4300/127.0.0.1:4302/' \
    -e "s/listen 80;/listen ${PORT:-10000};/" \
    -e 's@/usr/share/nginx/html@/app/public@' /app/site.conf >/tmp/site.conf
cat >/tmp/nginx.conf <<'EOF'
worker_processes 1;
pid /tmp/nginx.pid;
error_log /dev/stderr warn;
events { worker_connections 4096; }
http {
  include /etc/nginx/mime.types;
  access_log off;
  client_body_temp_path /tmp/client;
  proxy_temp_path /tmp/proxy;
  fastcgi_temp_path /tmp/fastcgi;
  uwsgi_temp_path /tmp/uwsgi;
  scgi_temp_path /tmp/scgi;
  include /tmp/site.conf;
}
EOF
if [[ -n "${KB_WORKER_SECRET:-}" ]]; then
  export KB_LOCAL_AI=http://127.0.0.1:11435
  node relay.mjs &
  unset KB_WORKER_SECRET
  sed -i '/^  location = \/ws/i\  location = /_model { access_log off; proxy_pass http://127.0.0.1:11435; proxy_http_version 1.1; proxy_set_header Upgrade $http_upgrade; proxy_set_header Connection "upgrade"; proxy_read_timeout 75s; }' /tmp/site.conf
fi
trap 'jobs -pr | xargs -r kill' EXIT
trap 'exit 0' TERM INT
redis-server --bind 127.0.0.1 --save "" --appendonly no --maxmemory 48mb --maxmemory-policy noeviction &
node dist/migrate.mjs
PORT=4301 node dist/worker.mjs &
PORT=4300 node dist/server.mjs &
PORT=4302 node dist/server.mjs &
nginx -c /tmp/nginx.conf -g 'daemon off;' &
wait -n
exit 1
