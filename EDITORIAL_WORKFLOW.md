# Defense Sutra Editorial Workflow

## Where to write

Use the hosted Pages CMS editor for direct article writing. The editor is configured by the repository-root `.pages.yml` file and saves Markdown articles into `src/content/insights/`.

## Create and publish an article

1. Sign in to https://app.pagescms.org with the GitHub account that has access to `DefenseSutra/defense-sutra-website`.
2. Install/authorize the Pages CMS GitHub App for this repository and open the `main` branch.
3. Open **Insights & Articles** and choose **New entry**.
4. Complete the title, URL slug, description, category, format, publication date, opening paragraph and source references.
5. Upload an optional cover image. Uploaded images are stored in `public/uploads/` and served from `/uploads/`.
6. Write or paste the article into **Article body**. The rich-text editor accepts formatted text and Markdown.
7. Save as **Draft** while preparing, use **Review** when ready for editorial checking, and change to **Published** only when approved.

Only entries with status **Published** are generated into public article pages and shown in the Insights listing. Existing published article slugs should not be changed because they are already public URLs.

## Google Docs and Word workflow

Prepare the article in Google Docs or Microsoft Word, then copy the formatted article body into the CMS rich-text editor. This keeps the document-first workflow without editing source code. A direct one-click DOCX importer is not part of the current CMS setup.

## AI-assisted editorial workflow

Use ChatGPT to help with:
- Research plans and article outlines.
- Drafting and restructuring for the Defense Sutra audience.
- Plain-language explanations of defence and technology topics.
- Headline, excerpt, SEO title and meta description suggestions.
- Proofreading, consistency checks and reading-time estimates.

For defence reporting, verify important claims against primary sources before publication. Prefer official releases and documents from the Ministry of Defence, DRDO, PIB, armed services, ISRO and other directly responsible organisations. Clearly distinguish confirmed facts, reported claims, analysis and speculation. Add source URLs in the **Sources & verification** field.

AI-generated copy must be reviewed by an editor. Do not publish an unverified operational claim or invented specification.
