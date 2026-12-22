# Porch Pickup Laundry Marketplace

Two-sided residential laundry marketplace behind porchpickuplaundry.com.

- **Customers** book a pickup on porchpickuplaundry.com (the marketing site posts to this app's `/api/bookings`) and pay by card at booking. Until enough Linen Concierges are ready (see "Booking gate" below) the form takes no payment and offers a waitlist instead.
- **Linen Concierges** (stored in the `runners` table) apply at `/apply`, are vetted by an admin, set up payouts with Stripe Connect (Express), then accept pickups in their area, wash and fold at home, and return the laundry. They keep 90 percent of each order, transferred through Stripe once the order is delivered and paid.
- **Admins** review applications, watch orders, track Stripe transfers and invoices, and edit settings.

Production URL: `https://app.porchpickuplaundry.com` (Vercel, live, Stripe in live mode). Marketing site: separate repo `DDApp2025/porchpickuplaundry.com` (GitHub Pages, https://porchpickuplaundry.com), whose pages are generated from this app's public facts (see "Marketing site" below).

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
| Scheduled work | GitHub Actions every 15 minutes (`.github/workflows/scheduled-alerts.yml` calls `/api/cron/unaccepted-orders`) and a daily Vercel Cron keepalive (`vercel.json`) |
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
CRON_SECRET=
```

### Stripe locally

With `STRIPE_MOCK=1` the app uses a built-in Stripe test fake (`src/lib/stripe.ts`) and never calls Stripe: booking and the Pay button open a mock Checkout page at `/dev/stripe-checkout/<session>` with "Pay (test)" (a Visa ending 4242), and "Set up payouts with Stripe" opens a mock onboarding page at `/dev/stripe-onboarding/<account>`. The fake also supports a card that declines the off-session charge at pickup, for the tests. Both pages send the same events through the same handler as the real webhook. The `/dev/stripe-*` pages answer 404 unless `STRIPE_MOCK` is set, and the fake never turns on with a live key or on a Vercel production deployment. The fake keeps its state in memory, so restart the dev server and an unfinished mock Checkout session is simply replaced by a new one.

To use real Stripe test mode instead, leave `STRIPE_MOCK` empty, set `STRIPE_SECRET_KEY=sk_test_...` and forward webhooks with the Stripe CLI: `stripe listen --forward-to localhost:3000/api/stripe/webhook --forward-connect-to localhost:3000/api/stripe/webhook`, then put the `whsec_...` it prints in `STRIPE_WEBHOOK_SECRET` (and `STRIPE_CONNECT_WEBHOOK_SECRET`). Test card: 4242 4242 4242 4242, any future date, any CVC.

### Signing in locally

All sign-in is by single-use email link. With `RESEND_API_KEY` empty, emails are not sent: each one is printed in the `npm run dev` console between `[email:logged]` and `[email:end]`, and stored in the `email_log` table (`body_text` column). Copy the `/auth/verify?token=...` link from there.

- Admin: `/admin/login` with an email listed in `settings.admin_emails` (after `npm run seed`, the first admin email already has an account).
- Linen Concierge: `/concierge/login` with an approved Linen Concierge's email (seeded: `demo-runner-1@example.com`, `demo-runner-2@example.com`, `demo-runner-3@example.com`).
- Customer: every link a customer gets (booking confirmation, receipt page, every customer email) carries the order's customer access code `c` (`src/lib/order-access.ts`), so it opens the customer's order page whoever is signed in on the device. Without the code, open `/order/<order id>` and press "Check status: email me a link", or use `/my-orders`.

Sign-in link lifetimes: 15 minutes for Linen Concierges and admins, 30 minutes for customers. Each link works once. The customer access code `c` does not expire. It is an HMAC of the order id keyed with `SUPABASE_SERVICE_ROLE_KEY`, so rotating that key turns off every customer link already sent (tip receipt links work the same way).

### Trying a booking locally

Bookings are only taken while booking is open (see "Booking gate"). `npm run seed` adds 3 approved Linen Concierges with (fake) Stripe payouts set up, which opens it at the default threshold of 3; without them the API answers with the waitlist. The end-to-end setup (`e2e/global-setup.ts`) opens it with a threshold of 1 and one ready test Linen Concierge.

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
| `STRIPE_SECRET_KEY` | server only, Stripe API | empty (with `STRIPE_MOCK=1`) or `sk_test_...` | live key (live since 2026-12-18) |
| `STRIPE_WEBHOOK_SECRET` | server only, verifies `/api/stripe/webhook` (events on your account) | empty with the fake | `whsec_...` of the account endpoint |
| `STRIPE_CONNECT_WEBHOOK_SECRET` | server only, verifies `/api/stripe/webhook` (events on connected accounts) | empty with the fake | `whsec_...` of the Connect endpoint |
| `STRIPE_MOCK` | `1` = built-in Stripe test fake, no network | `1` | empty (never set) |
| `CRON_SECRET` | server only, bearer token for `/api/cron/*` (also a GitHub repository secret for the scheduled workflow) | empty | set (same value as the GitHub secret) |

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

All of this is done and live (Supabase cloud, Vercel, the `app` DNS record, the Resend sending domain, Stripe live mode with both live webhooks, and the marketing form posting to the app). `DEPLOYMENT.md` records how it was set up and how to redo any step. Every push to `main` deploys production. A change that needs a new migration must not be pushed before the migration is applied to the live database (`npx supabase db push --remote`); never edit a migration that has already been applied, add a new one.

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
| Admin | `/admin`, `/admin/applications`, `/admin/concierges`, `/admin/orders`, `/admin/payouts`, `/admin/invoices`, `/admin/sources` (sign-ups, applications, approvals and orders by channel tag), `/admin/waitlist`, `/admin/settings`, `/admin/test-booking` (a real paid test booking while the waitlist shows; admins only) |
| Customer | `/order/[id]`, `/order/[id]/receipt` (after paying, with a PDF), `/order/[id]/checkout-canceled`, `/order/[id]/pay` (opens Stripe Checkout for the booking payment or an unpaid balance), `/order/[id]/tip`, `/my-orders`, `/out-of-area`, `/launching-soon`, `/booking-blocked` |
| Public API | `POST /api/bookings`, `POST /api/waitlist`, `GET /api/booking-status` (`{ open }`), `GET /api/public-facts` (prices, Rush, specialty items, Linen Concierge share, served ZIPs, open status; no personal data), `POST /api/stripe/webhook` |
| Scheduled | `/api/cron/unaccepted-orders` (every 15 minutes, see below), `/api/cron/keepalive` (daily) |
| Crawlers | `/robots.txt`, `/sitemap.xml` (home, `/apply`, `/my-orders`, legal pages) |
| Linen Concierge Stripe setup | `/concierge/profile/stripe/start`, `/concierge/profile/stripe/return`, `/concierge/profile/stripe/dashboard` |
| Legal (draft) | `/terms`, `/privacy`, `/concierge-agreement`, `/liability` (markdown in `/legal/`) |

Order statuses: `awaiting_payment` (booked, card not yet charged; hidden from Linen Concierges; one reminder email after 1 hour, canceled by the cron after 24 hours), `pending` (paid and open to Linen Concierges; a paid order always goes straight here), `pending_out_of_area` (older orders only: a ZIP outside the service area is now refused before payment and nothing is charged), `waiting_for_runners` (older orders only: from before the booking gate; any left are released to `pending` when booking opens), `accepted`, `picked_up`, `washing`, `out_for_delivery`, `delivered` (delivery email, with the Pay link if a balance is still unpaid), `completed` (delivered and paid), `canceled`, `no_show`.

Money (new pricing, Robert 2026-12-17 5:17 PM): $17.99 per bag (the `per_bag_cents` setting, 1799), 2 bag minimum ($35.98; fewer than 2 bags is billed as 2, there is no under-minimum fee), platform keeps 10 percent and pays the card fees, Linen Concierge gets 90 percent (the `platform_fee_pct` setting). Rush is double the regular price (the `rush_pct` setting, 100: Rush adds 100 percent of the subtotal); specialty items (comforter $30, dog bed $20, large blanket $15, set on /admin/settings) are added at pickup. Both are in the total and the Linen Concierge's share. Late cancel (after a Linen Concierge accepts, before pickup) or no show: $10 kept from the booking payment, split $7 Linen Concierge and $3 platform. All amounts are rounded to the nearest cent; the 2-bag Rush minimum is $71.96. Each order stores the price per bag, Rush percent and platform fee percent it was booked at (`orders.per_bag_cents`, `orders.rush_pct`, `orders.platform_fee_pct`), so a settings change never reprices an order already booked; orders booked before 2026-12-17 keep 25 percent Rush and their old fee.

Booking gate (Robert, 2026-12-19; `src/lib/launch.ts`):
- Booking is open when at least `settings.launch_runner_threshold` (3) Linen Concierges are approved and set up with Stripe payouts (`runners.stripe_ready`), counted on every booking. `settings.launch_ready` records the last known state.
- Not open: no order and no charge. The form shows the waitlist (name, email, ZIP; one row per email). Admins are emailed for each new sign-up. Outside the service area the same waitlist is offered.
- Opening (noticed on approval, suspension, Stripe `account.updated`, a threshold change, or the 15-minute cron): each waitlisted person in a served ZIP gets "Porch Pickup Laundry is now open in your area" once, in batches, and admins are emailed. Closing again: new bookings go back to the waitlist and admins are emailed; paid orders carry on.
- A paid order nobody accepts (`src/lib/unaccepted.ts`): admins are emailed once at 12 hours after it opened or 6 PM Las Vegas time the evening before pickup, whichever comes first; still unaccepted 2 hours before the window, it is canceled and refunded in full, and the customer and admins are emailed. If a Linen Concierge gives an order back, it reopens, the other Linen Concierges nearby and the admins are emailed, and those timers restart.
- Admin test bookings (`/admin/test-booking`) skip the gate, are marked "TEST BOOKING by admin" and channel `admin-test`, and fall under the same cancel and refund rule.

Channel tracking (`src/lib/channel.ts`): a `?src=` tag on any public page (both sites) is kept for the visit (sessionStorage on the marketing site, the `ppl_src` cookie here), carried through Stripe Checkout, and stored as `channel` on waitlist sign-ups, Linen Concierge applications (`runners`) and orders. Cleaned to lowercase letters, digits and hyphens, 30 characters at most; no tag is `direct`. `/admin/sources` shows the counts.

Tips (`src/lib/tips.ts`): optional, one per order, $1 to $100, from delivery for 7 days; 100 percent goes to the Linen Concierge in its own transfer, the platform pays the card fee. Tips never touch the order's invoice, split, refunds or transfer parts. The Linen Concierge who did the order cannot tip themselves.

Payments (Stripe, "separate charges and transfers"; design in `docs/UPFRONT_PAYMENTS.md`):
- Card only. Every Checkout session is `payment_method_types: ["card"]`; customers are never offered a bank account. Stripe Link is turned off in the live account. Each charge is a row in `payments` (kind `booking`, `pickup_extra` or `balance`), and a receipt is emailed and shown on the order page after each one.
- Service area first: the ZIP is checked before the booking gate and before any payment. Outside the service area no booking is taken and nothing is charged; the customer can join the waitlist (name, email and ZIP, kept only to tell them when that area is served, removed on request).
- Charge at booking: `/api/bookings` creates the order as `awaiting_payment`, a Stripe Customer and a Checkout session for the 2-bag minimum (plus Rush) that saves the card (`setup_future_usage: off_session`). The booking is confirmed, and the booking emails go out, only when that payment succeeds (webhook `checkout.session.completed`, or the receipt page syncing the session). The customer lands on `/order/<id>/receipt`. An unpaid booking gets one reminder email after 1 hour and is canceled after 24 hours (nothing was charged, so no refund).
- Extra at pickup: when the Linen Concierge confirms the bag count and specialty items, the final total is priced and, if it is above what was paid, the saved card is charged the difference off-session at once. The price never goes down. If that charge fails, the Linen Concierge sees a warning on the order page and still takes the bags, the customer is emailed a Pay link (`/order/<id>/pay`) for the balance, the saved card is retried automatically once a day for 3 days with an email each time, and the customer cannot make new bookings until the balance is paid. At delivery the Linen Concierge is paid their percent (90 now) of what has been collected so far, and the rest when the balance is paid.
- Refunds (Stripe refunds, newest payment first): full refund before a Linen Concierge accepts; after acceptance and before pickup, all but the $10 late cancel fee; no customer cancel after pickup; no show keeps the $10 and refunds the rest. Admin cancels follow the same rules by status.
- When an order is delivered and paid (in either order), the platform transfers `orders.runner_payout_cents` (90 percent at the current setting, or $7 of a late fee) to the Linen Concierge's Stripe Express account (`transfer_group` = order id). Because the share can exceed one charge, the transfer is sent in parts, one per charge (`source_transaction` = that charge, booking charge first), each a row in `transfers` with a `part` number and idempotency key `transfer-<order id>-p<part>`. The platform absorbs Stripe's fees. `/admin/payouts` shows them by week with Retry.
- Linen Concierges must finish Stripe onboarding (after admin approval) before they can accept orders (`runners.stripe_ready`, enforced in `claim_order`). The booking gate counts approved Linen Concierges who are Stripe-ready.
- Live webhooks (Stripe live mode), both at `https://app.porchpickuplaundry.com/api/stripe/webhook`: `app-payments-live` (your account: `checkout.session.completed`, `checkout.session.async_payment_succeeded`, `checkout.session.async_payment_failed`, `payment_intent.succeeded`, `payment_intent.payment_failed`, `charge.refunded`, `transfer.reversed`; Stripe added `transfer.canceled`, which the app ignores) and `app-concierge-accounts-live` (connected accounts: `account.updated`). Unknown events are answered 200 and ignored.

One bag is a standard 13-gallon kitchen bag, tied closed. Linen Concierges count each 13 gallons as one bag. No weights are stated anywhere.

## Marketing site

`DDApp2025/porchpickuplaundry.com` (GitHub Pages). Its pages, prices, structured data (JSON-LD), `sitemap.xml` and `llms.txt` are generated by `scripts/build-facts.mjs` from this app's `GET /api/public-facts` (falling back to `data/facts.json`). A daily GitHub Action there rebuilds, commits only if something changed, and submits changed pages to IndexNow. The booking form posts to `/api/bookings` (Formspree only as a fallback when the app cannot be reached) and shows the waitlist while `/api/booking-status` answers `{ "open": false }`. The root file `google52a8a4460b8acba3.html` is the Google Search Console verification: never delete it. Search notes are in that repo's `SEO_NOTES.md`.

## Project layout

```
supabase/migrations/   schema, functions (claim_order, is_admin), RLS, default settings
src/app/               pages and route handlers (Linen Concierge portal in src/app/concierge, agreement page in src/app/concierge-agreement; the old /runner and /runner-agreement paths permanently redirect)
src/emails/            React Email templates and the shared branded layout
src/lib/orders.ts      order lifecycle: steps, pricing at pickup, cancel rules, invoices
src/lib/bookings.ts    booking intake from the marketing site
src/lib/runners.ts     Linen Concierge approval
src/lib/launch.ts      booking gate: open or waitlist, opening and closing emails
src/lib/unaccepted.ts  12 hour / 6 PM alert and the cancel with full refund 2 hours before pickup
src/lib/order-access.ts  customer access code on every customer link
src/lib/channel.ts     ?src= channel tag cleaning
src/lib/tips.ts        tips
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
