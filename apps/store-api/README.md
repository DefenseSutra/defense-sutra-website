# Defense Sutra Store API

Cloudflare Worker API for the Defense Sutra commerce platform.

## Current scope

- `GET /health` — service health check.
- `GET /api/v1/store/categories` — active categories from D1.
- `GET /api/v1/store/products` — published products, optional `category`, `q` and `limit` filters.

This is a foundation only. It does not create orders, accept payments, issue download links or expose admin operations yet.

## Local development

1. Install Wrangler in the API workspace or run it through the repository's chosen package manager.
2. Create a local D1 database and apply migrations with `wrangler d1 migrations apply defense-sutra-store --local`.
3. Configure a local R2 bucket binding for development.
4. Run `wrangler dev`.

## Cloudflare provisioning required before deployment

- Create the D1 database named `defense-sutra-store`.
- Create the private R2 bucket named `defense-sutra-store-private`.
- Replace the placeholder D1 `database_id` in `wrangler.toml`.
- Set `STOREFRONT_ORIGIN` to the exact approved storefront origin.
- Configure all future Razorpay and email credentials as Worker secrets; never commit them.

Do not deploy this Worker to a production route until D1 and R2 bindings, secrets, tests and CORS origins have been reviewed.
