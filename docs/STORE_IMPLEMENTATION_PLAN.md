# Defense Sutra Store — Implementation Plan

**Status:** Approved architecture; implementation in progress  
**Working branch:** `feature/store-foundation-current`  
**Production policy:** Do not merge store work to `main` or enable public checkout until all launch gates in this document pass.

## 1. Confirmed business decisions

- Physical commerce: Defense Sutra own-brand products plus selected third-party products.
- Digital commerce: PDFs, e-books, templates, checklists, reports, downloadable bundles, and video/course access.
- Initial market: India. International selling is a later phase.
- Checkout: guest checkout plus optional customer accounts.
- Existing platform: Astro, GitHub, Cloudflare, Cloudflare Workers, D1, R2 and Razorpay.
- Development must be GitHub-managed; the site owner should not need to edit source code.
- The existing public website and editorial publishing workflow must remain stable.
- Public website/store launch remains blocked until store functionality, payment flows, legal/tax setup and end-to-end tests are complete.

## 2. Existing repository baseline

The current production site is an Astro static site. `astro.config.mjs` currently sets `output: "static"`, and `package.json` has only the Astro dependency and build/dev/preview scripts. The existing homepage, Insights collection and Pages CMS configuration must be preserved.

The current repository does not yet contain a Wrangler configuration or a store API. Do not assume Cloudflare Workers, D1 or R2 are already provisioned.

## 3. Target architecture

Keep the existing Cloudflare Pages deployment for the Astro website and add a separately deployed Cloudflare Worker API in this repository.

- **Astro / Cloudflare Pages:** Public storefront, product/category pages, cart and checkout UI, customer account screens, and protected admin UI shell.
- **Cloudflare Worker API:** Server-side catalogue, cart/order creation, Razorpay order creation, signed webhook verification, payment state transitions, download authorization, customer account flows, admin operations and audit events.
- **Cloudflare D1:** Relational source of truth for catalogue metadata, variants, inventory, customers, orders, line items, payments, entitlements, coupons, fulfilment, refunds and audit logs.
- **Cloudflare R2:** Private digital product originals, downloadable assets, product media and generated files. Customer downloads must never use public bucket URLs.
- **Razorpay:** India-first payment gateway. Use test mode until merchant onboarding, product-category approval and test transactions are complete.
- **Email provider:** Transactional receipts, guest order access, account verification, download notifications and fulfilment updates. Provider selection and credentials are deployment configuration, not committed source.
- **GitHub Actions / Cloudflare deploy:** Separate preview and production deployment paths. Production deployment is gated and must not be triggered by feature branch pushes.

Initial Worker deployment should use a workers.dev URL or a non-production API hostname. Attach the production API hostname only after Cloudflare DNS, secrets, D1 and R2 bindings are verified.

## 4. Core domain model

Use explicit product and fulfilment types so the catalogue can grow without a schema rewrite.

- **Product:** id, slug, title, description, product_type (digital/physical), brand_owner (Defense Sutra/third-party), status, category_id, tax_code, SEO fields, timestamps.
- **ProductMedia:** product_id, R2 object key or safe public image URL, alt text, sort order.
- **ProductVariant:** SKU, option values, price in integer paise, compare-at price, currency (INR initially), weight/dimensions, active state.
- **Inventory:** variant_id, available/reserved quantity, low-stock threshold and stock location. Digital products do not require stock quantity.
- **DigitalAsset:** product_id, private R2 key, file name, MIME type, file size, version and active state.
- **Customer:** optional account identity, verified email and consent/preferences. Guest purchases must be supported without a permanent account.
- **Order / OrderItem:** immutable purchase snapshot, amounts in paise, discounts, tax, shipping, buyer details and fulfilment type.
- **Payment:** gateway, Razorpay order/payment IDs, amount, currency, status, signature/webhook verification metadata and idempotency key. Never store card or UPI credentials.
- **Entitlement / DownloadEvent:** purchased digital access, download count, expiry/revocation and audit history.
- **Shipment / Fulfilment:** physical order state, carrier, tracking number, dispatch and delivery events.
- **Coupon / Refund / AuditLog:** controlled promotions, refund state and security-relevant admin activity.

Use integer paise for INR monetary values. Preserve the amount, tax and product description as an order-time snapshot.

## 5. Storefront and checkout scope

1. Store landing page with category navigation and featured products.
2. Search, category filtering, sorting and product detail pages.
3. Product formats: one-time downloads, multi-file bundles, video/course access and future physical variants.
4. Cart with quantity rules and persistent cart identifier.
5. Guest checkout with email and billing details; optional account creation.
6. India-first address, GST/tax and shipping fields where applicable.
7. Server-created Razorpay orders. The browser must never decide that an order is paid.
8. Order confirmation page that reflects server-verified order state.
9. Customer account area with order history, profile and purchased downloads.
10. Accessible, responsive mobile-first UI consistent with Defense Sutra branding.

## 6. Payment and security requirements

- Create Razorpay orders only from the Worker after validating cart contents and recalculating prices on the server.
- Verify checkout signatures server-side.
- Verify webhook signatures against the raw request body.
- Handle duplicate and out-of-order webhook events idempotently.
- Mark an order paid only after trusted verification of the payment.
- Reconcile payment amount, currency, gateway order ID and internal order ID.
- Keep Razorpay keys, webhook secrets, email credentials and Cloudflare tokens in Worker secrets / GitHub Actions secrets. Never commit secrets or place them in client-side code.
- Do not expose R2 bucket objects. Issue short-lived, order-entitlement-checked download URLs or stream files through an authorized Worker endpoint.
- Add rate limits, input validation, CSRF/origin controls where applicable, secure session cookies, admin authorization and audit logs.
- Admin routes must be protected independently of the storefront. Evaluate Cloudflare Access for the owner/admin interface.
- Do not store payment instrument data.

## 7. Admin operations

Build a dedicated store administration experience; do not use the editorial Pages CMS as the commerce back office.

- Product/category/brand management and product publishing.
- Variant/SKU and inventory management.
- Secure digital asset upload, replacement and versioning.
- Orders, payment status, refunds and fulfilment.
- Coupons and controlled promotional campaigns.
- Customer support lookup and download entitlement management.
- Sales, tax, product and fulfilment reports.
- Role-based access and an audit trail.

The owner must be able to operate the store from a browser without editing code or GitHub files.

## 8. Phased implementation backlog

### Phase 0 — Foundation and safeguards
- [x] Preserve main and create isolated feature branch.
- [x] Document the architecture and release gates.
- [ ] Inspect existing Astro routes, styles, build and Cloudflare deployment.
- [x] Add store API workspace and Wrangler configuration without changing production routing.
- [x] Add a local environment example and document secret-handling requirements.
- [ ] Add CI build, type-check and test commands.

### Phase 1 — Catalogue and storefront
- [ ] Add D1 migrations for categories, products, media, variants and inventory.
- [x] Add typed catalogue API endpoints and product input validation (runtime tests pending).
- [x] Build store landing page and published-product search/category filtering; [ ] complete dedicated product detail pages.
- [x] Build browser-local cart and server-side price recalculation at order submission.\n- [x] Add guest order-request creation with immutable item/price snapshots and shipping address capture for physical products.\n- [ ] Add atomic inventory reservation and expiry for physical orders.
- [ ] Add product type and brand-owner metadata for own-brand and selected third-party products.
- [ ] Add seed/demo data only in non-production environments.

### Phase 2 — Orders and Razorpay test integration
- [x] Add guest order-request capture and pending unpaid order creation (payment remains disabled).\n- [ ] Add full customer/guest checkout session and order confirmation after verified payment.
- [ ] Add Razorpay test-mode order creation.
- [ ] Implement signature verification and signed webhook endpoint.
- [ ] Add idempotent payment state machine and reconciliation.
- [ ] Add failed, cancelled, pending and refunded states.
- [ ] Add order confirmation and transactional email integration.

### Phase 3 — Digital fulfilment
- [ ] Add private R2 bucket binding and upload workflow.
- [ ] Add digital asset metadata and versioning.
- [ ] Add purchase entitlements and secure expiring download links.
- [ ] Add download limits, revocation and audit events.
- [ ] Add guest email-based order access and optional customer accounts.
- [ ] Add My Downloads and course/video entitlement support.

### Phase 4 — Store admin
- [ ] Add protected admin access and roles.
- [x] Add initial browser-based product/category/variant management (image and asset uploads remain pending).
- [ ] Add digital uploads and asset replacement.
- [ ] Add order/payment/refund management.
- [ ] Add coupon management, reporting and audit logs.

### Phase 5 — Physical commerce readiness
- [ ] Add stock reservation and inventory adjustments.
- [ ] Add shipping rates, shipment and tracking model.
- [ ] Add supplier/brand-owner fields and supplier references.
- [ ] Add returns, replacements and warranty workflows.
- [ ] Evaluate courier integration after the shipping process is defined.
- [ ] Validate product standards, supplier authenticity and category-specific legal restrictions before listing safety-critical products.

### Phase 6 — Launch certification
- [ ] Complete automated unit, API, integration and end-to-end tests.
- [ ] Test Razorpay success, failure, cancellation, duplicate webhook, delayed webhook and refund scenarios.
- [ ] Test download authorization, expiry, revocation and unauthorized access.
- [ ] Test guest checkout, optional account creation and account recovery.
- [ ] Test mobile/tablet/desktop layouts and accessibility.
- [ ] Verify privacy, terms, refund, digital delivery, shipping and tax policies with qualified advisers.
- [ ] Complete Razorpay merchant onboarding and live-mode approval.
- [ ] Verify production secrets, backups, monitoring and incident procedures.
- [ ] Obtain explicit owner approval before enabling production checkout or public store launch.

## 9. Release gates

- Feature branch previews may be used for review, but must not affect the production domain.
- Do not merge unfinished commerce code into `main`.
- Do not enable live Razorpay keys or production checkout before launch certification.
- Do not publish products with unverified claims, prices, tax treatment, certifications or supplier details.
- Do not announce a public launch until the owner has reviewed the complete end-to-end purchase and fulfilment journey.

## 10. Definition of done

The store is ready for launch only when a customer can discover a product, check out as a guest or account holder, pay successfully, receive a verified receipt, access the correct digital purchase or physical fulfilment workflow, and receive support/refund handling — while administrators can manage the complete lifecycle without code changes.

The existing homepage, video section, Insights pages and editorial CMS must continue to build and function throughout the work.


## 11. Current branch progress (17 December 2026)

Working branch: `feature/store-foundation-current`  
Draft review: [Pull request #7](https://github.com/DefenseSutra/defense-sutra-website/pull/7)  
Tracking issue: [Issue #6](https://github.com/DefenseSutra/defense-sutra-website/issues/6)

Completed in this first foundation pass:
- Isolated the work from `main`.
- Added this approved architecture and release plan.
- Added the first responsive `/store/` page with digital-first messaging and the five planned departments.
- Linked the homepage Store navigation and CTA to `/store/`.
- Added the first read-only Worker API endpoints for health, categories and published product catalogue reads.
- Added the initial D1 catalogue migration and Wrangler/R2 binding template.
- Documented local configuration and the Cloudflare resources that still need provisioning.

Not yet complete:
- No Astro or Worker build/test run has been completed in this environment.
- No Cloudflare D1 database or R2 bucket has been provisioned.
- The Worker has not been deployed or connected to the production domain.
- The storefront is not yet backed by live catalogue data.
- Cart, orders, Razorpay, digital delivery, customer accounts and store administration are not implemented.
- No production payment credentials have been added.
- No production release or public checkout has been enabled.

The draft pull request is for review and preview only. Do not merge it until build and security checks are completed.


## 12. Product catalogue milestone — initiated

Committed to `feature/store-foundation-current`:
- Public catalogue API for active categories, published product listing, category/search filtering and product detail data.
- Admin API for product list, create, read-for-edit and update.
- Server-side input validation, paise-based pricing, unique slug/SKU constraints and product audit events.
- Cloudflare Access JWT signature, issuer, audience, expiry and administrator-email allowlist checks on admin API routes.
- Browser-based `/store/admin/` product dashboard with create/edit forms, category selection, INR price entry and draft/review/published/archived states.
- Storefront product grid connected to the public catalogue API, with category and text filters.
- Cloudflare Access, API origin and administrator configuration requirements documented.

Validation and infrastructure still outstanding:
- Configure the actual D1 UUID, R2 bucket, Cloudflare Access team domain, API audience and admin email allowlist.
- Set the website build variable `PUBLIC_STORE_API_BASE` and deploy the Worker to a non-production API hostname.
- Protect both `/store/admin/*` and the API hostname with Cloudflare Access policies.
- Run Astro and Worker builds, apply D1 migrations locally, and test CRUD/API authorization against a non-production database.
- Add dedicated product image and private digital asset upload workflows.


### Same-origin administration security refinement

The browser now calls a same-origin Pages Function at `/api/store/*`. That function forwards requests to the Worker and preserves the Cloudflare Access JWT header. This avoids cross-origin browser preflight issues and lets the public catalogue remain public while only the admin API path is Access-protected.

Cloudflare Access must protect both `/store/admin/*` and `/api/store/admin/*` on the website hostname. The public `/api/store/categories` and `/api/store/products*` paths must not be covered by the admin Access application. The Worker still independently verifies the JWT signature, issuer, audience, expiry and admin email allowlist.


### First CI validation

The first GitHub Actions run on the current branch completed successfully for both:
- Astro storefront production build.
- Cloudflare Worker bundle dry-run.

This confirms those two build targets compile in CI. It does not replace local D1 migration execution, Worker runtime tests, Cloudflare Access tests, or end-to-end checkout tests. A pre-existing Astro workflow also had an npm cache setup failure because this repository has no npm lockfile; the cache option has been removed in this branch so the next run can validate that workflow too.


## 13. Cart and guest order-request milestone — initiated

Committed to `feature/store-foundation-current`:
- Added a browser-local cart with quantity controls and removal.
- Added a guest order-request page with contact details and conditional shipping-address fields.
- Added `POST /api/v1/store/orders` to re-read active published variants and calculate prices on the server.
- Added order and line-item snapshots using the existing D1 commerce schema.
- Physical product requests require a shipping address and are checked against currently available inventory.

Important boundaries:
- This endpoint creates a pending, unpaid order record only. It does not create a Razorpay order, accept money, confirm an order, reserve stock, send email, or fulfil products.
- Cart data is stored in the visitor's browser; server-side product and price data is authoritative at submission.
- Atomic inventory reservation, stock reservation expiry, payment verification and checkout certification remain outstanding.
- No production deployment or public payment checkout is enabled.


## 14. Inventory reservation milestone — implementation added (17 December 2026)

Committed on the feature branch:
- Physical stock is reserved using a conditional D1 update that increments `quantity_reserved` only when the requested quantity remains available.
- Reservation writes are performed in a stable variant order to reduce lock contention for multi-item carts.
- Each physical line receives a 15-minute reservation record linked to its pending order.
- Expired reservations are released from the inventory counter and marked expired before a new stock check.
- If a later reservation or order persistence step fails, the handler attempts compensating inventory-counter updates.
- The order response reports whether stock was reserved and the reservation expiry timestamp.

Validation limits:
- This is an initial reservation implementation, not launch-certified inventory management.
- Runtime concurrency tests, D1 migration/integration tests, payment-success commit, payment-failure release, order-cancellation release and operational reconciliation are still required.
- A process interruption between an inventory counter update and persistence of its reservation/order record can require reconciliation; production checkout must remain disabled until failure-injection tests and recovery handling are complete.
- The 15-minute expiry currently occurs when a subsequent order request runs the expiry cleanup; a scheduled cleanup job is still needed for timely release during quiet periods.


## 15. Public-repository and current implementation status — 17 December 2026

The repository visibility is now public by owner decision. Treat all committed source, configuration templates, branches and Git history as publicly readable. Never commit credentials, access tokens, private customer data, production exports or private digital assets. Before enabling live payments, audit the complete Git history and rotate any credential that may have been committed. A clean current working tree does not prove that historical commits contain no secrets.

Current implementation state on `feature/store-foundation-current`:
- Store landing page, product detail page, browser cart, guest pending-order request, Worker catalogue/admin API, D1 schema and same-origin Pages Function proxy are present.
- Initial physical inventory holds and expiry-on-next-order cleanup are present, but they are not certified for production use. Scheduled expiry cleanup, failure recovery, payment commit/release and concurrency testing remain open.
- Guest order requests remain unpaid. Razorpay checkout, webhook verification, order confirmation, customer accounts, digital fulfilment and shipping fulfilment are not enabled.
- Cloudflare D1/R2/Access resources and production API bindings have not been provisioned or runtime-verified.
- The email-format validation was corrected and the CI push trigger now targets the active feature branch. A successful run for these latest commits has not yet been observed.

The earlier progress snapshots in Sections 11–14 are historical notes and may contain statements that were true at the time but have since been superseded. This Section 15 and the current source code are the latest progress reference.

Public-repository security gate:
- Verify the full Git history for exposed secrets before adding payment credentials or connecting production resources.
- Use provider-side secret storage only; rotate credentials immediately if exposure is suspected.
- Keep private R2 assets and customer/order data outside Git.
- Keep production deployment gated to reviewed changes and explicit owner approval.


## 16. Digital-first launch and approved book-commerce rules — 17 December 2026

The initial commercial launch is **digital products only**, focused on students preparing for NDA, CDS, AFCAT and other defence-related examinations. Physical products, inventory and shipping are deferred to a later phase.

### Book language and publication standard
- Every book is published as two separate, complete editions: English and Hindi. Do not mix both languages on the same book pages.
- The customer selects one language for an individual book. For a bundle, the customer selects one language for the entire bundle.
- Future language options may be added, but the initial supported languages are English and Hindi only.
- Books must be detailed, accurate, easy to understand and designed to reduce cognitive load through strong hierarchy, concise sections, comparison tables, flowcharts and useful illustrations.
- Illustrations should use a natural human-made technical-sketch aesthetic: high-resolution pencil/ink linework, visible but controlled hand-drawn character, pastel colour, simple natural shading and clear labels. Diagrams must remain technically accurate; decorative imagery must not replace explanation.
- Every book includes clickable table of contents/navigation, a short summary and preview pages, references, version/publication date, and a clickable "Explore more from Defense Sutra" catalogue section linking to other published books.
- Hindi is a complete separately edited edition, not a mixed-language companion column. Both language editions must be reviewed before publication.

### Approved prices and promotion logic
- Standard individual book price: INR 99 (9,900 paise).
- A valid campaign promotional code discounts **one eligible book per order** by INR 88, making that one book INR 11. Every additional individual book in the same order remains INR 99.
- Promo code validity, campaign dates, redemption cap and eligibility are server-side configurable. The code is entered optionally at checkout. Client-side totals are display-only; the Worker recalculates and validates all prices.
- The complete current catalogue bundle price: INR 199 (19,900 paise).
- Promo codes do not stack with the bundle price. Bundle checkout replaces individual line items with one bundle purchase.
- If a customer has two or more individual books in the cart, show a bundle upgrade prompt. Calculate the incremental amount as INR 199 minus the server-calculated individual cart total. Example: two books with one promotional book cost INR 110, so the upgrade amount is INR 89.
- Bundle value/savings must be calculated from the actual published catalogue and displayed transparently.

### First 500 bundle campaign
- The first 500 qualifying bundle purchases receive the complete catalogue available at the time of purchase for INR 199.
- Campaign redemption count must be reserved/confirmed safely against successful paid orders, not simply cart visits or pending orders.
- The bundle contents are snapshotted at purchase time. New publications are handled through the one-year reader benefit below.

### One-year new-publication reader benefit
- Every customer who successfully purchases at least one book (individual or bundle) is eligible for access to new Defense Sutra book publications for one year, regardless of order size or use of a valid promotional code.
- Registration is optional at checkout. A guest purchaser keeps access to the products already purchased.
- To activate new-publication access, the customer may later create an account and verify the same email address used for the qualifying purchase. Link verified guest purchases to the account without creating duplicate entitlements.
- The one-year period begins at the first successful qualifying payment timestamp, not at account registration. A further qualifying purchase during an active benefit period extends the entitlement by one year from that subsequent qualifying purchase timestamp.
- During the active period, newly published eligible books in the selected language are included. The customer must not be forced to create an account to complete a purchase.
- On expiry, access to previously purchased books remains; access to newly released books under the benefit ends. Customers may purchase new publications separately.
- Define eligible publication/version rules clearly. Recommended default: the new-publication benefit grants access to the first published edition of eligible new book titles released during the active period; material revised editions and unrelated digital products require explicit product policy.
- Refunds/chargebacks must revoke entitlements attributable to the refunded order and recalculate the benefit period if necessary.

### Storefront and checkout behaviour
- Product detail pages provide a book summary, table of contents, 2–3 selected preview pages, language selector, standard price and purchase action.
- Checkout includes an optional promo-code field and shows original price crossed out, discount amount and final price when a valid code is applied.
- Bundle page lists all included current books, previews and the selected language, with an explicit one-time INR 199 price.
- Cart upsell appears for two or more individual books and offers the complete current catalogue bundle for the dynamically calculated difference.
- Payment success must be verified server-side before email delivery or entitlement activation.
- Send purchase email with receipt and secure download access. Never expose public R2 URLs for paid book files.
- Customer account area shows purchased books, language, download access, benefit activation/expiry and eligible new publications.

### Implementation order
1. Update this plan and data model to reflect digital-only initial launch and these commercial rules.
2. Add catalogue fields/records for language editions, previews, digital assets, bundle membership and publication eligibility.
3. Implement server-authoritative campaign promo validation and one-unit discount calculation.
4. Implement bundle product/checkout, first-500 successful-purchase cap, cart upgrade calculation and savings display.
5. Implement guest purchase entitlements, optional account registration, verified-email purchase linking and one-year publication benefit.
6. Implement private R2 asset delivery and transactional email after verified payment.
7. Build product preview and store UI, then run automated unit/API/integration/end-to-end tests.
8. Keep all work on the feature branch and draft PR. Do not merge, deploy production, or enable public payment checkout without explicit owner approval and completed launch certification.


## 17. Digital book schema validation — 17 December 2026

- The digital book migration was executed against a local SQLite test database with the prerequisite commerce tables represented. The DDL executed successfully.
- The schema was tightened before deployment: bundle campaign references now use a foreign key, and reader-benefit records enforce one rolling benefit record per normalized purchase email. The benefit record is extended on later qualifying purchases rather than creating duplicate rows.
- A follow-up SQLite constraint check passed for the campaign reference and unique reader-benefit email rule.
- This is local schema validation only. Migration 0003 has **not** been applied to Cloudflare D1; no production or staging database has been changed.
- GitHub Actions for the latest schema-refinement commit are still running. Do not treat the commit as CI-approved until the workflow completes successfully.


## 18. Book catalogue and pricing quote API — 17 December 2026

Implemented on the feature branch:
- Added read-only public API routes for published books, individual book details, published language-specific bundles and server-calculated order quotes.
- Catalogue responses expose only published books and editions whose linked product and active variant are also published/active.
- Individual book quotes require a published digital edition configured at exactly INR 99 (9,900 paise). The Worker ignores client-submitted prices and resolves every edition from D1.
- A valid campaign coupon must be active, in date, fixed-amount INR 88 (8,800 paise), marked with campaign label BOOK_11, and configured for one discounted unit per order. The quote discounts exactly one eligible book unit; additional copies/books remain at INR 99.
- A quote cannot mix English and Hindi editions in one order. The bundle quote requires one selected language and refuses promo-code stacking.
- Bundle quotes require an active, in-date first-500 campaign with remaining successful-order capacity. The quote is informational; it does not reserve a campaign slot or count an order as successful. Payment-time atomic campaign qualification remains to be implemented.
- Quote responses indicate when a cart has at least two individual book units and is eligible for the bundle-upgrade prompt. The client must use the returned server total when calculating the difference.

Validation boundary:
- These are catalogue and quote APIs only. The existing pending-order endpoint is not yet book-aware and must not be treated as checkout-ready.
- Promo redemption counters, bundle campaign counters, order-item book/language snapshots, payment verification, delivery and reader-benefit activation are not changed by a quote request and remain future implementation tasks.
- CI is running for the latest Worker changes. No D1 migration or production resource has been changed.


## 19. Digital book storefront and quote-driven cart — 17 December 2026

Implemented on the feature branch:
- Replaced the initial multi-department product landing page with a digital-first book catalogue that consumes the published-books API.
- Added book search and language filtering. Each published title card exposes only its available complete English/Hindi editions and adds the selected edition to a dedicated book cart.
- Reworked the cart to request a server-authoritative quote whenever the cart changes or a promo code is applied. The browser does not submit or determine payable prices.
- Added the optional promotional-code field. The API response drives the subtotal, one-book discount and total; invalid codes surface the API validation message.
- Added the two-or-more-book bundle upgrade prompt, language selection and bundle availability quote. The cart calculates the difference against the server quote; if the bundle is cheaper, it displays the savings rather than a negative upgrade price.
- Selecting the bundle replaces the individual cart items, and the cart revalidates the selected bundle against the API when reopened.
- The cart renders a selected bundle as one ₹199 catalogue item.

Important limitations:
- The storefront displays only titles that have actually been published in D1. No sample or fabricated books have been inserted.
- Checkout remains intentionally disabled. The cart is a pricing/selection experience only; it does not create orders, accept payment, reserve campaign capacity, deliver files or activate reader benefits.
- The legacy generic physical-product cart/order endpoint is not used by this digital book cart.
- The new pages have not been runtime-tested against a provisioned D1/Worker environment. CI build/bundle checks are the current automated validation.

## 20. Book-aware pending order snapshots — 17 December 2026

Implemented on the feature branch:
- Added a dedicated `POST /api/v1/store/book-orders` endpoint for the digital-book cart. It is separate from the legacy generic product-order endpoint.
- The endpoint requires a purchase email and client-generated idempotency key, then obtains a fresh server-side book quote before creating the order.
- Individual orders snapshot the selected book, language edition, linked product, publication version, edition version, price, quantity and allocated one-book promotion discount.
- Bundle orders snapshot the selected bundle identity/title/price and every published book edition included in that language-specific bundle at order creation time.
- The parent order stores the server-calculated subtotal, discount and total. The order and all book snapshots are written in one D1 batch.
- Repeated requests using the same idempotency key return the existing pending order rather than intentionally creating another order.
- The response explicitly reports pending/unpaid status and `checkoutEnabled: false`.

Important boundaries:
- Creating a pending book order does not count toward the first-500 bundle campaign and does not redeem the promo code. Campaign qualification and coupon redemption must occur only after a verified successful payment, with atomic capacity/counter updates and webhook idempotency.
- No Razorpay order, payment, email, entitlement, download link or reader-benefit activation is created by this endpoint.
- The book cart UI is not yet connected to this endpoint; this is an API foundation only.
- Migration 0004 must be executed and tested with migrations 0001–0003 against SQLite and a non-production D1 database before runtime use.
- Add automated tests for duplicate idempotency keys, stale catalogue changes, promo allocation, bundle content snapshots, partial D1 failures and concurrent order creation.
- Checkout and production deployment remain disabled pending explicit owner approval.

## 13. Private digital PDF asset workflow — implementation started (17 December 2026)

Implemented on `feature/store-foundation-current`:
- Added an administrator-authenticated API route to upload PDF assets against digital products.
- Uploads are stored in the private Cloudflare R2 bucket using opaque object keys; no public file URL is created or returned.
- Enforced PDF content type, PDF signature, safe filename handling and a 50 MB size limit.
- Uploading a replacement deactivates the previous asset metadata while retaining the old object for rollback/audit.
- Book editions linked to the product are updated to point at the newly active digital asset.
- Added audit events for asset uploads.
- Added an admin UI section on the product edit view to upload PDFs and inspect active/archived asset versions.

Not yet implemented or verified:
- Customer download authorization, entitlement checks, expiring download links and download event logging.
- R2 upload integration test against a provisioned bucket.
- Cloudflare D1/R2 deployment and Cloudflare Access configuration.
- End-to-end testing through the deployed staging API.
- Payment verification and Razorpay fulfilment remain separate launch gates.

The upload endpoint does not make a PDF available to customers. A secure download route must be completed before any digital product is sold or delivered.

## 21. Entitlement-checked private download delivery — implementation added (17 December 2026)

Implemented on the feature branch:
- Added customer download-list and file-stream routes. Both require a bearer token that resolves to either a live customer session or an unexpired guest-order access token.
- Download listing is restricted to the authenticated customer's own paid order, or the exact paid guest order represented by the guest token.
- File delivery resolves the private R2 object only through an active entitlement joined to its order item and paid, non-cancelled order. The client never supplies an R2 key or receives a public asset URL.
- Entitlement expiry and optional maximum-download limits are checked server-side. The download counter is incremented conditionally before the PDF stream is returned, and a download event is recorded.
- Responses use attachment disposition, PDF content type, private/no-store caching and nosniff headers.

Important integration boundaries:
- This is the protected delivery layer only. No customer login-token issuance/email flow, session creation, guest-token issuance, Razorpay order creation, payment signature verification, webhook fulfilment or entitlement creation is enabled yet.
- Until a verified payment workflow issues a customer session or guest-order token and creates entitlements, these routes intentionally return an authorization error or no purchased downloads. This prevents unpaid orders from receiving files.
- The current book-order endpoint creates purchase snapshots but does not issue a guest access token. Do not enable public checkout or upload the commercial book until payment fulfilment, account/guest access issuance and end-to-end tests are complete.
- No production deployment, Cloudflare migration, R2 binding change or payment credential was made.

## 22. Razorpay order and capture-webhook foundation — implementation added (17 December 2026)

Implemented on the feature branch:
- Added a server-side Razorpay order-creation endpoint for an existing pending book order. It verifies the supplied purchase email against the D1 order, uses the stored INR amount in paise and returns the public key ID plus provider order metadata.
- Reuses an existing created Razorpay order for repeat requests when present.
- Added a webhook endpoint that verifies the raw request body using HMAC-SHA256 and the Razorpay webhook secret. It does not trust browser checkout callbacks as proof of payment.
- For `payment.captured`, the webhook checks the stored Razorpay order ID, exact amount and INR currency, then records the captured payment and confirms the matching order.
- Creates digital entitlements from the immutable book-order snapshot asset IDs and the corresponding order items. Replaying the same provider event is idempotently ignored.
- Book-order creation now creates an order-scoped random guest access token and stores only its SHA-256 hash. The token is returned once to the checkout caller; it is not written to logs or stored in plaintext.
- Added local placeholder variable names for Razorpay test credentials and documentation for Worker secret configuration.

Not yet implemented or verified:
- Checkout page integration and browser-side Razorpay Checkout launch.
- Verified-email customer accounts, OTP login, token recovery and purchase-history linking.
- Purchase confirmation email and secure guest-token delivery/recovery.
- Refund/chargeback webhook processing and entitlement revocation.
- First-500 bundle campaign qualification, coupon redemption and one-year reader-benefit activation.
- Automated webhook signature, amount-mismatch, duplicate-event, concurrent-payment and entitlement integration tests.
- No Razorpay credentials have been configured; no payment has been taken; no D1 migration or production deployment was performed.

Security/launch gate:
- Configure credentials only as Cloudflare Worker secrets, never repository variables or committed files.
- Use Razorpay test mode and a test webhook before considering production.
- The checkout must retain the guest token securely; do not expose it in URLs or analytics. A dedicated verified-email account and recovery flow remains necessary before broad customer launch.

## 17. Approved promotional code — PKMKB (19 December 2026)

The owner has approved **PKMKB** as the promotional code for the Defense Sutra digital-book launch. Record this as the canonical code in the store implementation and campaign configuration.

- **Code:** `PKMKB` (case-insensitive input; normalize to uppercase for storage and matching).
- **Eligible customer:** Any customer who enters the valid code and meets the server-side campaign eligibility rules. Do not restrict it to a manually pre-approved customer list unless the owner later changes this rule.
- **Individual-book benefit:** One eligible ₹99 individual book in an order receives the ₹88 discount, making that book ₹11. Other individual books in the same order remain at ₹99. The code may discount only one eligible book per order.
- **Bundle pricing:** The complete catalogue bundle remains ₹199. The individual-book code does not stack with bundle pricing or bundle-upgrade quotes.
- **First-500 bundle campaign:** Customers who purchase a qualifying bundle count toward the first 500 only after successful verified payment. Pending orders, abandoned carts and failed payments do not count. The code itself does not bypass bundle eligibility or campaign capacity rules.
- **One-year reader benefit:** Every customer who successfully purchases at least one qualifying book is eligible for new publications for one year. The period starts from the first qualifying verified payment, not account registration. A later qualifying purchase during an active period extends the benefit by one year. Guest customers may register later using and verifying the purchase email to link their purchase.
- **Payment and fulfilment:** The promotional discount, campaign qualification and reader benefit must be calculated and recorded server-side after trusted payment verification. Never grant benefits based only on client-side code entry or a pending order.
- **Security and abuse controls:** Validate the code against an active campaign record, enforce the one-book-per-order limit, reject stacking, and record code usage against the verified order. Keep the code out of private secrets; it is a customer-facing campaign code, not an authentication credential.
- **Activation status:** Approved and recorded for implementation. Do not treat the campaign as live or accept paid orders until the existing Razorpay, webhook, entitlement and launch-certification gates are complete and the owner explicitly approves production activation.

This section records the owner's explicit decision on the campaign code and does not change the previously approved prices or benefits.

## 18. Initial catalogue ownership decision — 19 December 2026

The owner approved launching the first public Store release with **Defense Sutra-owned digital books only**. Third-party products are deferred until after the initial launch.

- Initial public catalogue: Defense Sutra-owned digital books and related digital learning materials only.
- Do not publish, onboard, advertise or accept orders for third-party products in the initial release.
- Keep the product model and data architecture extensible for third-party brands and suppliers in a later release.
- Revisit third-party onboarding only after the own-brand store launch is stable and the owner explicitly approves the expansion.
- This decision does not authorize public checkout; all payment, fulfilment, security, legal/tax and launch-certification gates remain in force.
