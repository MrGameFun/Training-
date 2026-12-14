# Hashmark API

Cloudflare Worker + D1 for team competitions (month table and record feed).
Deployed automatically by `.github/workflows/deploy-api.yml` on every push to `server/`.

Secrets in GitHub → Settings → Secrets → Actions: `CLOUDFLARE_API_TOKEN`, `CLOUDFLARE_ACCOUNT_ID`, `BOT_TOKEN`.

Local run: `npm i`, put `BOT_TOKEN=test:token` into `.dev.vars`, `npx wrangler d1 migrations apply ironlog --local`, `npx wrangler dev`, then `node test.mjs`.
