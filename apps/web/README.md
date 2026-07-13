# Plumbing Procurement Catalog Web

This repository is the independent procurement-catalog copy of the original
catalog/admin application. It keeps the public catalog, admin panel, API routes,
Prisma schema, migrations, seed/import logic, Telegram integration, and Vercel
deployment settings.

Procurement mode is always enabled in this copy. The public catalog does not
show the settings gear, the cart is always available after a variant is selected,
and the old manual procurement-mode toggle is not used.

## Local setup

```bash
pnpm -w install
pnpm --filter @plumbing/db run db:generate
pnpm --filter @plumbing/db run db:migrate
pnpm --filter @plumbing/web run dev
```

Open http://localhost:3000.

## Admin

- Sign in at `/login` with an admin phone + password.
- Manage taxonomy at `/admin/taxonomy`.
- Manage products at `/admin/products`.
- Manage customers at `/admin/customers`.
- Manage orders at `/admin/orders`.

## Seed data

```bash
pnpm --filter @plumbing/db run prisma:seed
```

## Taxonomy import

- Upload `.csv` or `.xlsx` files in `/admin/taxonomy`.
- CSV accepts both comma and semicolon delimiters.
- Use the “Download sample CSV” button as a starting template.

## Product images

The image upload endpoint uses S3-compatible storage. Set these env vars:

```
S3_ENDPOINT=
S3_REGION=auto
S3_BUCKET=
S3_ACCESS_KEY_ID=
S3_SECRET_ACCESS_KEY=
S3_PUBLIC_BASE_URL=
```

For default Cloudflare R2 public `*.r2.dev` URLs, product image URLs include the
bucket path, for example `${S3_PUBLIC_BASE_URL}/${S3_BUCKET}/products/...`.
If `S3_PUBLIC_BASE_URL` already includes a path such as `/plumbing-images`, it
will not be duplicated. Custom CDN domains keep the configured path exactly.
Product image fields accept http/https links, protocol-relative links,
root-relative paths, and `data:image/...` URLs. Data URLs and uploaded image
files are persisted to S3-compatible storage before the product record is saved.

## Environment variables

Set these in the new Vercel project and local `.env.local` as needed. Do not
reuse the original production `DATABASE_URL`.

```
DATABASE_URL
DATABASE_URL_TEST
AUTH_SECRET
SEED_ADMIN_PHONE
SEED_ADMIN_PASSWORD
SEED_CLIENTS_MANAGER_PHONE
SEED_CLIENTS_MANAGER_PASSWORD
NEXT_PUBLIC_PWA_AUTO_REFRESH
TELEGRAM_BOT_TOKEN
TELEGRAM_CHAT_ID
CRON_SECRET
INTERNAL_SECRET
S3_ENDPOINT
S3_REGION
S3_BUCKET
S3_ACCESS_KEY_ID
S3_SECRET_ACCESS_KEY
S3_PUBLIC_BASE_URL
WHATSAPP_PHONE_NUMBER_ID
WHATSAPP_BUSINESS_ACCESS_TOKEN
WHATSAPP_API_VERSION
WHATSAPP_RECIPIENTS
WHATSAPP_MODE
WHATSAPP_TEMPLATE_NAME_ORDER
WHATSAPP_TEMPLATE_LANG
```

## Procurement cart behavior

- Public catalog cart controls are always enabled.
- Cart state stays in browser `localStorage` and is also synchronized to the
  new database in `ProcurementCart` only when the user changes cart contents.
- `POST /api/telegram-order` sends the current cart to Telegram and only returns
  success after the Telegram job is `SENT`.
- If Telegram fails, the endpoint returns an error and the client does not clear
  the cart.
- Successful manual send preserves the existing client behavior: the browser
  cart is cleared after success.

## Procurement cart cron

Vercel Cron calls `GET /api/cron/procurement-cart` once per day. The endpoint is
protected by `CRON_SECRET`; send it as `Authorization: Bearer <CRON_SECRET>` for
manual checks.

The job sends a cart automatically only when:

- the persisted cart has items;
- no successful send happened in the last 7 days;
- the same cart snapshot hash was not already auto-sent.

On success it updates `lastSentAt`, `lastAutoSentAt`, and
`lastAutoSentHash`. On Telegram failure it records the error and leaves the cart
intact.

## Routes

Pages:

- `/` public catalogue
- `/catalogue` catalogue alias redirect
- `/login` admin sign in
- `/admin/taxonomy` taxonomy admin
- `/admin/products` products admin
- `/admin/customers` customers admin
- `/admin/orders` orders admin

The advanced storefront lives in the independent `../storefront` app. This web app should not expose storefront preview, shop, cart, favourites, checkout, or marketing homepage routes. See `docs/product-surfaces.md` for the catalogue/storefront separation.

API (admin routes require an admin session cookie):

- `GET /api/catalog?locale=en|ru|kg` catalog payload
- `POST /api/telegram-order` create order + trigger notifications
- `PUT /api/procurement-cart` synchronize current procurement cart snapshot
- `GET|POST /api/cron/procurement-cart` daily protected auto-send check
- `POST /api/auth/login` sign in
- `GET /api/auth/me` session info
- `POST /api/auth/logout` sign out
- `GET /api/admin/taxonomy` list taxonomy (`includeInactive=1` to include disabled)
- `GET /api/admin/taxonomy/export` download CSV
- `POST /api/admin/taxonomy/import-xlsx?mode=preview|sync` upload CSV/XLSX
- `POST /api/admin/taxonomy/categories` create category
- `PATCH /api/admin/taxonomy/categories/:id` update category
- `DELETE /api/admin/taxonomy/categories/:id` disable category + subcategories
- `POST /api/admin/taxonomy/subcategories` create subcategory
- `PATCH /api/admin/taxonomy/subcategories/:id` update subcategory
- `DELETE /api/admin/taxonomy/subcategories/:id` disable subcategory
- `GET /api/admin/products?q=&categoryId=&page=&pageSize=` list products
- `POST /api/admin/products` create product + variants
- `GET /api/admin/products/:id` product detail
- `PATCH /api/admin/products/:id` update product + variants
- `DELETE /api/admin/products/:id` disable product
- `POST /api/admin/products/upload-image` upload or resolve product image source
- `GET /api/admin/customers?q=&page=&pageSize=` list customers
- `GET /api/admin/customers/:id` customer detail
- `POST /api/admin/customers` create customer
- `PATCH /api/admin/customers/:id` update customer
- `DELETE /api/admin/customers/:id` disable customer
- `GET /api/admin/orders?q=&status=&page=&pageSize=` list orders
- `GET /api/admin/orders/:id` order detail
- `POST /api/admin/orders` create order
- `PATCH /api/admin/orders/:id` update order
- `POST /api/admin/orders/:id/send-telegram` send order to Telegram
- `POST /api/internal/process-notifications` internal worker (`x-internal-secret`)

## Tests

```bash
pnpm --filter @plumbing/web test
pnpm --filter @plumbing/web test:db
pnpm --filter @plumbing/web test:ui
```

DB tests require a running test database and both `DATABASE_URL` and `DATABASE_URL_TEST` pointing to it. Example:

```bash
DATABASE_URL_TEST=postgresql://postgres:postgres@localhost:5432/plumbing_store_test \
DATABASE_URL=postgresql://postgres:postgres@localhost:5432/plumbing_store_test \
pnpm --filter @plumbing/web test:db
```

## Command reference

```bash
# Install
pnpm -w install

# Database
pnpm --filter @plumbing/db run db:generate
pnpm --filter @plumbing/db run db:migrate
pnpm --filter @plumbing/db run db:reset
pnpm --filter @plumbing/db run prisma:seed
pnpm --filter @plumbing/db run prisma:studio

# Web
pnpm --filter @plumbing/web run dev
pnpm --filter @plumbing/web run build
pnpm --filter @plumbing/web run typecheck
pnpm --filter @plumbing/web run lint

# Storefront app
pnpm --filter @plumbing/storefront run dev
pnpm --filter @plumbing/storefront run build
pnpm --filter @plumbing/storefront run typecheck
pnpm --filter @plumbing/storefront run lint

# Tests
pnpm --filter @plumbing/web test
pnpm --filter @plumbing/web test:db
pnpm --filter @plumbing/web test:ui

# Docker (local DB)
docker compose -f infra/docker/compose.yml up -d
docker compose -f infra/docker/compose.yml down
docker compose -f infra/docker/compose.test.yml up -d
docker compose -f infra/docker/compose.test.yml down
```

## Vercel Deployment

Create a Vercel project for the admin/catalogue app with Root Directory set to
`apps/web`. Do not reuse the storefront Vercel project.

This app has its own `vercel.json`:

- Install Command: `cd ../.. && pnpm install --frozen-lockfile`
- Build Command: `cd ../.. && pnpm --filter @plumbing/db run prisma:generate && pnpm --filter @plumbing/web run build`
- Output Directory: `.next`
- Cron: `/api/cron/procurement-cart`, daily at `0 7 * * *`

Keep "Include source files outside of the Root Directory in the Build Step"
enabled because the web app depends on `packages/catalog` and `packages/db`.
