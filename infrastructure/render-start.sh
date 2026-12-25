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
# No externally reachable inference endpoint. Keep scoring alive if inference fails.
unset KB_WORKER_SECRET
if [[ -z "${KB_LOCAL_AI:-}" ]]; then
  export KB_LOCAL_AI=http://127.0.0.1:11434 KB_EMBEDDED_MODEL=1
  (unset DATABASE_URL JWT_SECRET; while true; do GOMAXPROCS=1 nice -n 15 ollama serve || true; sleep 5; done) &
fi
trap 'for pid in $(jobs -pr); do kill "$pid" 2>/dev/null || true; done' EXIT
trap 'exit 0' TERM INT
redis-server --bind 127.0.0.1 --save "" --appendonly no --maxmemory 48mb --maxmemory-policy noeviction &
node dist/migrate.mjs
wait_for_port() {
  for ((attempt=0;attempt<60;attempt++)); do
    if (echo >/dev/tcp/127.0.0.1/"$1") 2>/dev/null; then return; fi
    kill -0 "$2" || return 1
    sleep 1
  done
  return 1
}
PORT=4300 node dist/server.mjs &
wait_for_port 4300 "$!"
PORT=4302 node dist/server.mjs &
wait_for_port 4302 "$!"
KB_SIM_RETENTION=72h PORT=4301 node dist/worker.mjs &
wait_for_port 4301 "$!"
nginx -c /tmp/nginx.conf -g 'daemon off;' &
wait -n
exit 1
