#!/usr/bin/env bash
set -euo pipefail
[[ $EUID -eq 0 ]] || { echo 'Run this installer with sudo.' >&2; exit 1; }
archive=$(realpath -- "${1:?Provide the application archive}")
app=/opt/social-advocate
svc=social-advocate
cloud-init status --wait
if ! getent passwd "$svc" >/dev/null; then
  useradd --system --user-group --no-create-home --shell /usr/sbin/nologin "$svc"
fi
install -d -m 0755 "$app"
tar --extract --gzip --file "$archive" --directory "$app" --no-same-owner --no-same-permissions
cd "$app"
npm ci --omit=dev --ignore-scripts
install -d -o "$svc" -g "$svc" -m 0700 db uploads
if [[ ! -f db/data.json ]]; then
  read -rsp 'New demo admin password (16–72 bytes): ' password
  printf '\n'
  NODE_ENV=production INIT_ADMIN_PASSWORD="$password" node server/initDb.js
  unset password
fi
chown "$svc:$svc" db/data.json
chmod 0600 db/data.json
if [[ ! -e /etc/social-advocate.env ]]; then
  (umask 077; printf 'JWT_SECRET=%s\n' "$(node -e 'process.stdout.write(require("crypto").randomBytes(32).toString("hex"))')" > /etc/social-advocate.env)
fi
install -d -m 0755 /etc/systemd/system/social-advocate.service.d
cat > /etc/systemd/system/social-advocate.service.d/user.conf <<'EOF'
[Service]
User=social-advocate
Group=social-advocate
NoNewPrivileges=true
UMask=0077
EnvironmentFile=/etc/social-advocate.env
Environment=OBJECT_STORAGE_FRONTEND=1
EOF
systemctl daemon-reload
systemctl enable "$svc"
systemctl restart "$svc"
for attempt in {1..20}; do
  if node -e 'require("node:http").get("http://127.0.0.1:3000/health", res => { res.resume(); process.exitCode = res.statusCode === 200 ? 0 : 1; }).on("error", () => { process.exitCode = 1; });'; then
    echo 'Application health check: OK'
    exit 0
  fi
  sleep 1
done
systemctl --no-pager status "$svc" >&2 || true
exit 1
