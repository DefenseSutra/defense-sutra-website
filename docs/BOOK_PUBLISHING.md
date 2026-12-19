# Defense Sutra book publishing workflow

The storefront catalogue is maintained in `src/data/books.json`. Astro emits it as a static JSON endpoint at `/api/store/books.json` during the site build. Only entries with `status: "published"` are returned.

## Publish a new book

1. Prepare the final, proofread PDF and approved cover image.
2. Add both files under `public/books/<book-slug>/`. Keep the PDF filename stable and use a web-optimised PNG or WebP cover.
3. Add a book object to `src/data/books.json` with a unique `id`, URL-safe `slug`, title, summary, `coverUrl`, `pdfUrl`, page count, and one or more edition objects.
4. Set `status` to `draft` while assets and links are being checked.
5. Verify the deployed PDF and cover URLs return successfully, confirm the PDF opens, and validate the book metadata.
6. Change the entry to `status: "published"`, commit, and deploy. The static catalogue API and Store page update on the next Astro build.

## Edition fields

- `editionId`: stable unique ID used by the cart.
- `languageCode`: `en` or `hi`.
- `label`: customer-facing edition name.
- `priceINR`: integer price in INR.
- `format`: normally `PDF`.
- `fileUrl`: public URL for the purchased edition file.

## First test title

`ds-book-001` is reserved for *Understanding India's Defence Forces*. It remains a draft until its actual PDF and cover files are committed under:

- `public/books/understanding-indias-defence-forces/Defense_Sutra_Understanding_Indias_Defence_Forces.pdf`
- `public/books/understanding-indias-defence-forces/cover.png`

Do not mark the record published until both assets exist in the deployed site. This prevents a visible product listing with a broken download or missing cover.

## Important

This catalogue is static. Changes become visible after the Cloudflare Pages build/deployment completes. The current work establishes discovery and catalogue delivery; payment verification, secure customer downloads, order fulfilment, and the final checkout flow must be implemented and tested separately before accepting paid orders.
