# Defense Sutra Editorial Workflow

## Where to write

Use the hosted Pages CMS editor at https://app.pagescms.org. The repository configuration is in `.pages.yml`; articles are Markdown files in `src/content/insights/`.

Use the `main` branch for the normal editorial workflow. If you work on another branch, the publishing action copies the selected article and its cover image to `main` after validation.

## Create and prepare an article

1. Open **Insights & Articles** and choose **New entry**.
2. Complete the title, lowercase hyphenated slug, excerpt, category, article format, publication date and opening paragraph.
3. Upload the cover image in **Cover image**. Pages CMS stores it in `public/uploads/` and writes a public path such as `/uploads/unique-image-name.webp` into the article.
4. Add meaningful **Cover image alternative text**. This is used by screen readers and image search.
5. Write the article in **Article body**. Use descriptive headings, concise paragraphs, lists and relevant images.
6. Add source names and direct HTTPS URLs in **Sources & verification**. Prefer primary sources such as the Ministry of Defence, DRDO, PIB, the armed services, ISRO, official documents and direct company disclosures.
7. Add an SEO description. A custom SEO title is optional; otherwise the article title is used.
8. Save the article as **Draft**.

## Preview before publication

Use **Preview this article** from the article entry in Pages CMS. It creates an isolated preview branch and a draft GitHub pull request without publishing the article on the live site. Open the pull request and inspect its Cloudflare Pages deployment preview. Do not merge the preview pull request just to inspect it; close it after review.

The preview action only changes the article's status to Published on the isolated preview branch so Astro generates the page. The live article remains unchanged until the publishing action is used.

## Editorial review and publishing

1. Change the article status to **Review** using **Change publishing status**.
2. Complete each review declaration in the article:
   - Fact-check completed.
   - Sources verified.
   - Image and copyright review completed.
   - Responsible reporting review completed.
   - Editor approval.
3. Verify that the article has a meaningful SEO description, and that any cover image has alternative text.
4. Use **Preview this article** and inspect the rendered article, links, images, mobile layout and metadata.
5. When approved, use **Change publishing status → Published**. The publishing workflow checks the article before it copies the article and cover asset to `main`.
6. Wait for the production build/deployment to pass, then open the live article and verify the final URL and cover image.

The publishing status is read-only in the CMS editor by design. Use the status action so the pre-publication checks cannot be bypassed by directly selecting Published.

## Featured article

Use **Feature this article** from the selected entry in the Insights list. Only Published articles can be featured. The workflow unfeatures the previous article automatically. The featured field is read-only to prevent accidental multiple selections. The build also fails if more than one published article is marked featured.

## Content and safety standards

- Distinguish confirmed facts, official statements, claims, analysis and speculation.
- Attribute casualty, operational and conflict-related claims to their sources. Do not invent specifications or imply independent verification where none exists.
- Do not publish unverified operational details, sensitive personal information, graphic imagery or content that glorifies violence.
- Respect copyright and image licences. Do not copy full articles or reuse images without permission.
- Correct errors promptly and preserve published URL slugs.
- Review every AI-assisted draft before publication.

## Build checks

Every site build checks that article slugs are valid and unique, filenames match slugs, published cover images exist, published articles have HTTPS source references and no more than one published article is featured.
