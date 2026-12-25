#!/usr/bin/env bash
set -euo pipefail
umask 077
[[ "${KB_AI_TOKEN:?}" =~ ^[A-Za-z0-9_-]{32,}$ ]] || exit 1
cat >/tmp/nginx.conf <<EOF
worker_processes 1;
pid /tmp/nginx.pid;
error_log /dev/stderr warn;
events { worker_connections 256; }
http {
  access_log off;
  client_body_temp_path /tmp/client;
  proxy_temp_path /tmp/proxy;
  fastcgi_temp_path /tmp/fastcgi;
  uwsgi_temp_path /tmp/uwsgi;
  scgi_temp_path /tmp/scgi;
  server {
    listen ${PORT:-10000};
    client_max_body_size 8k;
    location = /health { proxy_pass http://127.0.0.1:11434/api/version; }
    location = /api/generate {
      if (\$http_authorization != "Bearer $KB_AI_TOKEN") { return 403; }
      if (\$request_method != POST) { return 405; }
      proxy_set_header Authorization "";
      proxy_set_header Host localhost;
      proxy_pass http://127.0.0.1:11434;
    }
    location / { return 404; }
  }
}
EOF
unset KB_AI_TOKEN
ollama serve &
nginx -c /tmp/nginx.conf -g 'daemon off;' &
wait -n
exit 1
