#!/bin/sh
set -e

echo "==> Applying database migrations"
npx prisma migrate deploy

# Seeding is idempotent (upserts), so it is safe on every boot. It creates the
# first admin only when SEED_ADMIN_PASSWORD is set.
echo "==> Seeding reference data"
npx tsx prisma/seed.ts || echo "!! Seed step failed; continuing to start the server."

echo "==> Starting"
exec "$@"
