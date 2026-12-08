#!/bin/sh
# Start von betrieb-innen und betrieb-kunde im Dev-Container (compose.override.yml). Wie deploy/dev/start.sh, aber ohne
# Haben-Migrationen und mit dem Dev-Server von Betrieb auf BETRIEB_PORT.
set -eu

# Als root nur die Volumes dem Benutzer bun geben und dann als bun weiter (Volumes gehören sonst root oder einer alten ID)
if [ "$(id -u)" = 0 ]; then
  # /daten: Volume für die Fotos der Kunden (BETRIEB_DATEIEN), sonst kann der Dev-Server dort nichts anlegen
  for dir in /app/node_modules /app/apps/*/node_modules /app/packages/*/node_modules /home/bun/.cache /daten; do
    if mountpoint -q "$dir" && [ "$(stat -c %u:%g "$dir")" != "$(id -u bun):$(id -g bun)" ]; then chown -R bun:bun "$dir"; fi
  done
  HOME=/home/bun exec setpriv --reuid=bun --regid=bun --init-groups sh "$0" "$@"
fi

# Nur ein Dienst installiert; zwei Installationen gleichzeitig würden sich in den Volumes stören
if [ "${BETRIEB_INSTALL:-}" = 1 ]; then
  (cd /app && bun install --frozen-lockfile)
  # Platzhalter nur für die Entwicklung; das echte Token steht in apps/betrieb/.env (nicht im Repository)
  export HABEN_API_TOKEN="${HABEN_API_TOKEN:-platzhalter-token-nur-fuer-die-entwicklung}"
fi

cd /app/apps/betrieb
exec bun --bun vite dev --host 0.0.0.0 --port "$BETRIEB_PORT"
