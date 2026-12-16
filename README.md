# Porch Pickup Laundry Marketplace

Two-sided residential laundry marketplace behind porchpickuplaundry.com.

- **Customers** book a pickup on porchpickuplaundry.com (the marketing site posts to this app's `/api/bookings`).
- **Runners** apply at `/apply`, are vetted by an admin, then accept pickups in their area, wash and fold at home, and return the laundry. They keep 89 percent of each order, paid weekly.
- **Admins** review applications, watch orders, generate weekly payouts, track invoices and edit settings.

Production URL: `https://app.porchpickuplaundry.com` (Vercel). Marketing site: separate repo `DDApp2025/porchpickuplaundry.com` (GitHub Pages).

Read `RESUME_HERE.md` for current status, `DEPLOYMENT.md` for the cloud runbook, `RUNLOG.md` for every build decision, and `DEFERRED.md` for operator actions.

## Stack

| Part | Choice |
|---|---|
| Web app | Next.js 15 (App Router), React 19, TypeScript |
| Styling | Tailwind CSS 4 with the PPL brand tokens (`src/app/globals.css`), Playfair Display and Jost |
| Database, auth, files | Supabase: Postgres with Row Level Security, Auth, Storage bucket `runner-docs` (private) |
| Email | Resend, templates in React Email (`src/emails/`) |
| Tests | Vitest (unit), Playwright (end to end) |
| Hosting | Vercel, deploys on every push to `main` |

## Local development

Requirements: Node.js 20 or newer (22 recommended), Docker Desktop running, Git.

```bash
git clone https://github.com/DDApp2025/porchpickuplaundry-app.git
cd porchpickuplaundry-app
npm install
npx supabase start            # first run downloads the Supabase containers (several minutes)
npx supabase status           # shows API URL, anon key, service_role key, Mailpit URL
cp .env.example .env.local    # then fill in the values below
npx supabase db reset         # applies supabase/migrations (schema, RLS, default settings)
npm run seed                  # optional: demo Runners, orders and the admin user
npm run dev                   # http://localhost:3000
```

`.env.local` for local development:

```
NEXT_PUBLIC_SUPABASE_URL=http://127.0.0.1:54321
NEXT_PUBLIC_SUPABASE_ANON_KEY=<anon key from npx supabase status>
SUPABASE_SERVICE_ROLE_KEY=<service_role key from npx supabase status>
RESEND_API_KEY=
RESEND_FROM_EMAIL=notifications@porchpickuplaundry.com
NEXT_PUBLIC_APP_URL=http://localhost:3000
NEXT_PUBLIC_MARKETING_URL=https://porchpickuplaundry.com
BOOKING_ALLOWED_ORIGINS=http://localhost:5500,http://marketing.test
```

### Signing in locally

All sign-in is by single-use email link. With `RESEND_API_KEY` empty, emails are not sent: each one is printed in the `npm run dev` console between `[email:logged]` and `[email:end]`, and stored in the `email_log` table (`body_text` column). Copy the `/auth/verify?token=...` link from there.

- Admin: `/admin/login` with an email listed in `settings.admin_emails` (after `npm run seed`, the first admin email already has an account).
- Runner: `/runner/login` with an approved Runner's email (seeded: `demo-runner-1@example.com`, `demo-runner-2@example.com`, `demo-runner-3@example.com`).
- Customer: open `/order/<order id>` and press "Check status: email me a link", or use the link in the booking confirmation email.

Link lifetimes: 15 minutes for Runners and admins, 30 minutes for customers. Each link works once.

### Trying a booking locally

```bash
curl -X POST http://localhost:3000/api/bookings \
  -H "Accept: application/json" \
  -F name="Test Customer" -F phone="7025550100" -F email="test@example.com" \
  -F street="200 Fremont St" -F city="Las Vegas" -F state="NV" -F zip="89101" \
  -F pickup_date="2027-01-15" -F window="AM (8am to 12pm)" -F bags="2 bags"
```

## Environment variables

| Name | Where it is used | Local value | Production value |
|---|---|---|---|
| `NEXT_PUBLIC_SUPABASE_URL` | browser and server | `http://127.0.0.1:54321` | Supabase Project URL |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | browser and server | from `npx supabase status` | Supabase anon key |
| `SUPABASE_SERVICE_ROLE_KEY` | server only, bypasses RLS | from `npx supabase status` | Supabase service_role key |
| `RESEND_API_KEY` | server only | empty (emails are logged) | Resend API key |
| `RESEND_FROM_EMAIL` | sender address | `notifications@porchpickuplaundry.com` | same, domain verified in Resend |
| `NEXT_PUBLIC_APP_URL` | links in emails | `http://localhost:3000` | `https://app.porchpickuplaundry.com` |
| `NEXT_PUBLIC_MARKETING_URL` | allowed booking origin, links | `https://porchpickuplaundry.com` | same |
| `BOOKING_ALLOWED_ORIGINS` | extra origins allowed to POST bookings | test origins | empty |

## Supabase: local and production

- **Local** runs in Docker through the Supabase CLI (a dev dependency, run with `npx supabase`). Studio: `http://127.0.0.1:54323`. Mailpit (Supabase's own mail catcher, unused by this app): `http://127.0.0.1:54324`.
- **Production** is a Supabase cloud project. Schema changes go through migrations only:
  ```bash
  npx supabase migration new <name>   # write SQL in the new file
  npx supabase db reset               # test it locally
  npm run db:types                    # refresh src/lib/supabase/database.types.ts
  npx supabase db push                # apply to the linked cloud project
  ```
- Row Level Security is on for every table (`supabase/migrations/20261216000002_functions_and_rls.sql`). Server code that must act beyond a user's rights uses the service role client (`src/lib/supabase/service.ts`) only after checking the user with `requireAdmin` or `requireRunner`.

## Deployment (Vercel) and DNS

Full click-by-click runbook: `DEPLOYMENT.md`. In short:

1. Create the Supabase cloud project, `npx supabase link --project-ref <ref>`, `npx supabase db push`.
2. Import `DDApp2025/porchpickuplaundry-app` in Vercel and add the environment variables above.
3. Add domain `app.porchpickuplaundry.com` in Vercel.
4. DNS for porchpickuplaundry.com: CNAME `app` to `cname.vercel-dns.com`, plus the SPF, DKIM and MX records Resend shows for the sending domain.
5. Merge branch `app-backend-form` in the marketing repo so the live pickup form posts to the app.

## Scripts

| Command | What it does |
|---|---|
| `npm run dev` | Dev server on port 3000 |
| `npm run build` / `npm start` | Production build and server |
| `npm run lint` | ESLint |
| `npm run typecheck` | TypeScript check |
| `npm test` | Vitest unit tests (pricing, uploads, payout weeks, earnings) |
| `npm run test:e2e` | Playwright end-to-end tests; needs local Supabase running and `.env.local` |
| `npm run seed` | Demo data (refuses non-local databases unless `--allow-remote`) |
| `npm run email:preview` | React Email preview server on port 3001 |
| `npm run email:render` | Renders every email template to `email-previews/*.html` |
| `npm run check:emdash` | Fails if any file contains an em-dash |
| `npm run db:reset` / `npm run db:types` | Re-apply migrations / regenerate database types |

## How it works

| Area | Paths |
|---|---|
| Runner application | `/apply`, `/apply/thanks` |
| Runner portal | `/runner` (available orders, refreshes every 30 seconds), `/runner/my-orders`, `/runner/order/[id]`, `/runner/earnings`, `/runner/profile` |
| Admin | `/admin`, `/admin/applications`, `/admin/runners`, `/admin/orders`, `/admin/payouts`, `/admin/invoices`, `/admin/settings` |
| Customer | `/order/[id]` |
| Public API | `POST /api/bookings` |
| Legal (draft) | `/terms`, `/privacy`, `/runner-agreement`, `/liability` (markdown in `/legal/`) |

Order statuses: `pending` (open to Runners in that ZIP), `pending_out_of_area` (ZIP not served, admin emailed), `waiting_for_runners` (fewer than 3 approved Runners), `accepted`, `picked_up`, `washing`, `out_for_delivery`, `delivered` (invoice emailed), `completed` (invoice paid), `canceled`, `no_show`.

Money: $35 per bag, 2 bag minimum, $10 delivery fee under the minimum, platform keeps 11 percent, Runner gets 89 percent. Late cancel (after a Runner accepts, before pickup) or no show: $10, split $7 Runner and $3 platform. Customers pay the platform by Zelle or Venmo after delivery; Runners are paid every Monday for the Sunday to Saturday week before.

## Project layout

```
supabase/migrations/   schema, functions (claim_order, is_admin), RLS, default settings
src/app/               pages and route handlers
src/emails/            React Email templates and the shared branded layout
src/lib/orders.ts      order lifecycle: steps, pricing at pickup, cancel rules, invoices
src/lib/bookings.ts    booking intake from the marketing site
src/lib/runners.ts     Runner approval, launch gating
src/lib/auth/          single-use sign-in links and role checks
src/lib/email/send.ts  Resend sender with retries and email_log audit
legal/                 draft legal documents (attorney review required)
e2e/                   Playwright tests, one per session plus the full happy path
scripts/               seed, email render, em-dash check
```

## Continuous integration

`.github/workflows/ci.yml` runs on every push: install, lint, type check, unit tests, local Supabase, build, Playwright end-to-end tests. The marketing-site form tests skip in CI because the marketing repo is not checked out there.
