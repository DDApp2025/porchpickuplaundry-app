# Resume Here

Written 2026-12-16 at the end of the autonomous build (playbook `C:\Projects\PPL_MARKETPLACE_BUILD_PLAYBOOK.md`, Sessions 1 to 7).

## Status

All seven sessions are built, committed with `[S1]` to `[S7]` messages, and pushed to https://github.com/DDApp2025/porchpickuplaundry-app (branch `main`). The marketplace runs end to end on a local machine: Linen Concierge applications with document uploads, admin review and approval, Linen Concierge portal with first-accept-wins dispatch and the full status flow, customer booking from the marketing site form, customer order page with invoice and online payment, admin dashboard with Stripe transfers, invoices and settings, 15 branded emails, draft legal pages, and launch gating at 3 approved Linen Concierges who have set up Stripe payouts. Payments run on Stripe (added 2026-12-16, replacing Zelle, Venmo and the manual weekly payout): customers pay by card or US bank account (ACH) through Stripe Checkout from a Pay link emailed at pickup (a bank payment takes a few business days to clear; the Linen Concierge is paid after it clears, and if it fails the customer is emailed to pay again); Linen Concierges set up a Stripe Express account before they can accept orders, and each order's Linen Concierge share (90 percent since 2026-12-17) is transferred to them automatically once it is delivered and paid. Stripe is built and tested only against a built-in test fake (`STRIPE_MOCK=1`); no Stripe account exists yet and no real Stripe call has been made. Nothing is deployed to the internet yet: Supabase cloud, Vercel, Resend, Stripe and DNS need your accounts. The live site porchpickuplaundry.com is unchanged; the form change waits on branch `app-backend-form`. Test results (2026-12-16, final, after adding bank account payments): 68 of 68 unit tests; 23 of 23 end-to-end tests against the dev server on a freshly reset database (Stripe replaced by its built-in test fake). Production build check (`npm run build` + `next start`): the Linen Concierge application and approval, Linen Concierge portal, admin pages and full happy path tests (9 tests) passed 10 rounds in a row, 90 of 90, no retries. Forms that still use Next.js server actions (Known issues, item 1) can still fail rarely in production.

## What runs today

Everything below runs on this machine at http://localhost:3000 after the commands in "How to pick up the build". None of it is on the internet yet.

- Linen Concierge application with 4 document uploads (safety-checked): http://localhost:3000/apply
- Admin sign-in by email link: http://localhost:3000/admin/login
- Admin home with stats and LAUNCH READY banner: http://localhost:3000/admin
- Application review with inline documents, Approve / Request info / Reject: http://localhost:3000/admin/applications
- Linen Concierges (with Stripe status and Refresh from Stripe), Orders (with audit trail and transfer), Payouts (Stripe transfers by week, Retry, Pay Linen Concierge anyway for waived invoices, CSV), Invoices (aged, Mark paid outside Stripe, Waive, Reminder with Pay link), Settings: http://localhost:3000/admin/concierges , /admin/orders , /admin/payouts , /admin/invoices , /admin/settings
- Linen Concierge sign-in: http://localhost:3000/concierge/login ; portal with available orders (refresh every 30 seconds), My orders, order steps, earnings (Stripe transfers), profile with "Set up payouts with Stripe": http://localhost:3000/concierge
- Stripe (with `STRIPE_MOCK=1` in `.env.local`): the Pay button opens a mock Checkout page with "Pay (test)", and Stripe setup opens a mock onboarding page with "Finish onboarding (test)": http://localhost:3000/dev/stripe-checkout/... , /dev/stripe-onboarding/... (404 without `STRIPE_MOCK`)
- Stripe webhook: `POST http://localhost:3000/api/stripe/webhook`
- Booking API used by the marketing form: `POST http://localhost:3000/api/bookings`
- Customer order page (email-link gated) with the Pay button: http://localhost:3000/order/<order id> ; Pay link (no sign-in needed, opens Stripe Checkout): http://localhost:3000/order/<order id>/pay
- Draft legal pages with the pending-review banner: http://localhost:3000/terms , /privacy , /concierge-agreement , /liability
- Email previews: `npm run email:render` writes all 15 emails to `email-previews/`
- Marketing form change (new Email field, posts to the app, falls back to Formspree): branch https://github.com/DDApp2025/porchpickuplaundry.com/tree/app-backend-form

## What needs you (in order)

Full click-by-click steps are in `DEPLOYMENT.md`. The checklist is in `DEFERRED.md`.

1. **Create the Supabase cloud project** named `porchpickuplaundry` (West US). Then in `C:\Projects\porchpickuplaundry-app`: `npx supabase login`, `npx supabase link --project-ref <ref>`, `npx supabase db push`. Set Auth Site URL to `https://app.porchpickuplaundry.com`. (DEPLOYMENT.md step 1)
2. **Create the Vercel project**: import `DDApp2025/porchpickuplaundry-app`, add the 11 environment variables listed in DEPLOYMENT.md step 3 (the 3 Stripe ones come from step 6), deploy, add domain `app.porchpickuplaundry.com`.
3. **Create the Resend account**: add and verify domain `porchpickuplaundry.com`, create an API key, put it in Vercel as `RESEND_API_KEY`, redeploy. (DEPLOYMENT.md step 2)
4. **Add DNS records** for porchpickuplaundry.com: CNAME `app` to `cname.vercel-dns.com`, plus the SPF, DKIM and MX records Resend shows. Do not touch the GitHub Pages records. (DEPLOYMENT.md step 4)
5. **Have an attorney review** `legal/independent-contractor-agreement.md`, `legal/terms-of-service.md`, `legal/privacy-policy.md`, `legal/liability-disclaimer.md`. Fill every `[BRACKETED]` placeholder and resolve each `[CONFIRM WITH COUNSEL: ...]` note. Then set `SHOW_DRAFT_BANNER = false` in `src/app/(legal)/draft-banner.tsx`, commit and push.
6. **Set up Stripe** (DEPLOYMENT.md step 2b): create the Stripe account, enable Connect with Express accounts, set branding, copy the test secret key, create the two webhook endpoints at `https://app.porchpickuplaundry.com/api/stripe/webhook` (your account: `checkout.session.completed`, `checkout.session.async_payment_succeeded`; connected accounts: `account.updated`), put `STRIPE_SECRET_KEY`, `STRIPE_WEBHOOK_SECRET` and `STRIPE_CONNECT_WEBHOOK_SECRET` in Vercel, redeploy, and run one test payment and transfer. Switch to live keys only when you launch (step 2b.10). Then sign in at https://app.porchpickuplaundry.com/admin/login, confirm the admin email list on `/admin/settings`, and check it shows Stripe mode `test`.
7. **First Linen Concierge recruitment plan**: bookings queue as "Waiting for Linen Concierges" until 3 Linen Concierges are approved and have finished Stripe payout setup.
   1. Share `https://app.porchpickuplaundry.com/apply` (for example on the marketing site, Nextdoor and local Facebook groups for Las Vegas, Henderson, Summerlin and North Las Vegas, and with people you already know who do laundry well).
   2. Review each application on `/admin/applications` within 2 business days (the confirmation email promises this). Call the reference before approving.
   3. Each approved Linen Concierge signs in and presses "Add your bank account" on `/concierge/profile` (the approval email tells them to). Stripe collects their bank and tax details; the app never sees them. `/admin/concierges` shows each Linen Concierge's Stripe status.
   4. When the third Linen Concierge is approved and set up with Stripe, `/admin` shows LAUNCH READY, waiting bookings open automatically, and Linen Concierges in those ZIP codes are emailed.
8. **Merge the marketing form change** after steps 1 to 4 work: `cd C:\Projects\porchpickuplaundry.com`, `git checkout main`, `git pull`, `git merge app-backend-form`, `git push`. Then submit one real test booking on https://porchpickuplaundry.com. (DEPLOYMENT.md step 6)
9. **Insurance**: get a general liability quote for the platform operator entity.

## Assumptions I made that you should review

Every judgment call is in `RUNLOG.md` with its reason. The ones most worth a look:

- **Marketing site not changed live.** The form change is on branch `app-backend-form`, not `main`, because the app is not online yet and the live form would have stopped working. It adds a required **Email** field (the old form had none, and status emails, invoices and the customer sign-in link need one).
- **Service area**: 57 standard residential ZIPs verified against zip-codes.com Clark County data. Excluded rural 89124 (Mt Charleston area) and 89161 (Mountain Springs), plus P.O. Box and business-only ZIPs. Edit on `/admin/settings`.
- **Cancel rules**: free until a Linen Concierge accepts; after that and before pickup, $10 late cancel fee ($7 Linen Concierge, $3 platform); no online cancel after pickup. A Linen Concierge can report "customer not there" before pickup, charged the same $10.
- **Delivery fee split**: the $10 under-2-bag delivery fee is part of the order total and split like the rest (that fee was removed on 2026-12-17).
- **Repricing at pickup**: the Linen Concierge enters the real bag count at pickup and the order is repriced; the per-bag price stays the one stored at booking.
- **Estimated return** shown to customers is 24 hours after pickup (changed from 48 at Robert's request).
- **Sign-in links** are built in the app (Supabase has only one link lifetime): 15 minutes for Linen Concierges and admins, 30 minutes for customers, single use, opened with a Continue button so email scanners cannot use them up.
- **Privacy**: Linen Concierges see only area, ZIP, date, window, bags and pay until they accept; then they see the customer's name, phone and address.
- **Admin revenue** on `/admin` is the platform's share for the week (10 percent since 2026-12-17) (gross and Linen Concierge payouts shown next to it).
- **Stripe payments** (all in RUNLOG under "Stripe"): the customer is emailed a Pay link at pickup and may pay from then on; the Linen Concierge's share is transferred only when the order is delivered **and** paid (a waived invoice needs "Pay Linen Concierge anyway" on `/admin/payouts`); the platform pays Stripe's fees; Linen Concierges cannot accept orders until their Stripe account can receive transfers, and launch gating counts only those Linen Concierges; "Mark paid outside Stripe" stays on `/admin/invoices` for cash or check; the Pay link works for anyone who has it (like a payment link), so it is not tied to sign-in; the weekly Monday payout report and its "Mark paid" were removed, and `/admin/payouts` now lists transfers by week (delivery date, Las Vegas time).
- **Request info** on an application emails your note; the applicant replies by email (no applicant re-upload page in Phase 1).
- **Extra schema fields** beyond Section 6 (`runners.email`, `runners.drivers_license`, `runners.agreements`, `orders.delivery_fee_cents`, `orders.late_cancel_fee_cents`, `login_links` and `email_log` tables, and others): listed in RUNLOG.
- **Fourth legal page** `/liability` added for the Liability Disclaimer.
- **Next.js 15 pinned** (`create-next-app@15`) because the playbook locks Next.js 15 while `@latest` is now a newer major.

## Known issues

1. **Some forms still use Next.js server actions.** In production builds a Next.js server action that redirects or refreshes the page sometimes never finishes in the browser (a runtime problem in Next.js/React, see RUNLOG 2026-12-16). Admin forms and the Linen Concierge's order status buttons now post plain HTML forms to `/admin/act` and `/concierge/act`, which cannot hit it. Still on server actions: the Linen Concierge application form (`/apply`), the sign-in link forms, Accept on the Linen Concierge home page, the Linen Concierge profile form, and the customer cancel and status-link forms on `/order/[id]`. In production-build testing these failed rarely (the application form once in about 60 submissions); a reload recovers. Moving them to the same plain-form pattern removes the risk.
2. **No rate limiting** on `POST /api/bookings` or the sign-in link forms beyond the spam honeypot and one order link per email per minute. Add Vercel firewall rules or a rate limiter before heavy traffic.
3. **Bookings without email**: visitors on an old cached copy of the marketing page can still book without an email; those customers get no emails, so follow up by text.
4. **Uploaded files are not virus scanned.** They are checked by name, type allowlist, size and real file signature, stored in a private bucket, and only shown to admins through 10 minute links.
5. **List caps**: `/admin/orders` shows at most 200 rows (with a note), `/admin/invoices` at most 300 rows (no note).
6. **Not exercised in this run**: the optional `Dockerfile` was written but not built; real email sending through Resend (only the local logging path ran); the deployment steps in `DEPLOYMENT.md`.
7. **Marketing-site E2E tests skip in CI** because CI has no copy of `DDApp2025/porchpickuplaundry.com`; they run locally when that repo sits next to this one.
8. **GitHub Actions warning**: `actions/checkout@v4`, `actions/setup-node@v4`, `actions/upload-artifact@v4` run on a deprecated Node 20 runtime (GitHub forces Node 24 for now). Bump the action versions when newer majors are available.
9. **Parallel build**: Sessions 3, 4 and 6 were written by three parallel agents with strict file boundaries and then verified as a whole (lint, typecheck, unit and E2E tests). That code was checked by tests, not read line by line by a reviewer.
10. **Stripe is tested only against the built-in fake.** No real Stripe test-mode call has run; the first real run is DEPLOYMENT.md step 2b.9. Refunds, disputes and chargebacks are handled in the Stripe dashboard only (no app screen); a refund after a transfer needs the transfer reversed there too. If a webhook is missed, the invoice is still marked paid when the customer returns from Checkout or opens the Pay link again; if neither happens, check Stripe and use "Mark paid outside Stripe" with the payment id as reference (that pays the Linen Concierge from the platform balance).
11. **Earlier em-dash checks were invalid** (a grep quirk); fixed with `npm run check:emdash`, which now runs in CI and finds none in this repo or the marketing repo.

## How to pick up the build

```bash
# 1. Start Docker Desktop, then:
cd C:\Projects\porchpickuplaundry-app
git pull
npm install
npx supabase start                 # local Postgres, Auth, Storage
npx supabase db reset              # apply all migrations to a clean local database
npm run seed                       # 3 approved demo Linen Concierges, 5 demo orders, admin user

# 2. Check everything (each should pass):
npm run check:emdash
npm run lint
npm run typecheck
npm test                           # 66 unit tests
npm run build
npx supabase db reset              # fresh database for the E2E run
npm run test:e2e                   # 22 end-to-end tests, starts the dev server itself (with the Stripe fake)

# 3. Use it:
npm run seed
npm run dev                        # http://localhost:3000
# Sign in at /admin/login with rsmith@spiregroupinc.com (first admin email). The sign-in link
# prints in this terminal between [email:logged] and [email:end]; open it and press Continue.
```

`.env.local` is already set up on this machine for the local Supabase (it is not in Git). On another machine, create it from `.env.example` with the values from `npx supabase status` (see README.md).

Useful references: `README.md` (setup and architecture), `DEPLOYMENT.md` (cloud runbook), `RUNLOG.md` (every decision), `DEFERRED.md` (operator checklist).
