# Receipts

**An evidence-backed year-end self-review, written from a year of GitHub work.**

Live: https://bring-receipts.netlify.app · Entry for [Netlify Unwrapped](https://www.netlify.com/unwrapped/), week 2 (year in review).

Type a GitHub username, paste the rubric your company grades you against, and Receipts prints a self-review for your manager. Every claim links to the pull request, review, issue or commit that proves it, and every rubric line with no proof is flagged as a gap, with what to dig up before the review. No login.

It is not a stats card. The output is a document you can hand to your manager, played back first as a scroll through your year, month by month, with each claim arriving next to its receipts.

## How it uses Netlify primitives

### Netlify AI Gateway: writing the claims

[`netlify/lib/ai.ts`](netlify/lib/ai.ts) calls Claude through AI Gateway with the Anthropic SDK and no key in the code: `new Anthropic()` picks up the base URL and key the gateway injects into the function.

- The year of GitHub activity is flattened into numbered receipts (`E1`, `E2`, …) and sent with the rubric as data.
- The model returns structured JSON (a JSON schema via `output_config`, with a plain-JSON fallback): criteria from the rubric, first-person impact statements, the receipt ids behind each one, gaps, next steps, month chapters, and the questions a sceptical manager will ask.
- `validate()` is the product's one hard guarantee: any receipt id the model cited that we do not actually hold is dropped, and any claim left with no proof is shredded. The page shows how many were shredded.

### Netlify Database: jobs, results and a journal

Postgres through `@netlify/database` and Drizzle ([`db/schema.ts`](db/schema.ts), migration in [`netlify/database/migrations`](netlify/database/migrations)).

- **`reviews`**: each print is a row. A background function ([`reviews-run.mts`](netlify/functions/reviews-run.mts)) claims the job, pulls GitHub, calls the gateway, and appends progress lines to a `jsonb` log that the browser polls and prints like a till receipt. The same table holds the evidence and the final result, so a review is a shareable link.
- **Cost guard**: the same username, rubric and day reuse an existing result instead of paying for it twice, and a daily cap limits what visitors can spend through the gateway ([`reviews-create.mts`](netlify/functions/reviews-create.mts)).
- **`notes`**: a journal attached to each review. Through the year you log small dated wins (with a link) that GitHub can't see. Reprinting folds them back in as receipts, so next year's review doesn't start from zero. Only the browser that printed a review can write to its journal (a hashed owner key).

## Stack

Vite+ (`vp`) · React 19 · TypeScript · Tailwind CSS v4 · GSAP + ScrollTrigger for the scroll-through · one lazy-loaded React Three Fiber scene (receipt tape) with a 2D and reduced-motion fallback · Netlify Functions · GitHub GraphQL API (REST search fallback without a token).

Claim text and evidence links stay plain HTML, never inside the canvas, so they can be read, copied and clicked.

## Run locally

```bash
pnpm install
pnpm db:migrate
RECEIPTS_MOCK_AI=1 GITHUB_TOKEN=$(gh auth token) pnpm dev
```

AI Gateway is not available locally, so `RECEIPTS_MOCK_AI=1` swaps in a deterministic fake result. The local database is PGlite under `.netlify/db`.

Environment variables on Netlify:

| Name | Purpose |
|---|---|
| `GITHUB_TOKEN` | Optional. Read-only token for the GraphQL API (higher limits, diff sizes). |
| `RECEIPTS_MODEL` | Optional. Overrides the default model (`claude-haiku-5-5`). |
| `RECEIPTS_EXAMPLE_ID` | Optional. A finished review to link from the landing page. |

## Limits

Only public GitHub activity is readable. Mentoring, incident work, planning and private repositories don't show up, which is exactly why the gaps and the journal exist.
