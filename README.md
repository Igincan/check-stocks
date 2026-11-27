# check-stocks

Cloudflare Worker that runs once a day (cron `0 8 * * *`, 08:00 UTC) and emails a report.

## Setup
- Email is sent via [Resend](https://resend.com). Add the API key as a secret:
  `npx wrangler secret put RESEND_API_KEY`
- Optional: `npx wrangler secret put RUN_KEY` to enable manual trigger at `/run?key=...`

## Local dev
    npm install
    npm run dev
    curl "http://localhost:8787/__scheduled?cron=0+8+*+*+*"

## TypeScript
- `npm run typecheck`: type-check with `tsc`
- `npm run cf-typegen`: regenerate `worker-configuration.d.ts` after changing `wrangler.jsonc`
- Secret types are declared in `src/secrets.d.ts`
