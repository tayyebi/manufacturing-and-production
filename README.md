# Manufacturing & Production

An online ordering system for made-to-order parts. A customer uploads a part file,
the server measures it and prices it on the spot, and the order lands in a staff
queue that tracks it through to shipped.

Built for **3D printing** first, but the data model and pricing are organised
around a `ServiceType`, so adding CNC milling or laser cutting later means
seeding a row and writing one quote engine — not reshaping the schema.

- **No customer accounts.** Guest checkout; each order gets an unguessable
  tracking URL.
- **No online payments.** Orders are submitted and confirmed out of band. The
  payment step has a clean seam at the `ACCEPTED` transition.
- **Self-hosted.** One Next.js app, one Postgres, one volume for uploads.

---

## Quick start

```bash
./scripts/setup.sh
docker compose up --build -d
```

The wizard walks through each setting, validates it as you go, generates the
secrets, and writes `.env` **only once every step has passed** — including a
final check that `docker compose` accepts the result. A run you abandon or that
fails validation leaves nothing behind, and an existing `.env` is backed up
rather than replaced.

```
./scripts/setup.sh              # interactive
./scripts/setup.sh --defaults   # non-interactive, everything generated
./scripts/setup.sh --force      # replace an existing .env
```

Prefer to write it yourself? `.env.example` documents every variable.

The app comes up on <http://localhost:9235>. The entrypoint applies migrations
and seeds the catalogue on every boot, both idempotent.

Set `SEED_ADMIN_EMAIL` and `SEED_ADMIN_PASSWORD` before the first boot to create
the staff login; sign in at `/admin`. The seed never overwrites an existing
admin's password, so those variables can be removed afterwards.

### Local development

**The database port is not published.** Postgres is reachable only from inside
the compose network, at `db:5432`. That is deliberate: a published database port
on a server is exposed to whatever can reach that host, and default credentials
plus an open Postgres port is a routinely scanned-for combination.

To run the app on the host against the containerised database, publish the port
locally with an override file. It is gitignored, so it never reaches the server:

```yaml
# docker-compose.override.yml
services:
  db:
    ports:
      # Loopback only -- "5433:5432" without the address binds to every interface.
      - "127.0.0.1:5433:5432"
```

Then:

```bash
docker compose up -d db
npm install
npx prisma migrate dev
npm run seed
npm run dev
```

For a one-off query without publishing anything, use the container directly:

```bash
docker compose exec db psql -U manufacturing -d manufacturing
```

### Serving a domain

The app is domain-agnostic. Leave `APP_URL` unset and it takes its public origin
from the request, so the same image serves `localhost:9235`, a staging host and
production without a rebuild. Your proxy needs to forward two headers:

```nginx
location / {
    proxy_pass http://127.0.0.1:9235;
    proxy_set_header Host              $host;
    proxy_set_header X-Forwarded-Host  $host;
    proxy_set_header X-Forwarded-Proto $scheme;   # required for HTTPS
    proxy_set_header X-Forwarded-For   $proxy_add_x_forwarded_for;
}
```

`X-Forwarded-Proto` matters twice over: it decides whether session cookies are
marked `secure`, and it puts the right scheme in emailed tracking links. Without
it an HTTPS deployment emails `http://` links; with it wrongly set on a
plain-HTTP deployment, the login cookie is never returned and signing in appears
to fail silently.

**When to set `APP_URL` anyway.** The fallback trusts the forwarded host, so a
forged `Host` on an order placed with someone else's email address could put an
attacker's domain into that person's confirmation link. Behind a proxy that
rewrites the header this cannot happen. If the app is reachable directly from
untrusted networks, set `APP_URL` to pin the origin.

---

## Commands

| Command | What it does |
| --- | --- |
| `npm run dev` | Development server |
| `npm run build` | Production build (runs `prisma generate` first) |
| `npm test` | Unit tests — geometry, pricing, orders, auth |
| `npm run typecheck` | `tsc --noEmit` |
| `npm run db:migrate` | Create and apply a migration |
| `npm run db:deploy` | Apply pending migrations (production) |
| `npm run seed` | Seed catalogue, settings, first admin — idempotent |
| `npm run sweep` | Delete staged uploads that never became an order |

`npm run sweep` is worth a nightly cron entry: the quote builder uploads a file
as soon as it is dropped, so every abandoned session leaves bytes behind.

---

## How a price is calculated

Everything happens **server-side**. The browser uploads bytes and receives a
price; it never measures or prices anything itself, so a tampered client cannot
manufacture a number. Order creation re-runs the same code path, so the price
shown and the price stored cannot diverge.

**1. Measure** (`src/lib/geometry/`) — a dependency-free parser for binary STL,
ASCII STL and OBJ. One pass computes volume (signed-tetrahedron sum), surface
area, bounding box, and whether the mesh is closed.

Closedness matters: an open mesh has no interior, so its volume — and any price
derived from it — is meaningless. It is detected by XOR-accumulating a hash of
every undirected edge, which returns to zero only when each edge is used an even
number of times. That is O(1) memory at any mesh size. An open mesh is never
auto-priced; it is flagged for a human.

**2. Price** (`src/lib/quoting/`) — for 3D printing:

```
shell        = min(volume, surfaceArea × wallThickness)
printed      = shell + (volume − shell) × infill
material     = printed × density × pricePerGram
hours        = printed / throughput + layers × secondsPerLayer / 3600
machine      = hours × hourlyRate × material.timeMultiplier
lineTotal    = setupFee + (material + machine + finishing) × qty × discount
```

Setup is charged once per line, not per unit — which is what makes a longer run
cheaper per part.

> **On the time estimate.** The material term is physical and should be close to
> reality. The machine-time term is a heuristic, not a slice: volume over a
> throughput figure plus a fixed cost per layer. It responds correctly to layer
> height and part height and lands in the right order of magnitude, but it cannot
> know about travel moves, supports, or geometry-specific slowdowns. Tune
> `throughputCm3PerHour` and `secondsPerLayer` per machine against a few real
> jobs in `/admin/processes`. Replacing this with a real slicer (shelling out to
> PrusaSlicer and reading its estimate) means rewriting `estimateHours` and
> nothing else.

**Quantity pricing is provably monotonic.** Applied naively, tier boundaries are
a trap — at plausible rates 24 units cost *more* than 25, so a customer is
punished for ordering fewer parts. Instead we quote the cheapest total available
at the ordered quantity *or any higher tier*, and tell the customer they can have
the extra parts for free. Test `tests/quoting.test.ts` sweeps 1–120 to prove the
price never falls as quantity rises.

**Money is never a float.** Computed amounts are integers in the currency's minor
unit; operator-entered rates stay fractional until a single rounding step at the
end. Currencies with no minor unit (IRR, JPY) are handled.

---

## Adding a manufacturing service

1. Seed a `ServiceType` row with a new `key`.
2. Add `Process` and `Material` rows referencing it.
3. Write an engine implementing `QuoteEngine` in
   `src/lib/quoting/engines/`.
4. Register it in the `ENGINES` map in `src/lib/quoting/index.ts`.

Nothing else changes. A service with no registered engine is shown as "coming
soon" and cannot be ordered.

---

## Security

- Uploads: size cap, extension allowlist, and a signature check that rejects
  archives, executables and documents wearing a `.stl` name. Parsing is the real
  gate — a file that will not parse never becomes an order line.
- Storage keys are generated. A customer's filename is metadata only and is never
  used as a path; key resolution refuses to escape the storage root.
- Part files live outside the web root and are served only through
  `/api/files/[id]`, which requires a staff session. They are customer IP.
- Passwords are scrypt with a per-user salt, compared in constant time. A missing
  account and a wrong password take the same time to answer.
- Sessions are stateless signed cookies (`httpOnly`, `sameSite=lax`, `secure` in
  production). Every request re-checks the database, so deactivating a user bites
  immediately.
- Tracking tokens are 32 characters of CSPRNG output and grant read-only access
  to one order. The `/track` lookup form requires reference **and** email.
- Rate limits on upload, quote, order, login and lookup.

Rate limiting is in-memory, which suits the single-instance deployment this app
targets. Running more than one replica needs it moved to Redis or Postgres.

---

## Configuration

All configuration is environment variables — see `.env.example`. `APP_SECRET`
signs session cookies; rotating it logs every admin out.

With `SMTP_HOST` unset, mail is logged to the console instead of being sent, so
development and CI need no mail server.

Shop-wide values that operators change often — currency, tax, shipping, minimum
order, lead-time note — live in the database and are edited at `/admin/settings`,
not in the environment.

---

## Not built yet

Online payments, customer accounts, slicer-based time estimates, 3MF/STEP
support, carrier shipping rates, multi-currency. Each has a named seam above so
it can be added without a rewrite.
