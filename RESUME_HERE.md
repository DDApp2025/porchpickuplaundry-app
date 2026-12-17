# Resume Here

Written 2026-12-16 at the end of the autonomous build (playbook `C:\Projects\PPL_MARKETPLACE_BUILD_PLAYBOOK.md`, Sessions 1 to 7).

## Status

All seven sessions are built, committed with `[S1]` to `[S7]` messages, and pushed to https://github.com/DDApp2025/porchpickuplaundry-app (branch `main`). The marketplace runs end to end on a local machine: Runner applications with document uploads, admin review and approval, Runner portal with first-accept-wins dispatch and the full status flow, customer booking from the marketing site form, customer order page with invoice, admin dashboard with weekly payouts, invoices and settings, 14 branded emails, draft legal pages, and launch gating at 3 approved Runners. Nothing is deployed to the internet yet: Supabase cloud, Vercel, Resend and DNS need your accounts. The live site porchpickuplaundry.com is unchanged; the form change waits on branch `app-backend-form`. Test results (2026-12-16, after the admin email, 24 hour return and blank-page fixes): 39 of 39 unit tests; 19 of 19 end-to-end tests against the dev server on a freshly reset database. Production build check (`npm run build` + `next start`): the admin tests (Runner application and approval, admin pages, full happy path) passed 10 rounds in a row with no failures and no retries. An earlier 10-round run on the same code had 2 failures, both outside admin actions: once the public Runner application form did not reach its thanks page, and once a page element did not appear (step not identified). So the public and Runner/customer forms, which still use Next.js server actions, can still fail intermittently in production (Known issues, item 1).

## What runs today

Everything below runs on this machine at http://localhost:3000 after the commands in "How to pick up the build". None of it is on the internet yet.

- Runner application with 4 document uploads (safety-checked): http://localhost:3000/apply
- Admin sign-in by email link: http://localhost:3000/admin/login
- Admin home with stats and LAUNCH READY banner: http://localhost:3000/admin
- Application review with inline documents, Approve / Request info / Reject: http://localhost:3000/admin/applications
- Runners, Orders (with audit trail), Payouts (weekly report, Mark paid, CSV), Invoices (aged, Mark paid, Waive, Reminder), Settings: http://localhost:3000/admin/runners , /admin/orders , /admin/payouts , /admin/invoices , /admin/settings
- Runner sign-in: http://localhost:3000/runner/login ; portal with available orders (refresh every 30 seconds), My orders, order steps, earnings, profile: http://localhost:3000/runner
- Booking API used by the marketing form: `POST http://localhost:3000/api/bookings`
- Customer order page (email-link gated): http://localhost:3000/order/<order id>
- Draft legal pages with the pending-review banner: http://localhost:3000/terms , /privacy , /runner-agreement , /liability
- Email previews: `npm run email:render` writes all 14 emails to `email-previews/`
- Marketing form change (new Email field, posts to the app, falls back to Formspree): branch https://github.com/DDApp2025/porchpickuplaundry.com/tree/app-backend-form

## What needs you (in order)

Full click-by-click steps are in `DEPLOYMENT.md`. The checklist is in `DEFERRED.md`.

1. **Create the Supabase cloud project** named `porchpickuplaundry` (West US). Then in `C:\Projects\porchpickuplaundry-app`: `npx supabase login`, `npx supabase link --project-ref <ref>`, `npx supabase db push`. Set Auth Site URL to `https://app.porchpickuplaundry.com`. (DEPLOYMENT.md step 1)
2. **Create the Vercel project**: import `DDApp2025/porchpickuplaundry-app`, add the 8 environment variables listed in DEPLOYMENT.md step 3, deploy, add domain `app.porchpickuplaundry.com`.
3. **Create the Resend account**: add and verify domain `porchpickuplaundry.com`, create an API key, put it in Vercel as `RESEND_API_KEY`, redeploy. (DEPLOYMENT.md step 2)
4. **Add DNS records** for porchpickuplaundry.com: CNAME `app` to `cname.vercel-dns.com`, plus the SPF, DKIM and MX records Resend shows. Do not touch the GitHub Pages records. (DEPLOYMENT.md step 4)
5. **Have an attorney review** `legal/independent-contractor-agreement.md`, `legal/terms-of-service.md`, `legal/privacy-policy.md`, `legal/liability-disclaimer.md`. Fill every `[BRACKETED]` placeholder and resolve each `[CONFIRM WITH COUNSEL: ...]` note. Then set `SHOW_DRAFT_BANNER = false` in `src/app/(legal)/draft-banner.tsx`, commit and push.
6. **Update payment handles**: sign in at https://app.porchpickuplaundry.com/admin/login and on `/admin/settings` replace the placeholders `payments@porchpickuplaundry.com` (Zelle) and `@PorchPickupLaundry` (Venmo) with the real accounts customers should pay. Also confirm the admin email list.
7. **First Runner recruitment plan**: bookings queue as "Waiting for Runners" until 3 Runners are approved.
   1. Share `https://app.porchpickuplaundry.com/apply` (for example on the marketing site, Nextdoor and local Facebook groups for Las Vegas, Henderson, Summerlin and North Las Vegas, and with people you already know who do laundry well).
   2. Review each application on `/admin/applications` within 2 business days (the confirmation email promises this). Call the reference before approving.
   3. Collect a W-9 from each approved Runner (they upload it on `/runner/profile`, or you upload it).
   4. When the third Runner is approved, `/admin` shows LAUNCH READY, waiting bookings open automatically, and Runners in those ZIP codes are emailed.
8. **Merge the marketing form change** after steps 1 to 4 work: `cd C:\Projects\porchpickuplaundry.com`, `git checkout main`, `git pull`, `git merge app-backend-form`, `git push`. Then submit one real test booking on https://porchpickuplaundry.com. (DEPLOYMENT.md step 6)
9. **Insurance**: get a general liability quote for the platform operator entity.

## Assumptions I made that you should review

Every judgment call is in `RUNLOG.md` with its reason. The ones most worth a look:

- **Marketing site not changed live.** The form change is on branch `app-backend-form`, not `main`, because the app is not online yet and the live form would have stopped working. It adds a required **Email** field (the old form had none, and status emails, invoices and the customer sign-in link need one).
- **Service area**: 57 standard residential ZIPs verified against zip-codes.com Clark County data. Excluded rural 89124 (Mt Charleston area) and 89161 (Mountain Springs), plus P.O. Box and business-only ZIPs. Edit on `/admin/settings`.
- **Cancel rules**: free until a Runner accepts; after that and before pickup, $10 late cancel fee ($7 Runner, $3 platform); no online cancel after pickup. A Runner can report "customer not there" before pickup, charged the same $10.
- **Delivery fee split**: the $10 under-2-bag delivery fee is part of the order total and split 89/11 like the rest.
- **Repricing at pickup**: the Runner enters the real bag count at pickup and the order is repriced; the per-bag price stays the one stored at booking.
- **Estimated return** shown to customers is 24 hours after pickup (changed from 48 at Robert's request).
- **Sign-in links** are built in the app (Supabase has only one link lifetime): 15 minutes for Runners and admins, 30 minutes for customers, single use, opened with a Continue button so email scanners cannot use them up.
- **Privacy**: Runners see only area, ZIP, date, window, bags and pay until they accept; then they see the customer's name, phone and address.
- **Admin revenue** on `/admin` is the platform's 11 percent share for the week (gross and Runner payouts shown next to it).
- **Payout report** counts orders by delivery date (late fees by cancel date) for Sunday to Saturday in Las Vegas time; re-running never double-counts.
- **Request info** on an application emails your note; the applicant replies by email (no applicant re-upload page in Phase 1).
- **Extra schema fields** beyond Section 6 (`runners.email`, `runners.drivers_license`, `runners.agreements`, `orders.delivery_fee_cents`, `orders.late_cancel_fee_cents`, `login_links` and `email_log` tables, and others): listed in RUNLOG.
- **Fourth legal page** `/liability` added for the Liability Disclaimer.
- **Next.js 15 pinned** (`create-next-app@15`) because the playbook locks Next.js 15 while `@latest` is now a newer major.

## Known issues

1. **Runner and customer pages still use the older form handling.** The blank-page problem (fixed for admin pages on 2026-12-16, see RUNLOG) came from the Next.js/React runtime: in production builds, a server action that redirects or refreshes the page through the Next.js client router sometimes never finishes in the browser. Admin forms now post as plain HTML forms to `/admin/act` and reload the page, which cannot hit it. The Runner application form (`/apply`), the sign-in forms, the Runner portal (`/runner/...`) and the customer order page (`/order/[id]`) still use server actions. In production-build testing these failed intermittently a few times (see "Status"); a reload recovers. Moving them to the same plain-form pattern as the admin pages would remove that risk.
2. **No rate limiting** on `POST /api/bookings` or the sign-in link forms beyond the spam honeypot and one order link per email per minute. Add Vercel firewall rules or a rate limiter before heavy traffic.
3. **Bookings without email**: visitors on an old cached copy of the marketing page can still book without an email; those customers get no emails, so follow up by text.
4. **Uploaded files are not virus scanned.** They are checked by name, type allowlist, size and real file signature, stored in a private bucket, and only shown to admins through 10 minute links.
5. **List caps**: `/admin/orders` shows at most 200 rows (with a note), `/admin/invoices` at most 300 rows (no note).
6. **Not exercised in this run**: the optional `Dockerfile` was written but not built; real email sending through Resend (only the local logging path ran); the deployment steps in `DEPLOYMENT.md`.
7. **Marketing-site E2E tests skip in CI** because CI has no copy of `DDApp2025/porchpickuplaundry.com`; they run locally when that repo sits next to this one.
8. **GitHub Actions warning**: `actions/checkout@v4`, `actions/setup-node@v4`, `actions/upload-artifact@v4` run on a deprecated Node 20 runtime (GitHub forces Node 24 for now). Bump the action versions when newer majors are available.
9. **Parallel build**: Sessions 3, 4 and 6 were written by three parallel agents with strict file boundaries and then verified as a whole (lint, typecheck, unit and E2E tests). That code was checked by tests, not read line by line by a reviewer.
10. **Earlier em-dash checks were invalid** (a grep quirk); fixed with `npm run check:emdash`, which now runs in CI and finds none in this repo or the marketing repo.

## How to pick up the build

```bash
# 1. Start Docker Desktop, then:
cd C:\Projects\porchpickuplaundry-app
git pull
npm install
npx supabase start                 # local Postgres, Auth, Storage
npx supabase db reset              # apply all migrations to a clean local database
npm run seed                       # 3 approved demo Runners, 5 demo orders, admin user

# 2. Check everything (each should pass):
npm run check:emdash
npm run lint
npm run typecheck
npm test                           # 37 unit tests
npm run build
npx supabase db reset              # fresh database for the E2E run
npm run test:e2e                   # 19 end-to-end tests, starts the dev server itself

# 3. Use it:
npm run seed
npm run dev                        # http://localhost:3000
# Sign in at /admin/login with rsmith@spiregroupinc.com (first admin email). The sign-in link
# prints in this terminal between [email:logged] and [email:end]; open it and press Continue.
```

`.env.local` is already set up on this machine for the local Supabase (it is not in Git). On another machine, create it from `.env.example` with the values from `npx supabase status` (see README.md).

Useful references: `README.md` (setup and architecture), `DEPLOYMENT.md` (cloud runbook), `RUNLOG.md` (every decision), `DEFERRED.md` (operator checklist).
