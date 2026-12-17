# Porch Pickup Laundry Marketplace

Two-sided residential laundry marketplace behind porchpickuplaundry.com.

- **Customers** book a pickup on porchpickuplaundry.com (the marketing site posts to this app's `/api/bookings`).
- **Linen Concierges** (stored in the `runners` table) apply at `/apply`, are vetted by an admin, set up payouts with Stripe Connect (Express), then accept pickups in their area, wash and fold at home, and return the laundry. They keep 86 percent of each order, transferred through Stripe once the order is delivered and paid.
- **Admins** review applications, watch orders, track Stripe transfers and invoices, and edit settings.

Production URL: `https://app.porchpickuplaundry.com` (Vercel). Marketing site: separate repo `DDApp2025/porchpickuplaundry.com` (GitHub Pages).

Read `RESUME_HERE.md` for current status, `DEPLOYMENT.md` for the cloud runbook, `RUNLOG.md` for every build decision, and `DEFERRED.md` for operator actions.

## Stack

| Part | Choice |
|---|---|
| Web app | Next.js 15 (App Router), React 19, TypeScript |
| Styling | Tailwind CSS 4 with the PPL brand tokens (`src/app/globals.css`), Playfair Display and Jost |
| Database, auth, files | Supabase: Postgres with Row Level Security, Auth, Storage bucket `runner-docs` (private) |
| Email | Resend, templates in React Email (`src/emails/`) |
| Payments | Stripe: Checkout for customers, Connect Express accounts and transfers for Linen Concierges (`src/lib/stripe*.ts`) |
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
npm run seed                  # optional: demo Linen Concierges, orders and the admin user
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
STRIPE_MOCK=1
```

### Stripe locally

With `STRIPE_MOCK=1` the app uses a built-in Stripe test fake (`src/lib/stripe.ts`) and never calls Stripe: the Pay button opens a mock Checkout page at `/dev/stripe-checkout/<session>` with "Pay (test)" (card) and "Pay by bank account (test)" (ACH, which then offers "Bank payment clears (test)" and "Bank payment fails (test)") button, and "Set up payouts with Stripe" opens a mock onboarding page at `/dev/stripe-onboarding/<account>`. Both send the same events through the same handler as the real webhook. The `/dev/stripe-*` pages answer 404 unless `STRIPE_MOCK` is set, and the fake never turns on with a live key or on a Vercel production deployment. The fake keeps its state in memory, so restart the dev server and an unfinished mock Checkout session is simply replaced by a new one.

To use real Stripe test mode instead, leave `STRIPE_MOCK` empty, set `STRIPE_SECRET_KEY=sk_test_...` and forward webhooks with the Stripe CLI: `stripe listen --forward-to localhost:3000/api/stripe/webhook --forward-connect-to localhost:3000/api/stripe/webhook`, then put the `whsec_...` it prints in `STRIPE_WEBHOOK_SECRET` (and `STRIPE_CONNECT_WEBHOOK_SECRET`). Test card: 4242 4242 4242 4242, any future date, any CVC.

### Signing in locally

All sign-in is by single-use email link. With `RESEND_API_KEY` empty, emails are not sent: each one is printed in the `npm run dev` console between `[email:logged]` and `[email:end]`, and stored in the `email_log` table (`body_text` column). Copy the `/auth/verify?token=...` link from there.

- Admin: `/admin/login` with an email listed in `settings.admin_emails` (after `npm run seed`, the first admin email already has an account).
- Linen Concierge: `/concierge/login` with an approved Linen Concierge's email (seeded: `demo-runner-1@example.com`, `demo-runner-2@example.com`, `demo-runner-3@example.com`).
- Customer: open `/order/<order id>` and press "Check status: email me a link", or use the link in the booking confirmation email.

Link lifetimes: 15 minutes for Linen Concierges and admins, 30 minutes for customers. Each link works once.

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
| `STRIPE_SECRET_KEY` | server only, Stripe API | empty (with `STRIPE_MOCK=1`) or `sk_test_...` | `sk_test_...` until launch, then `sk_live_...` |
| `STRIPE_WEBHOOK_SECRET` | server only, verifies `/api/stripe/webhook` (events on your account) | empty with the fake | `whsec_...` of the account endpoint |
| `STRIPE_CONNECT_WEBHOOK_SECRET` | server only, verifies `/api/stripe/webhook` (events on connected accounts) | empty with the fake | `whsec_...` of the Connect endpoint |
| `STRIPE_MOCK` | `1` = built-in Stripe test fake, no network | `1` | empty (never set) |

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
| `npm test` | Vitest unit tests (pricing, uploads, payout weeks, earnings, Stripe decisions and the Stripe fake) |
| `npm run test:e2e` | Playwright end-to-end tests with the Stripe fake (`STRIPE_MOCK=1`); needs local Supabase running and `.env.local` |
| `npm run seed` | Demo data (refuses non-local databases unless `--allow-remote`) |
| `npm run email:preview` | React Email preview server on port 3001 |
| `npm run email:render` | Renders every email template to `email-previews/*.html` |
| `npm run check:emdash` | Fails if any file contains an em-dash |
| `npm run db:reset` / `npm run db:types` | Re-apply migrations / regenerate database types |

## How it works

| Area | Paths |
|---|---|
| Linen Concierge application | `/apply`, `/apply/thanks` |
| Linen Concierge portal | `/concierge` (available orders, refreshes every 30 seconds), `/concierge/my-orders`, `/concierge/order/[id]`, `/concierge/earnings`, `/concierge/profile` |
| Admin | `/admin`, `/admin/applications`, `/admin/concierges`, `/admin/orders`, `/admin/payouts`, `/admin/invoices`, `/admin/settings` |
| Customer | `/order/[id]`, `/order/[id]/pay` (opens Stripe Checkout) |
| Public API | `POST /api/bookings`, `POST /api/stripe/webhook` |
| Linen Concierge Stripe setup | `/concierge/profile/stripe/start`, `/concierge/profile/stripe/return`, `/concierge/profile/stripe/dashboard` |
| Legal (draft) | `/terms`, `/privacy`, `/concierge-agreement`, `/liability` (markdown in `/legal/`) |

Order statuses: `pending` (open to Linen Concierges in that ZIP), `pending_out_of_area` (ZIP not served, admin emailed), `waiting_for_runners` (fewer than 3 approved Linen Concierges), `accepted`, `picked_up`, `washing`, `out_for_delivery`, `delivered` (delivery email, with the Pay link if still unpaid), `completed` (delivered and paid), `canceled`, `no_show`.

Money: $35 per bag, 2 bag minimum, $10 delivery fee under the minimum, platform keeps 14 percent, Linen Concierge gets 86 percent (the `platform_fee_pct` setting; the local seed still starts at 11, the live database is 14). Rush adds 25 percent of the subtotal; specialty items (comforter $30, dog bed $20, large blanket $15, set on /admin/settings) are added at pickup. Both are in the total and the Linen Concierge's share. Late cancel (after a Linen Concierge accepts, before pickup) or no show: $10, split $7 Linen Concierge and $3 platform.

Payments (Stripe, "separate charges and transfers"):
- When the Linen Concierge confirms the bag count at pickup, the invoice for the final total is created with a Stripe Checkout session, and the customer is emailed a Pay link (`/order/<id>/pay`, which reuses or renews the 24 hour Checkout session). The order page shows the same Pay button. Late cancel and no show fees are emailed with a Pay link too.
- The customer pays the platform account by card or US bank account (ACH). The webhook (`checkout.session.completed`) marks a card payment paid; returning from Checkout also checks it. A bank payment arrives as completed but unpaid: the invoice is marked as clearing (`bank_payment_pending_since`, Pay button hidden) until `checkout.session.async_payment_succeeded` marks it paid, or `async_payment_failed` clears the mark and emails the customer to pay again.
- When an order is delivered and paid (in either order), the platform transfers `orders.runner_payout_cents` (86 percent at the live setting, or $7 of a late fee) to the Linen Concierge's Stripe Express account (`transfer_group` = order id, `source_transaction` = the customer's charge, idempotency key `transfer-<order id>`). The platform absorbs Stripe's fees. Each transfer is a row in `transfers`; `/admin/payouts` shows them by week with Retry.
- Linen Concierges must finish Stripe onboarding (after admin approval) before they can accept orders (`runners.stripe_ready`, enforced in `claim_order`). Launch gating counts approved Linen Concierges who are Stripe-ready.

## Project layout

```
supabase/migrations/   schema, functions (claim_order, is_admin), RLS, default settings
src/app/               pages and route handlers (Linen Concierge portal in src/app/concierge, agreement page in src/app/concierge-agreement; the old /runner and /runner-agreement paths permanently redirect)
src/emails/            React Email templates and the shared branded layout
src/lib/orders.ts      order lifecycle: steps, pricing at pickup, cancel rules, invoices
src/lib/bookings.ts    booking intake from the marketing site
src/lib/runners.ts     Linen Concierge approval, launch gating
src/lib/stripe.ts      Stripe client (lazy, from env) and the STRIPE_MOCK test fake
src/lib/stripe-logic.ts  pure Stripe decisions (ready predicate, webhook events, transfer rules), unit tested
src/lib/checkout.ts    Checkout sessions and the Pay link
src/lib/stripe-webhook.ts  webhook event handling (shared with the mock pages)
src/lib/stripe-connect.ts  Linen Concierge Express accounts, onboarding links, status
src/lib/transfers.ts   idempotent transfers of the Linen Concierge share
src/lib/auth/          single-use sign-in links and role checks
src/lib/email/send.ts  Resend sender with retries and email_log audit
legal/                 draft legal documents (attorney review required)
e2e/                   Playwright tests, one per session plus the full happy path
scripts/               seed, email render, em-dash check
```

## Continuous integration

`.github/workflows/ci.yml` runs on every push: install, lint, type check, unit tests, local Supabase, build, Playwright end-to-end tests. The marketing-site form tests skip in CI because the marketing repo is not checked out there.
