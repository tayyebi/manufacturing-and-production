#!/bin/sh
set -e

# The CLIs are invoked by their real paths rather than through npx. The runner
# stage copies the packages but not node_modules/.bin, and npx responds to a
# missing bin by trying to download the package -- which fails, slowly and with
# a misleading "not found", on a machine with no network access to the registry.
PRISMA="node /app/node_modules/prisma/build/index.js"
TSX="node /app/node_modules/tsx/dist/cli.mjs"

echo "==> Applying database migrations"
$PRISMA migrate deploy

# Seeding is idempotent (upserts), so it is safe on every boot. It creates the
# first admin only when SEED_ADMIN_PASSWORD is set.
echo "==> Seeding reference data"
$TSX prisma/seed.ts || echo "!! Seed step failed; continuing to start the server."

echo "==> Starting"
exec "$@"
