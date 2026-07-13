# Product Surfaces

This repository is an independent procurement-catalog copy of the original
application. It keeps the original apps and packages, but the production
deployment for this copy uses its own Neon database.

## Core Admin And Catalogue

- Public catalogue entry: `/`.
- Backward-compatible catalogue alias: `/catalogue` redirects to `/`.
- Admin entry points: `/admin/products`, `/admin/taxonomy`, `/admin/customers`, `/admin/orders`.
- Product data source: Prisma-backed catalog data through `@plumbing/catalog` and `GET /api/catalog`.
- Catalogue scope: browsing, search, category/subcategory filtering, product
  cards, variants, prices, and the always-on procurement cart.
- The procurement cart belongs to this copy of `apps/web`; it is synchronized to
  the separate procurement database for manual Telegram sends and daily
  auto-send checks.
- There must be no `/shop`, `/storefront-preview`, favourites, checkout, or
  storefront marketing homepage routes in this app.

Run locally:

```bash
pnpm --filter @plumbing/web run dev
```

## Standalone E-commerce Storefront

- App location: `apps/storefront`.
- Storefront entry: `/`.
- Storefront shop: `/shop`.
- Scope: e-commerce homepage, retail product browsing, cart, checkout/request submission, language switcher, and storefront-specific layout/components.
- Product data source: `@plumbing/catalog`, which reads the same Prisma-backed product database as the web app.
- Order submission uses the same database-backed order model and notification helpers, not a separate static product source.
- This app is independently runnable and deployable from the admin/catalogue app.

Run locally:

```bash
pnpm --filter @plumbing/storefront run dev
```

## Shared Contracts

- Shared package: `packages/catalog`.
- Keep product, category, subcategory, variant, pricing, image, and order integrations backed by the shared database/API contracts.
- Do not duplicate catalog products into route-local fixtures for either surface.
- Retail checkout, favourites, and marketing behavior belong to `apps/storefront`.
  Procurement cart behavior belongs to this copy of `apps/web`.
