# Porch Pickup Laundry Marketplace

Two-sided residential laundry marketplace behind porchpickuplaundry.com. Customers book on the marketing site, independent Runners pick up, wash, fold and return the laundry, and the platform vets Runners, invoices customers and pays Runners weekly.

Deployed at `https://app.porchpickuplaundry.com` (Vercel). The marketing site lives in a separate repo (`DDApp2025/porchpickuplaundry.com`).

## Stack

- Next.js 15 (App Router) + TypeScript + Tailwind CSS 4
- Supabase: Postgres, Auth, Storage (bucket `runner-docs`)
- Resend for email (React Email templates)
- Vitest for unit tests, Playwright for end-to-end tests

## Local setup

Requirements: Node.js 20 or newer, Docker Desktop running.

```bash
npm install
npx supabase start          # starts local Postgres, Auth, Storage, and the Mailpit mail viewer
npx supabase status         # copy API URL, anon key and service_role key
cp .env.example .env.local  # paste the three Supabase values; leave RESEND_API_KEY empty
npx supabase db reset       # applies supabase/migrations and seeds settings
npm run dev                 # http://localhost:3000
```

Without `RESEND_API_KEY`, emails are not sent. They are printed to the dev server console and recorded in the `email_log` table, so sign-in links can be copied from the console.

## Scripts

| Command | What it does |
|---|---|
| `npm run dev` | Dev server on port 3000 |
| `npm run build` | Production build |
| `npm run lint` | ESLint |
| `npm run typecheck` | TypeScript check |
| `npm test` | Vitest unit tests |
| `npm run test:e2e` | Playwright end-to-end tests (needs local Supabase running) |
| `npm run db:reset` | Re-apply all migrations to the local database |
| `npm run db:types` | Regenerate `src/lib/supabase/database.types.ts` from the local database |

## Project layout

```
supabase/migrations/   schema, functions, Row Level Security, default settings
src/lib/supabase/      server, browser and service-role clients
src/lib/auth/          single-use sign-in links (15 min Runners and admins, 30 min customers)
src/lib/pricing.ts     order pricing and the 11 / 89 split
src/middleware.ts      session refresh, /admin and /runner guards
```

See `RUNLOG.md` for every build decision and `DEFERRED.md` for operator actions.
