# Small Web

Needs Node.js 22+, pnpm 12 (`npm install -g pnpm@12`) and Docker.

```sh
docker compose up -d             # MongoDB 7 on :27017
pnpm install
cp apps/api/.env.example apps/api/.env
cp apps/web/.env.example apps/web/.env.local

pnpm seed                        # deterministic; safe to run again
pnpm dev                         # web http://localhost:3000, api http://localhost:4000

pnpm test                        # unit + API e2e (throwaway databases)
pnpm --filter web exec playwright install chromium   # once
pnpm e2e                         # browser tests on :3100/:4100 with their own database
```
