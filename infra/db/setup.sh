#!/usr/bin/env bash
# Provisions the coursebridge role and database on an already-running PostgreSQL server.
#
# Usage:
#   ./infra/db/setup.sh                 # prompts for the superuser password
#   PGPASSWORD=secret ./infra/db/setup.sh   # non-interactive
#
# Override the defaults with PGSUPERUSER (postgres), PGHOST (localhost), PGPORT (5432),
# or pass an explicit psql path as the first argument.
set -euo pipefail

PSQL="${1:-}"
if [ -z "$PSQL" ] || ! { command -v "$PSQL" >/dev/null 2>&1 || [ -x "$PSQL" ]; }; then
  PSQL=""
  for candidate in \
    "$(command -v psql 2>/dev/null || true)" \
    /Library/PostgreSQL/*/bin/psql \
    /Applications/Postgres.app/Contents/Versions/*/bin/psql \
    /opt/homebrew/bin/psql \
    /usr/local/bin/psql; do
    if [ -n "$candidate" ] && [ -x "$candidate" ]; then PSQL="$candidate"; break; fi
  done
fi

if [ -z "$PSQL" ]; then
  echo "Could not find psql. Pass its path: ./infra/db/setup.sh /path/to/psql" >&2
  exit 1
fi

HERE="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
SUPERUSER="${PGSUPERUSER:-postgres}"
HOSTNAME="${PGHOST:-localhost}"
PORT="${PGPORT:-5432}"

# Ask here rather than letting psql prompt: psql's own prompt reads straight from the
# terminal and is easy to skip past, which just yields "no password supplied".
if [ -z "${PGPASSWORD:-}" ]; then
  printf 'PostgreSQL password for superuser "%s": ' "$SUPERUSER" >&2
  read -r -s PGPASSWORD < /dev/tty
  printf '\n' >&2
  export PGPASSWORD
fi

if [ -z "$PGPASSWORD" ]; then
  echo "No password entered. Nothing was changed." >&2
  echo "If your server uses trust authentication, run: PGPASSWORD=x ./infra/db/setup.sh" >&2
  exit 1
fi

echo "Using $PSQL against $HOSTNAME:$PORT as $SUPERUSER"
"$PSQL" -v ON_ERROR_STOP=1 -U "$SUPERUSER" -h "$HOSTNAME" -p "$PORT" -d postgres -f "$HERE/init.sql"

echo
echo "Role and database ready. Now apply the schema:"
echo "  npm run db:migrate"
