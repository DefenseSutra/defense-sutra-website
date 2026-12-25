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

The digital-book storefront connects the browser cart to Razorpay Checkout. The first-release storefront and server quote/order APIs are restricted to the English edition of “Understanding India’s Defence Forces” at ₹99; bundles, other books, Hindi editions and promotional codes are not available in this launch phase. The server creates provider orders from pending D1 order snapshots; the browser never marks an order paid. The checkout UI polls a guest-authenticated payment-status endpoint, and only a verified `payment.captured` webhook can mark the order paid and create digital entitlements. Paid downloads are streamed from private R2 through the authenticated download API.

Book checkout endpoints:
- `POST /api/v1/store/book-orders` — creates a price-revalidated guest book order and returns a one-time 96-character guest access token.
- `POST /api/v1/store/orders/:id/razorpay` — validates order email and guest token, then creates or reuses the Razorpay provider order.
- `POST /api/v1/store/orders/:id/payment-status` — returns order status and active entitlements only after validating the order email and guest token.
- `POST /api/v1/webhooks/razorpay` — validates Razorpay's HMAC signature and processes `payment.captured`.
- `GET /api/v1/store/orders/:id/downloads` and `GET /api/v1/store/downloads/:entitlementId` — guest/customer authenticated entitlement listing and private PDF streaming.

Still outstanding: refunds and chargebacks, failed-payment reconciliation, coupon redemption accounting, campaign counter qualification, one-year reader-benefit activation, purchase email delivery, verified-email customer accounts and lost-token recovery, shipping integration and complete operational reporting.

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


## Razorpay integration foundation

The Worker now includes:
- `POST /api/v1/store/orders/:id/razorpay` — verifies the pending order and purchase email against D1, then creates or reuses a Razorpay order using server-held credentials. The browser receives only the public key ID, provider order ID, amount, currency and Defense Sutra order ID.
- `POST /api/v1/webhooks/razorpay` — verifies the raw request body with the configured Razorpay webhook HMAC secret. The `payment.captured` event is checked against the stored provider order, exact paise amount and INR currency before the order is marked paid and digital book entitlements are created idempotently.
- Entitlement creation uses the immutable order snapshot asset IDs, so replacing a book file later does not silently change the file version purchased by an earlier customer.

Configure `RAZORPAY_KEY_ID`, `RAZORPAY_KEY_SECRET` and `RAZORPAY_WEBHOOK_SECRET` as Worker secrets (not `[vars]`). Use Razorpay test-mode credentials and a test webhook endpoint for staging. The checked-in `.dev.vars.example` contains placeholders only.

Important limitations:
- The single-book launch restriction is enforced in the public catalogue, quote API and order-creation API. Before adding another book, update the launch allowlist intentionally and retest checkout.
- The storefront checkout UI is wired to this API. Production live credentials and Cloudflare bindings still require account-side configuration and end-to-end verification.
- The guest access token is generated with the pending book order and is order-scoped; retain it securely in the checkout flow. A dedicated verified-email account/login and recovery flow is still required for account-based purchase history and lost-token recovery.
- The webhook currently processes `payment.captured`. Refunds, chargebacks, failed-payment reconciliation, campaign counter qualification, coupon redemption, one-year reader-benefit activation and purchase email delivery remain outstanding.
- Do not deploy live checkout until Razorpay test-mode end-to-end tests, webhook retry/idempotency tests, account/email verification, refunds and operational monitoring are complete.


## Reader comments (initial public release)

- `GET /api/v1/public/comments/:articleSlug` — list public comments and replies for a published article.
- `POST /api/v1/public/comments/:articleSlug` — create a comment or reply. Required JSON fields: `name`, `email`, `comment`; optional `parentId`. The `website` field is a honeypot.
- `POST /api/v1/public/comments/:commentId/like` — toggle a reader like using a browser-generated anonymous visitor token.
- `POST /api/v1/public/comments/:commentId/report` — record a reader report.

Migration `0005_reader_comments.sql` creates the comment, like and report tables. In this initial release comments are published immediately; no moderation queue or admin approval is enabled. The author's email and hashed request IP are not exposed by the public read endpoint. A basic limit of five comments per IP hash per hour is applied. Likes and reports use pseudonymous browser tokens; they are not identity verification and can be reset by clearing browser storage.

The Pages Function at `/api/comments/*` proxies the same-origin article UI requests to the Store API. Set the Pages `STORE_API_URL` variable to the deployed Store API Worker origin. Before enabling comments on production, deploy the updated Worker and apply D1 migration 0005 using the existing manual GitHub Actions migration workflow. Reports are stored as counts and do not automatically hide comments or trigger moderation in this release.
