# Defense Sutra Store API

Cloudflare Worker API for the Defense Sutra commerce platform.

## Current scope

Public endpoints:
- `GET /health` — service health check.
- `GET /api/v1/store/categories` — active categories from D1.
- `GET /api/v1/store/products` — published products, optional `category`, `q` and `limit` filters.
- `GET /api/v1/store/products/:slug` — published product details and active variants.\n- `POST /api/v1/store/orders` — validates a guest cart against current published catalogue prices and creates a pending, unpaid order snapshot. Physical items require a shipping address; stock is checked but not reserved.

Cloudflare Access-protected admin endpoints:
- `GET /api/v1/admin/products` — list products.
- `POST /api/v1/admin/products` — create a product and its initial variant.
- `GET /api/v1/admin/products/:id` — retrieve a product for editing.
- `PUT /api/v1/admin/products/:id` — update a product and its first variant.

The admin API validates the Cloudflare Access JWT signature against the team's JWKS, validates issuer/audience/expiry and checks the email against `ADMIN_EMAILS`. The Cloudflare Access application must also have an allow policy limited to the same administrator email(s). The admin API is not intended to be deployed until these controls are configured and tested.

The storefront now includes a browser-local cart and a guest order-request page. Order creation is a non-payment foundation only: it recalculates prices on the server and stores a pending order snapshot. It does not reserve inventory, collect payment, confirm an order, send email or trigger fulfilment.\n\nNot yet implemented: Razorpay order creation, signed payment webhooks, refunds, atomic stock reservation, digital asset upload/download, customer accounts, shipping integration and full operational reporting.

## Local development

1. Install Worker dependencies from this workspace.
2. Create a local D1 database and apply migrations with `npm run db:migrate:local`.
3. Configure a local R2 bucket binding for development.
4. Run `npm run dev`.

## Cloudflare provisioning before preview/deployment

- Create the D1 database named `defense-sutra-store`.
- Replace the placeholder D1 `database_id` in `wrangler.toml` with the actual Cloudflare D1 database UUID.
- Create the private R2 bucket named `defense-sutra-store-private`.
- Configure a Cloudflare Pages environment variable `STORE_API_URL` with the Worker API origin, e.g. `https://store-api.defencesutra.com`.
- The Pages Function at `functions/api/store/[[path]].ts` proxies same-origin browser requests to the Worker and forwards the Cloudflare Access JWT header.
- Create path-scoped Cloudflare Access applications on the website hostname for `/store/admin/*` and `/api/store/admin/*`. The public catalogue paths under `/api/store/*` must remain accessible without login.
- Configure the Access policies to allow only the store administrator account(s). Protect both the admin page and admin API path; the noindex page setting is not an access control.
- Set `ACCESS_TEAM_DOMAIN` to the exact team issuer, e.g. `https://your-team.cloudflareaccess.com`.
- Set `ACCESS_AUD` to the audience tag for the Access application protecting `/api/store/admin/*`.
- Set `ADMIN_EMAILS` to the comma-separated, lowercase allowlist of administrator email addresses.
- Set `STOREFRONT_ORIGIN` to the exact website origin, e.g. `https://defencesutra.com`.

- Configure future Razorpay and email credentials as Worker secrets; never commit them.

## Security notes

- Admin API routes reject requests without a valid Cloudflare Access JWT and an allowlisted email.
- The Access JWT is validated server-side using the Access issuer's public signing keys.
- Digital assets must remain private in R2; no public bucket URLs for paid downloads.
- Do not enable checkout or production payment credentials until payment and fulfilment workflows are implemented and tested.
