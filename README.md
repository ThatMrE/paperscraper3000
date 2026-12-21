# PaperScraper3000

Weekly bioRxiv preprint digest with AI relevance scoring.

The static app in `index.html` loads recent bioRxiv papers, sends their abstracts to Claude, and shows the top matches with a one-sentence reason each paper matters. You can preview a newsletter and copy it, or subscribe for a Monday email.

## What it does

1. **Scan.** The page pulls a date range from the public bioRxiv details API and filters it to the categories you pick (synthetic biology, bioengineering, pharmacology, and others).
2. **Rank.** `netlify/functions/rank-papers.mjs` sends up to 80 abstracts to Claude (`claude-sonnet-4-5`) and returns the top papers scored 4–10, each with a short insight. If the API key is missing or the call fails, the page falls back to the newest papers without insights.
3. **Newsletter preview.** The third tab renders that ranking as a digest you can copy as rich text, copy as plain text, or open in your mail client.
4. **Subscribe.** `netlify/functions/subscribe.mjs` stores the email, focus areas, and categories in a Netlify Blobs store named `subscribers`.
5. **Weekly send.** `netlify/functions/weekly-newsletter.mjs` is scheduled for Mondays at 15:00 UTC (`0 15 * * 1`, 8:00am Pacific Standard Time). It loads subscribers, fetches the last 7 days of bioRxiv, ranks them with Claude against the default focus areas, and emails the digest through [Resend](https://resend.com).

## Run locally

Requires Node.js 18 or newer.

```bash
npm install
npx netlify-cli dev
```

`netlify dev` serves `index.html` and the functions together, and reads a gitignored `.env` file. Open the URL it prints (usually `http://localhost:8888`).

Ranking and subscribe need the functions. Opening `index.html` by itself can still fetch bioRxiv, but Claude scoring will fail and the page will show date-ordered results.

## Environment variables

Set these in the Netlify UI for deploys, or in a local `.env` file (that file is gitignored).

| Variable | Required | Purpose |
| --- | --- | --- |
| `ANTHROPIC_API_KEY` | Yes, for AI ranking and the weekly email | Claude API key used by `rank-papers` and `weekly-newsletter` |
| `RESEND_API_KEY` | Yes, to send the Monday email | Resend API key used by `weekly-newsletter` |
| `FROM_EMAIL` | No | Sender address. Defaults to `paperscraper@biopunk.io` |
| `REPLY_TO` | No | Reply-to address. Defaults to `elliot@biopunk.io` |

Netlify Blobs does not need its own key in this repo. Deployed functions use the site's Blobs store. `netlify dev` emulates it locally. If Blobs is unavailable, subscribe still returns success and logs the failure instead of blocking the form.

## Deploy

Netlify settings live in `netlify.toml`: publish the repo root, build with `npm install`, and bundle functions from `netlify/functions` with esbuild. `@netlify/blobs` stays external to the bundle. Add the environment variables above on the site before relying on ranking or the scheduled send.
