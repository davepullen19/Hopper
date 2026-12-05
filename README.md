# Hopper 🍺

A lean brewery **production + inventory** MVP. Not an ERP — it does production
batches, inventory, finished goods and sales orders, and nothing else.

**Core principle:** every operational action creates either a **batch event** or
a **stock movement**. Inventory quantity is never changed silently — every change
is an immutable `StockMovement` row, and the cached `currentQuantity` is updated
in the same transaction.

## Stack

- **Next.js (App Router)** + **TypeScript**, React Server Components + **Server Actions**
- **PostgreSQL** + **Prisma ORM**
- **Tailwind CSS** + **shadcn/ui** (Radix primitives)
- **React Hook Form** + **Zod** for forms & validation
- **TanStack Table** for admin tables
- Vercel-ready

## Features

| Area | What it does |
|------|--------------|
| **Dashboard** | Active batches, low inventory, finished goods available, orders awaiting stock, recent movements |
| **Products** | CRUD — name, style, SKU, package type, unit size, active flag |
| **Recipes** | CRUD — linked product, target volume, ingredient lines with quantities |
| **Inventory** | Raw / packaging / finished goods. Manual stock movements. Low-stock flags |
| **Stock Movements** | Immutable ledger with type/quantity/reference filters |
| **Batches** | CRUD + actions: start, consume ingredients (scaled by recipe), change status, record yield, package into finished goods, add note — each writes a batch event |
| **Customers** | CRUD |
| **Orders** | CRUD + actions: confirm, allocate stock, fulfill, cancel. Allocation removes finished goods via stock movements; cancelling returns them |

## Getting started (local)

### 1. Prerequisites
- Node.js 18+ (tested on Node 20/25)
- A PostgreSQL database

Quick local Postgres with Docker:

```bash
docker run --name hopper-db -e POSTGRES_PASSWORD=postgres \
  -e POSTGRES_DB=hopper -p 5432:5432 -d postgres:16
```

### 2. Install & configure

```bash
npm install
cp .env.example .env   # then edit DATABASE_URL if needed
```

`.env`:
```
DATABASE_URL="postgresql://postgres:postgres@localhost:5432/hopper?schema=public"
```

### 3. Create the schema & seed

```bash
npm run db:push     # push the Prisma schema to the database
npm run db:seed     # load example brewery data
```

> Prefer migrations? Use `npm run db:migrate` instead of `db:push`.

### 4. Run

```bash
npm run dev
```

Open http://localhost:3000.

### Handy scripts

| Script | Purpose |
|--------|---------|
| `npm run dev` | Start the dev server |
| `npm run build` | `prisma generate` + production build |
| `npm run db:push` | Sync schema to DB (no migration history) |
| `npm run db:migrate` | Create & apply a dev migration |
| `npm run db:seed` | Seed example data |
| `npm run db:reset` | Drop, re-migrate and re-seed |
| `npm run db:studio` | Open Prisma Studio |

## iOS API

The native client uses the same Hopper accounts and database as the web app. Use
the deployed HTTPS origin on an iPhone. The local server at
`http://localhost:3000` is available from the development Mac.

| Method and path | Request | Response |
|-----------------|---------|----------|
| `POST /api/v1/auth/sign-in` | JSON with `email` and `password` | `accessToken`, `tokenType`, `expiresIn` (seconds), and `user` with `id`, `name`, `email`, and `role` |
| `GET /api/v1/inventory` | Optional `q` (name search), `type`, `limit`, and `offset` | Inventory items with quantities and units |
| `GET /api/v1/batches` | Optional `limit` and `offset` | Planned, brewed, fermenting, and conditioning batches |
| `POST /api/v1/batches` | JSON with `code`, `name`, `plannedVolume` (liters), and optional `vessel` and `notes` | 201 with the new planned batch's `id` |
| `GET /api/v1/tanks?code=FV-03` | Permanent vessel code | Current batch and available planned batches |
| `POST /api/v1/tanks` | JSON with `vessel` and `batchId` | Starts the planned batch in the selected tank |
| `GET /api/v1/dispatch?lot=<id>` | Packaging lot ID | Batch, cask or keg product, and matching allocated orders |
| `POST /api/v1/dispatch` | JSON with a client-generated UUID `id`, `orderId`, `lotId`, and whole-unit `quantity` | Records the lot and quantity against the order |

Send `Authorization: Bearer <accessToken>` on inventory and batch requests.
Owners, admins, and brewers can create batches. Other roles receive 403, and
an existing batch code returns 409. Store the
token in the iOS Keychain and prompt for sign-in again after expiry. List
responses use `{ "items": [...], "nextOffset": null }`; pass a non-null
`nextOffset` as the next request's `offset`. The default page size is 50,
with a maximum of 100. Dates are ISO 8601 strings.

Errors use `{ "error": { "code": "...", "message": "..." } }`. Invalid
input returns 400, and invalid credentials or bearer tokens return 401.
Apply sign-in rate limiting at the hosting layer before exposing the API publicly.

### Labels and dispatch

- In **Settings → Brewery setup**, register each tank with a permanent code,
  name, and capacity. Use the same code for any existing tank label. Print a
  permanent QR label from the register and put it on the tank. Scan it from
  the iPhone app's **Scan** tab to view the current batch or start a planned
  batch in an empty tank that is in service.
- After packaging casks or kegs, open the batch's **Packaging lot labels** and
  print a copy of the appropriate label for each unit. All units in the same
  packaging lot share the same label.
- Allocate the customer order in Hopper. Scan the lot label on the iPhone,
  select the order, and enter the number of units going out. The order and lot
  pages show the dispatch record. Allocation already deducts stock, so the
  scan records traceability. Use **Fulfill** on the order to complete it.
### Brewery workspaces

A new brewery owner can use **Set up a new brewery** on the web sign-in page.
Owners and admins add teammates in **Settings → Team** and set their initial
password. Team members use the same credentials in the web and iPhone apps.
Each login belongs to one brewery. The team can reuse codes and SKUs that other
breweries already use.

For an existing single-brewery database, stop the older application, take a
database backup, and apply the upgrade before starting this version:

```bash
npx prisma db execute --schema prisma/schema.prisma --file prisma/upgrades/multi-company.sql
npx prisma generate
```

The SQL upgrade expects the previous schema with tanks, dispatch and code
prefixes. It assigns all existing operational data to the original company,
keeps human-readable codes, and enables its legacy tank labels. It rolls back
if more than one company profile already exists so company ownership can be
assigned explicitly. For a new empty database, use `npm run db:push`.

Newly printed tank labels identify the brewery as well as the tank. The
original brewery can keep using its previously printed labels.

For an existing database, add the planned packaging date before deploying the
updated dashboard:

```bash
npx prisma db execute --schema prisma/schema.prisma --file prisma/upgrades/planned-packaging-date.sql
```

For container tracking on an existing database, apply the additive upgrade:

```bash
npx prisma db execute --schema prisma/schema.prisma --file prisma/upgrades/container-tracking.sql
```

In **Containers**, register each reusable cask or keg and print its QR label
from a Hopper URL reachable by the crew's phones. Scan with the phone camera to
open the container in Hopper web. Record a fill against an existing packaging
lot, dispatch to an allocated order, and record the empty return when it comes
back. The order and container history link to each other. Packaging and order
allocation continue to record the beer quantities.

For Leads on an existing database, apply the additive upgrade:

```bash
npx prisma db execute --schema prisma/schema.prisma --file prisma/upgrades/leads.sql
```

For packaging targets and tank cleaning on an existing database, apply:

```bash
npx prisma db execute --schema prisma/schema.prisma --file prisma/upgrades/production-workflow.sql
```

## Data model

10 models, all in `prisma/schema.prisma`:

`Product` · `Recipe` · `RecipeIngredient` · `InventoryItem` · `StockMovement` ·
`Batch` · `BatchEvent` · `Customer` · `Order` · `OrderLineItem`

**Inventory accounting.** `StockMovement.quantity` is a **signed delta** applied
to `InventoryItem.currentQuantity`. The sum of an item's movement quantities
equals its current quantity, so the ledger is the source of truth and the cached
quantity is just a fast read. The single helper `recordMovement()`
(`src/lib/inventory.ts`) is the only code path that mutates inventory, always
inside a transaction.

Movement sign rules:
- **In (+):** `PURCHASE`, `RETURN`, `PRODUCE`
- **Out (−):** `CONSUME`, `PACKAGE`, `ALLOCATE`
- **`ADJUSTMENT`:** signed exactly as entered (can be + or −)

## Project structure

```
prisma/
  schema.prisma        # all 10 models
  seed.ts              # example brewery data
src/
  app/
    page.tsx           # dashboard
    products/ recipes/ inventory/ stock-movements/
    batches/  batches/[id]/        # list + detail with actions
    customers/ orders/ orders/[id]/
    actions/           # server actions per domain
  components/
    ui/                # shadcn/ui primitives
    layout/app-shell   # sidebar + mobile nav
    data-table, page-header, status-badge, ...
  lib/
    db.ts              # Prisma client singleton
    inventory.ts       # recordMovement() + signedDelta()
    validations.ts     # Zod schemas (mirror Prisma enums)
    action-result.ts, utils.ts, nav.ts
```

## Deploying to Vercel

1. Push this repo to GitHub/GitLab.
2. **Provision Postgres** — Vercel Postgres, Neon, or Supabase all work.
3. In the Vercel project, set environment variables:
   - `DATABASE_URL` — your connection string.
   - `DIRECT_URL` *(only if your provider uses a connection pooler, e.g. Neon/Supabase)* —
     the non-pooled URL. Then uncomment `directUrl` in `prisma/schema.prisma`.
4. **Build command:** the default `npm run build` already runs `prisma generate`.
5. **Apply the schema** to the production DB once, from your machine pointed at the
   prod `DATABASE_URL`:
   ```bash
   npx prisma migrate deploy   # if using migrations
   # or
   npx prisma db push          # if using db push
   npm run db:seed             # optional: demo data
   ```
   (Or run these in a Vercel deploy/post-deploy step.)
6. Deploy. Pages are `force-dynamic`, so they render per-request against the DB.

## Notes & deliberate non-goals

There is **no authentication** — this is a single-tenant internal admin demo.
Add auth (e.g. Auth.js) before exposing it publicly.

Explicitly **out of scope** (by design): accounting, tax/duty reporting, delivery
routing, CRM automation, third-party integrations, AI features, multi-tenant SaaS,
and payments.

See [`TODO.md`](./TODO.md) for the future-features backlog.
