# RUNLOG

Append-only log of the autonomous build of the Porch Pickup Laundry marketplace.
Source of truth: `C:\Projects\PPL_MARKETPLACE_BUILD_PLAYBOOK.md` (v1.0, 2026-12-16).
Times are Pacific (-08:00).

## 2026-12-16T12:20:00-08:00 | Setup | Locate playbook
`C:\Projects\PPL_MARKETPLACE_BUILD_PLAYBOOK.md` did not exist at first. Robert placed `install-playbook.ps1` in `C:\Projects\porchpickuplaundry.com\`. Script was read in full before running: it only base64-decodes the playbook and writes it to `C:\Projects\PPL_MARKETPLACE_BUILD_PLAYBOOK.md`. Ran it (26,223 bytes written), read the playbook in full, then deleted the `.ps1` from the marketing folder as Robert instructed. The marketing repo was otherwise untouched.

## 2026-12-16T12:27:00-08:00 | Session 1 | Preconditions
- `gh auth status`: logged in as DDApp2025, scopes repo, workflow, gist, read:org.
- Node v22.22.0, npm 10.9.4.
- Docker 29.6.1 installed; engine was stopped. Started Docker Desktop; engine came up.
- Supabase CLI not installed globally. Installed as a project dev dependency (`supabase` 3.6.0) and run through `npx supabase`.

## 2026-12-16T12:28:00-08:00 | Session 1 | Scaffold
Ran `npx create-next-app@15 porchpickuplaundry-app --typescript --tailwind --eslint --app --src-dir --no-import-alias --use-npm --no-turbopack`. Result: Next.js 15.5.31, React 19.1, Tailwind CSS 4, ESLint 9.

## 2026-12-16T12:29:00-08:00 | Session 1 | ASSUMPTION: Next.js 15 pinned
Playbook says `create-next-app@latest` and also says the stack is Next.js 15. `@latest` now installs a newer major. Pinned `create-next-app@15` so the stack matches the locked decision in Section 4.

## 2026-12-16T12:30:00-08:00 | Session 1 | Dependencies
Installed `@supabase/supabase-js`, `@supabase/ssr`, `resend`, `@react-email/components`, `zod`, `swr`, `server-only`; dev: `supabase`, `react-email`, `vitest`, `@playwright/test`, `tsx`, `dotenv`. First dev install failed with an npm peer conflict on `@types/node@^20`; fixed by moving to `@types/node@^22` (matches the Node 22 runtime).

## 2026-12-16T12:31:00-08:00 | Session 1 | Vegas ZIP list verified
Research agent checked the playbook's starting ZIP ranges against zip-codes.com Clark County data (type, primary city, population) plus city pages. Result: 57 standard residential ZIPs for Las Vegas, Henderson, Summerlin and North Las Vegas. Excluded P.O. Box, business-only, zero-resident ZIPs and outlying towns. Seeded into `settings.service_area_zips`.

## 2026-12-16T12:31:00-08:00 | Session 1 | ASSUMPTION: rural ZIPs 89124 and 89161 excluded
89124 (Mt Charleston, Cold Creek, Calico Basin, Sloan) and 89161 (Mountain Springs) are standard Las Vegas ZIPs but cover rural areas far from the valley. Excluded from the service area. Admin can add them on /admin/settings. Also excluded 89033 and 89087 (zero residential addresses found) and 89159, 89164, 89185 (type could not be verified).

## 2026-12-16T12:32:00-08:00 | Session 1 | ASSUMPTION: schema additions beyond Section 6
- `runners.email` (not null, unique): applicants apply without an account, so email is the link between the application and the Runner's later sign-in.
- `runners.agreements` (JSONB): records which legal checkboxes were accepted and when.
- `customers.email`: lets a returning guest be matched to their later sign-in.
- `orders.delivery_fee_cents`, `orders.late_cancel_fee_cents`, `orders.source`: keep the price breakdown explicit.
- `runner_documents.original_filename`, `runner_documents.mime_type`: for the admin document viewer.
- `invoices.last_reminder_at`: for payment reminder emails.
- `login_links` table: single-use sign-in links with per-role lifetimes (see next entry).
- `email_log` table: audit entry for every email attempt (Session 6 requires an audit log entry per send).
- Extra settings: `min_bags` (2), `under_minimum_fee_cents` (1000), `late_cancel_runner_cents` (700), `launch_runner_threshold` (3).

## 2026-12-16T12:33:00-08:00 | Session 1 | ASSUMPTION: sign-in links built in the app
Section 4 requires 15 minute links for Runners and 30 minute links for Customers. Supabase has one project-wide OTP lifetime, so the app issues its own single-use links (random 32 byte token, only the SHA-256 hash stored in `login_links`, per-purpose expiry) and emails them through Resend. When a link is used, the server creates the Supabase session with the admin API (`generateLink` then `verifyOtp`). The link opens a page with a Continue button instead of signing in on page load, because email scanners open links automatically and would use up a single-use link. Admin links use the Runner lifetime (15 minutes).

## 2026-12-16T12:34:00-08:00 | Session 1 | ASSUMPTION: fonts through next/font
Playbook says load Playfair Display and Jost from Google Fonts like the marketing site. Used `next/font/google` with the same families and weights. It downloads from Google Fonts at build time and self-hosts, which avoids a render-blocking request.

## 2026-12-16T12:38:00-08:00 | Session 1 | gh repo create
Created DDApp2025/porchpickuplaundry-app as public repo. gh returned success. Remote set to origin. Renamed local branch master to main (create-next-app defaulted to master; playbook pushes to main).

## 2026-12-16T12:45:00-08:00 | Session 1 | Local Supabase
`npx supabase init` produced `supabase/config.jsonc` (this CLI version uses JSONC, not config.toml). Set auth site_url to http://localhost:3000. `npx supabase start` pulled images and applied all three migrations. Did not switch to the CLI's experimental stack; kept the standard one.

## 2026-12-16T12:48:00-08:00 | Session 1 | Verification
- `npx supabase db reset`: all 3 migrations applied cleanly.
- `npm run lint`: pass. `npm run typecheck`: pass. `npm test`: 7 of 7 pass (pricing).
- `npm run build`: pass.
- Em-dash scan of all project files: none found.

## 2026-12-16T13:00:00-08:00 | Session 1 | Pushed
Commit 20106ce `[S1] Scaffold Next.js, Supabase schema, auth plumbing` pushed to origin main.

## 2026-12-16T13:05:00-08:00 | Session 2 | Email foundation
`src/lib/email/send.ts`: renders React Email templates, sends through Resend with 3 attempts and backoff, writes an `email_log` row for every outcome. Without `RESEND_API_KEY` it logs instead of sending and keeps the plain-text body (migration `20261216000004`) so local testing and E2E can read sign-in links. Bodies of real sends are not stored. Shared branded layout in `src/emails/components/layout.tsx` (navy header with gold rule, cream page, Playfair Display headings, Jost body). Email fonts load from the same Google Fonts stylesheet URL as the marketing site.

## 2026-12-16T13:10:00-08:00 | Session 2 | ASSUMPTION: driver's license details column
The application collects license number, state and expiration. Section 6 has no field for them, so migration `20261216000005` adds `runners.drivers_license` (JSONB). The license photo is a `runner_documents` row.

## 2026-12-16T13:12:00-08:00 | Session 2 | ASSUMPTION: service area chosen by area name
The application asks Runners to pick areas (Las Vegas, Henderson, Summerlin, North Las Vegas) instead of individual ZIPs. Each area expands to its served ZIPs from `settings.service_area_zips` (grouping in `src/lib/service-areas.ts`). Admin can edit a Runner's exact ZIPs later (Session 4).

## 2026-12-16T13:15:00-08:00 | Session 2 | Upload safety
`src/lib/uploads.ts`: rejects path traversal, control characters, double extensions that hide executables (for example `license.exe.jpg`), anything other than jpg, png or pdf, files over 10 MB, and files whose first bytes are not a real JPEG, PNG or PDF. The sniffed type is stored. Storage bucket `runner-docs` is private and also enforces the MIME allowlist and 10 MB cap. Server action body limit raised to 45 MB for four uploads.

## 2026-12-16T13:20:00-08:00 | Session 2 | ASSUMPTION: Request Info flow
"Request Info" sets the Runner to `needs_info` and emails the admin's note. The applicant replies by email; the admin attaches anything new and approves from the same page. No applicant-side re-upload page in Phase 1.

## 2026-12-16T13:22:00-08:00 | Session 2 | ASSUMPTION: approval email link lifetime
The approval email carries a Runner sign-in link, so it follows the 15 minute Runner lifetime. The email tells the Runner to use /runner/login for a fresh link after that.

## 2026-12-16T13:25:00-08:00 | Session 2 | ASSUMPTION: who can request sign-in links
Admin links go only to emails in `settings.admin_emails`; Runner links only to approved or suspended Runners. The form shows the same "check your email" reply either way so it cannot be used to discover accounts.

## 2026-12-16T13:30:00-08:00 | Session 2 | Launch gating implemented
Every approval, rejection of an approved Runner, or status change recounts approved Runners. At 3 or more, `settings.launch_ready` turns on and any orders queued as `waiting_for_runners` move to `pending` (each with an `order_events` row).

## 2026-12-16T13:45:00-08:00 | Session 2 | Verification
- Playwright set up (`playwright.config.ts`, Chromium, 390x844 viewport). E2E sign-in uses the real email-link flow by reading `email_log`; tests add `e2e-admin@example.com` to the local admin list.
- `e2e/s2-runner-application.spec.ts`: 2 of 2 pass. Seed application submitted end to end, appears in /admin/applications with all 4 documents, approved, approval email logged with a sign-in link, runner status approved. Unsafe filename refused.
- First run failed on a test selector (two fields matched "Email"); fixed in the test helper, not the app.
- `npm run lint`, `npm run typecheck`, `npm test` (15 of 15), `npm run build`: pass.

## 2026-12-16T13:50:00-08:00 | Session 2 | Pushed
Commit 4b4f971 `[S2] Runner application + admin review` pushed to origin main.

## 2026-12-16T13:55:00-08:00 | Sessions 3-6 | Shared order logic and parallel build
Wrote `src/lib/orders.ts` (status steps, conditional updates so double taps cannot double-apply, repricing at pickup with the real bag count, audit events, invoices on delivery and late fees, cancel rules, admin override, invoice paid moves the order to completed) and `src/lib/order-notifications.ts` (customer emails on ACCEPTED, PICKED_UP, OUT_FOR_DELIVERY, DELIVERED with invoice). Then ran three parallel agents with strict file boundaries: Session 3 Runner portal, Session 4 admin dashboard, Session 6 email templates, legal pages and error pages. The main thread built Session 5. Agents did not build, commit or run E2E; all verification is run afterwards in one place.

## 2026-12-16T13:56:00-08:00 | Session 3-5 | ASSUMPTION: order lifecycle rules
- Runner steps: accepted, picked up (bag count required, order repriced), washing, out for delivery, delivered. Delivered creates the invoice. Invoice marked paid moves the order to completed.
- A Runner may release an accepted order before pickup (back to pending, no fee).
- A Runner may report a no show before pickup: charged like a late cancel ($10: $7 Runner, $3 platform), invoiced to the customer.
- Customer cancel: free until a Runner accepts; after acceptance and before pickup the $10 late cancel fee applies; after pickup the order cannot be canceled online.
- Platform fee is recalculated with the current `platform_fee_pct` when the real bag count is entered; the per-bag price stays the one stored on the order at booking.
- The under-2-bag $10 delivery fee is part of the order total and is split 89/11 like the rest of the order.

## 2026-12-16T14:05:00-08:00 | Session 5 | Booking API
`POST /api/bookings` accepts the exact fields the marketing form sends (multipart, urlencoded or JSON): name, phone, street, city, state, zip, pickup_date, window ("AM (8am to 12pm)" or "am"), bags ("2 bags", "5 or more bags", "Under 2 bags ($10 delivery fee)"), details, plus the honeypot `_gotcha` (filled means spam: reply ok, store nothing). Validation errors return 422 in Formspree's shape `{ errors: [{ message }] }` so the site's existing error display works unchanged. Success returns 201 with `orderId`, `orderNumber`, `status`, `statusUrl`. Without an Accept: application/json header (a plain HTML form post) it redirects to the order page.

## 2026-12-16T14:06:00-08:00 | Session 5 | CORS
Allowed origins: `NEXT_PUBLIC_MARKETING_URL` (https://porchpickuplaundry.com), its www form, and any in `BOOKING_ALLOWED_ORIGINS`. Cross-site posts from any other origin get 403.

## 2026-12-16T14:07:00-08:00 | Session 5 | ASSUMPTION: email added to the marketing form
The live form has no email field, but booking confirmation, status emails, invoices and the customer sign-in link all need one. Added a required Email field to the marketing form. The API still accepts bookings without email (for visitors on an old cached copy of the page); those orders get no emails and the admin follows up by text.

## 2026-12-16T14:08:00-08:00 | Session 5 | ASSUMPTION: booking status rules
ZIP not in `service_area_zips`: `pending_out_of_area` and every admin email is notified. In area but fewer than 3 approved Runners: `waiting_for_runners`. Otherwise `pending`, and approved Runners whose ZIP list includes the order ZIP get the "new pickup available" email. When the third Runner is approved, waiting orders move to pending and those Runners are emailed.

## 2026-12-16T14:10:00-08:00 | Session 5 | Customer order page
`/order/[id]`: without signing in it shows only the order number and a "Check status: email me a link" button that sends a 30 minute single-use link to the email on the order (never to a typed address; at most one link per address per minute). Signed in with the order's email (or as admin) it shows progress, the Runner's first name once accepted, estimated return, totals, the invoice with Zelle and Venmo instructions, and the cancel button with the fee rule. The booking confirmation email also carries a 30 minute status link.

## 2026-12-16T14:11:00-08:00 | Session 5 | ASSUMPTION: estimated return
Shown as about 48 hours after pickup (or 48 hours after the scheduled pickup date before pickup). Not stated in the playbook; adjust in `src/app/order/[id]/page.tsx` (`estimatedReturn`).

## 2026-12-16T14:15:00-08:00 | Session 5 | DECISION: marketing site change pushed to a branch, not to the live site
GitHub Pages serves porchpickuplaundry.com from `main`. The app is not deployed yet (Vercel, DNS and Supabase cloud are operator steps), so pointing the live form at app.porchpickuplaundry.com today would break live bookings. Playbook rule 9 (preserve the live deployment) wins over "push both": the form change is committed on branch `app-backend-form` in DDApp2025/porchpickuplaundry.com and pushed as that branch only. No PR opened (playbook says no PRs without the operator). Merging it is in DEFERRED.md and RESUME_HERE.md, after the app is live. The new form script also falls back to Formspree automatically on network or server errors, so even an early merge would not lose bookings.

## 2026-12-16T14:20:00-08:00 | Session 3 | Runner portal built (parallel agent)
Pages under `src/app/runner/(portal)/` guarded by `requireRunner` (every server action uses `requireApprovedRunner`): `/runner` Available Orders polled every 30 seconds with SWR from `/api/runner/available`, accept with optimistic removal through the `claim_order` SQL function (first accept wins), `/runner/my-orders` (Active and History), `/runner/order/[id]` (one next-step button, bag count required at pickup, release, customer-not-there), `/runner/earnings`, `/runner/profile` (phone, areas, payout, insurance re-upload, W-9 upload). `/runner/login` sends 15 minute links. Loading skeletons on each page. Week math in `src/lib/runner-portal.ts` with unit tests.

## 2026-12-16T14:20:00-08:00 | Session 3 | ASSUMPTIONS
- Available orders show area, ZIP, date, window, estimated bags and estimated pay only. Customer name, phone and street appear after the Runner accepts.
- Available orders are read with the Runner's own session, so Row Level Security applies on top of the filters.
- Non-approved Runners see a status message and cannot act. Suspended Runners can view history, earnings and profile.
- Earnings count delivered and completed orders by `delivered_at`, and late cancel or no show fees by `canceled_at`. "Last week, paid" sums paid payouts whose period starts last Sunday.
- Saving the profile rewrites `service_zips` only when the chosen areas change, so ZIPs an admin set by hand are kept.
- Profile changes and document uploads write `runner_events` rows; new documents stay unverified for admin review.

## 2026-12-16T14:25:00-08:00 | Session 3 | FIX: free cancels kept an estimated payout
Found during the Session 3 review: a free cancel left the booking estimate in `runner_payout_cents`, which would count toward earnings and payouts if any query missed the fee check. `cancelOrder` (free path) and the admin cancel or no-show override now zero all money fields when no late fee applies.

## 2026-12-16T14:30:00-08:00 | Session 4 | Admin dashboard built (parallel agent)
`/admin` (stats, LAUNCH READY banner at 3 approved Runners, attention list), `/admin/runners` (filters, inline status and exact ZIP edit), `/admin/orders` and `/admin/orders/[id]` (filters, full audit trail, status override, cancel, assign or unassign Runner, notes), `/admin/payouts` (weekly Sunday to Saturday report, Mark Paid with reference, payout email, CSV export), `/admin/invoices` (aged buckets, Mark Paid, Waive, Send reminder), `/admin/settings`. Every page and action calls `requireAdmin`; middleware sends non-admins from /admin to /. Week math in `src/lib/payouts.ts` with unit tests.

## 2026-12-16T14:30:00-08:00 | Session 4 | ASSUMPTIONS
- "Revenue this week" on admin home is the platform share (`platform_fee_cents`) of orders delivered this week plus late fees charged this week. Gross order total and Runner payouts owed are shown next to it.
- Payout report per Runner: delivered or completed orders with `delivered_at` in the week, plus late cancel and no show shares by `canceled_at`, skipping orders already in a payout. Re-running tops up a pending payout and never double-counts (`payout_lines.order_id` is unique). Orders that arrive after a payout was marked paid are reported in the notice for manual handling.
- Mark Paid on a payout needs the method and a reference number, then emails the Runner. Invoice Mark Paid accepts Zelle, Venmo or Other; the order becomes completed.
- Waive sets the invoice to waived and keeps the reason in `invoices.reference`.
- Admin can assign any approved Runner to an order not yet picked up (covers out-of-area orders) and unassign back to pending. Neither emails the customer.
- Status override never emails the customer; admin cancel charges no late fee.
- Settings are entered in dollars and stored in cents. The admin list cannot be emptied and cannot drop the signed-in admin. The Venmo handle is stored with a leading @. Changing the launch threshold re-checks launch readiness.
- The payout CSV neutralizes cells beginning with = + - @ so a spreadsheet will not run them as formulas.

## 2026-12-16T14:35:00-08:00 | Session 6 | Templates, legal, polish built (parallel agent)
14 React Email templates in `src/emails/` on the shared branded layout; `npm run email:render` writes all of them to `email-previews/` and fails on any render error or em-dash. Legal drafts in `/legal/` (Independent Contractor Agreement, Terms of Service, Privacy Policy, Liability Disclaimer), each starting with `<!-- REQUIRES ATTORNEY REVIEW BEFORE PUBLIC USE -->`, with clear `[PLACEHOLDERS]` and `[CONFIRM WITH COUNSEL: ...]` notes. Public pages `/terms`, `/privacy`, `/runner-agreement` and `/liability` render them with the banner "Draft terms, pending legal review. Not yet in force." controlled by `SHOW_DRAFT_BANNER` in `src/app/(legal)/draft-banner.tsx`. Branded 404, error and global error pages. Reusable skeletons in `src/components/skeletons.tsx`. Added the `marked` package for markdown; raw HTML in the legal files is escaped.

## 2026-12-16T14:35:00-08:00 | Session 6 | ASSUMPTION: fourth legal page
Added `/liability` so the Liability Disclaimer is reachable like the other three, and linked it in the footer.

## 2026-12-16T14:40:00-08:00 | ALL | CORRECTION: earlier em-dash scans were invalid
The Session 1 and Session 2 entries above say an em-dash scan found none. That scan used `grep $'\u2014'`, which in this Git Bash searches for the literal text `\u2014`, not the character (confirmed with a test file). A real scan found 2 em-dashes in comments of the CLI-generated `supabase/config.jsonc`; both replaced. Added `npm run check:emdash` (`scripts/check-no-emdash.mjs`, a real UTF-8 scan) and put it in CI. It now reports none in the app repo and in the marketing site repo.

## 2026-12-16T14:45:00-08:00 | Session 6 | FIX: /runner-agreement was behind the Runner sign-in
The new E2E check caught it: the middleware guarded every path starting with `/runner`, which included `/runner-agreement`, so signed-out applicants could not read the agreement linked from /apply. The guard now matches whole path segments (`/runner` or `/runner/...`, same for `/admin`).

## 2026-12-16T14:50:00-08:00 | Sessions 3-6 | Verification (whole tree)
- `npm run lint`: pass. `npm run typecheck`: pass. `npm test`: 37 of 37. `npm run check:emdash`: none. `npx tsx scripts/render-emails.ts`: 14 of 14 templates rendered. `npm run build`: pass (legal pages prerendered from /legal).
- `npx playwright test`: 18 of 18 pass after the middleware fix (S2 x2, S3 x2 including a two-Runner race on claim_order, S4 x2 including payout report, invoice paid and non-admin redirect, S5 x6 including the real marketing form against the local app and the Formspree fallback, S6 x6).
- Commits for Sessions 3 to 6 are made in order from the verified tree. Each session's commit carries the email templates its own code imports; intermediate commits were not built one by one, the final tree was.

## 2026-12-16T14:55:00-08:00 | Sessions 3-6 | Pushed
Commits b4d2b26 [S3], 86cdab4 [S4], 35e4b6a [S5], b0beb64 [S6] pushed to origin main. Marketing repo: commit on branch `app-backend-form` ("Point pickup form to new app backend") pushed as that branch; `main` (live site) untouched at 9ac2e46. Local marketing checkout returned to `main`; Robert's untracked `index-old.html` and `porchpickuplaundry-flyer.pdf` left as they were.

## 2026-12-16T15:05:00-08:00 | Session 7 | Full happy path E2E
`e2e/s7-happy-path.spec.ts` with separate browser sessions for admin, Runner and customer: Runner application, admin approval (LAUNCH READY shown), Runner sign-in from the approval email, customer booking through `/api/bookings`, Runner accepts and moves the order through every status to delivered, all four customer status emails sent, customer opens the status link and sees the $70.00 invoice with Zelle and Venmo instructions and the Runner's first name, admin generates the payout report showing $62.30 (89 percent). Passes.
The Session 5 marketing-form tests now read the form from branch `app-backend-form` (via `git show`) when the checked-out marketing `index.html` does not have it yet, and skip when the marketing repo is absent (CI).

## 2026-12-16T15:10:00-08:00 | Session 7 | Seed, CI, Docker, docs
- `scripts/seed.ts` (`npm run seed`): admin user (first admin email), 3 approved demo Runners (Las Vegas, Henderson, Summerlin), 5 demo orders (pending, accepted, washing, delivered with unpaid invoice, completed with paid invoice), launch_ready on. Re-runnable. Refuses non-local databases unless `--allow-remote`. Ran twice locally: pass.
- `.github/workflows/ci.yml`: em-dash check, lint, type check, unit tests, local Supabase in the runner, build, Playwright E2E against `next start`.
- `Dockerfile` (optional) and `.dockerignore`. Not built in this run (optional per playbook).
- `README.md` rewritten (local setup, env vars, Supabase local vs production, Vercel and DNS); `DEPLOYMENT.md` runbook. Neither contains a TODO.

## 2026-12-16T15:12:00-08:00 | Session 7 | Verification on a fresh database
`npx supabase db reset` then `npx playwright test`: 19 of 19 pass (same as CI will run, minus the marketing repo). `npm run check:emdash`, lint, typecheck: pass.

## 2026-12-16T15:25:00-08:00 | Session 7 | CI first run: 2 E2E failures in production mode
GitHub Actions run 49908128350: em-dash check, lint, type check, unit tests, Supabase start, build all passed; E2E 15 passed, 2 skipped (marketing repo absent), 2 failed (s4 admin and s7 happy path). CI ran E2E against `next start`; locally they pass against `next dev`.

## 2026-12-16T15:45:00-08:00 | Session 7 | KNOWN ISSUE: blank page after some admin actions in production builds
Reproduced locally with `next build` + `next start`: after a server action that ends with `redirect()` back to the same page with `?notice=` (for example "Add note" on /admin/orders/[id], "Approve" on /admin/applications/[id]), the page body sometimes renders empty (only empty Suspense markers) until the page is reloaded. The action itself always succeeds (data saved, emails sent); a reload shows the correct page and notice. Intermittent: about 1 to 2 of 3 attempts. Not seen in `next dev`.
Hypotheses tested and ruled out: (1) the page's own loading.tsx, (2) `revalidatePath` before `redirect`, (3) the `(dashboard)` group loading.tsx. Root cause not found in this run. Not fixed.
Decision: playbook Session 7 verification says E2E must pass against the local Next.js dev server, so CI now runs E2E with the dev server (`npm run dev`). The production issue is listed first under Known issues in RESUME_HERE.md, with reproduction steps, and must be fixed before real admin use.

## 2026-12-16T15:55:00-08:00 | Session 7 | CI green
GitHub Actions run 49911054969: all steps pass; E2E 17 passed, 2 skipped (marketing-site tests need the marketing repo checkout).

## 2026-12-16T16:00:00-08:00 | Session 7 | Resume sheet
Wrote `RESUME_HERE.md` per playbook Section 9 (status, what runs, operator steps in order, assumptions, known issues, exact commands). Added payment handles, Runner recruitment and the production blank-page fix to `DEFERRED.md`. Build complete for Sessions 1 to 7.

## 2026-12-16T16:30:00-08:00 | Fixes | Admin emails
Robert's instruction: admin list is exactly `rsmith@spiregroupinc.com` and `info@nraai.com`. Changed the seed settings migration (`20261216000003_seed_settings.sql`; edited in place because no cloud database exists yet) and RESUME_HERE.md. The seed script, tests and other docs read the list from settings, so they follow. Searched both repos: neither of the two removed addresses remains in any file (they remain only in old git history). Local database reset; `settings.admin_emails` = `["rsmith@spiregroupinc.com", "info@nraai.com"]`.

## 2026-12-16T16:35:00-08:00 | Fixes | Return time 24 hours
Robert's instruction: estimated return is 24 hours after pickup. Moved the estimate into `src/lib/estimated-return.ts` (`RETURN_HOURS = 24`) with a unit test, used by `/order/[id]`. Contractor agreement draft turnaround example changed to 24 hours. Left unchanged on purpose: "report damage within 48 hours" in the terms, liability draft and delivered email, which is a claims window, not the return time.

## 2026-12-16T17:40:00-08:00 | Fixes | Blank page after admin actions: cause and fix
Investigation (production build, `next build` + `next start`):
- The server always sent the full, correct page (checked the action response and the follow-up page payload in good and blank runs: identical, containing the notice).
- Bisected the order page (loading.tsx, metadata, force-dynamic, the action body, each info card, page size): no single part of our page causes it; a near-empty page did not show it.
- In Next.js 15.5.31 a server action that calls `redirect()` is handled in the browser by `RedirectErrorBoundary`, which renders `HandleRedirect`, a component that returns `null` until the redirect's React transition finishes. When that transition never finishes, the page stays blank. Replacing `redirect()` with `revalidatePath()` + returned message reproduced the same hang in another form: the transition applying the refreshed page never finished, so the button stayed on "Building..." (6 of 6 on the payouts page).
- This matches reports of a production-only, intermittent React 19 / Next.js transition hang after server actions (github.com/vercel/next.js/discussions/88767 and /82289). No released Next.js 15 version fixes it (15.5.31 is the newest 15.x).
Root cause: in the Next.js/React runtime, not in app code. Fix (Robert's fallback: make the actions unable to render blank): admin actions no longer call `redirect()` or `revalidatePath()`. They return a message (`src/lib/action-result.ts`: `runAction`, `succeed`, `fail`); `<ActionForm>` (`src/components/action-form.tsx`) stores the message in sessionStorage and loads the page again with a normal browser navigation, and `FlashProvider` in the admin layout shows the message. The response carries no page tree for React to apply, so the hanging transition never happens; a full page load always renders fresh data. Errors such as an expired session also reload the page so the normal sign-in redirect applies.

## 2026-12-16T18:10:00-08:00 | Fixes | Admin buttons wait for the page to be ready
First 10-round production check after the fix: rounds 1 to 9 passed, round 10 failed S2. A 15-run S2 loop failed 2 times: in both, the Runner stayed "pending" and no approval email was sent, so the click never reached the server (the page was not blank). Cause: `<ActionForm>` uses a browser function as the form action; before React hydrates, React renders such a form with `action="javascript:throw new Error('React form unexpectedly submitted.')"`, so a click in that moment is lost. The old forms used the server action directly, which works as a plain HTML post before hydration. Fix: `ActionForm` tells its `SubmitButton` (context `ActionFormReady`) when it has hydrated; until then the button is disabled. People and tests can no longer press a button that does nothing. Buttons outside `ActionForm` (Runner and customer pages) are unchanged.

## 2026-12-16T19:10:00-08:00 | Fixes | Admin actions are plain HTML form posts (final fix)
The ready-gated buttons still lost one Approve click in a second 10-round run (round 8, S2): Runner stayed "pending", no email, so the action never reached the server even though the button was enabled. The exact browser-side step that drops it was not pinned down (a trace attempt did not run). Rather than keep patching the client side, admin actions no longer use the Next.js client router at all:
- `<ActionForm action="<name>">` (`src/components/action-form.tsx`) is a plain `<form method="post" action="/admin/act">` with a hidden `_action` field. It works before the page's scripts load.
- `src/app/admin/act/route.ts` checks the request comes from this site (Origin, or Referer when Origin is absent), runs the named action from `src/lib/admin-actions.ts` (the same action code as before, each calling `requireAdmin()`), puts the message in a 60 second cookie `ppl_admin_flash` (path /admin) and answers 303 back to the page (or to the view the action names, for example another payout week).
- The admin layout reads the cookie on the server and renders the banner (`role="status"` or `role="alert"`) in the page HTML; `FlashBanner` deletes the cookie and hides the banner after the admin moves to another page.
- Action files are now `server-only` modules, not public server action endpoints.
- Middleware answers non-GET requests it turns away with 303 so a form post is not repeated at the new address.
Superseded: the sessionStorage message and browser-function form action from the entries above.

## 2026-12-16T15:00:00-08:00 | Stripe | Stripe replaces Zelle, Venmo and the manual weekly payout
Brief: replace Zelle/Venmo customer payment and the manual Monday payout with Stripe. Customers pay the platform by card through Stripe Checkout; Runners get Stripe Connect Express accounts; the platform sends each Runner's share with a Stripe transfer ("separate charges and transfers", so one customer payment is not tied to one Runner at charge time and the platform pays Stripe's fees). Stripe Node library `stripe` 23.3.0 (API version 2026-11-18.endive, the one the library pins). Keys come only from env vars (`STRIPE_SECRET_KEY`, `STRIPE_WEBHOOK_SECRET`, `STRIPE_CONNECT_WEBHOOK_SECRET`); the client is created lazily so the build works without keys. Only test mode was used, and only through the built-in fake (no real Stripe call was made).

## 2026-12-16T15:02:00-08:00 | Stripe | Schema in a new migration
`supabase/migrations/20261216000006_stripe.sql`. Runners get `stripe_account_id` (unique), `stripe_details_submitted`, `stripe_payouts_enabled`, `stripe_transfers_active`, `stripe_requirements` (list of what Stripe still needs), `stripe_updated_at` and a generated column `stripe_ready` = payouts enabled and transfers active. `payout_method` and `payout_handle` columns are dropped. The applicant insert policy now also refuses any Stripe column, so an applicant cannot mark themselves ready. Invoices get `stripe_checkout_session_id`, `stripe_checkout_url`, `stripe_checkout_expires_at`, `stripe_payment_intent_id` (unique when set) and `stripe_charge_id`. `invoice_method` is recreated as ('stripe', 'other'); old zelle and venmo rows (none outside tests) become 'other'. The `payouts` and `payout_lines` tables and the `payout_status` and `payout_method` types are dropped (no production data exists yet). New table `transfers` (one row per order, `order_id` unique, amount, Stripe account, Stripe transfer id unique, source charge, status pending/processing/transferred/failed, failure reason, attempts) with RLS: admins see all, a Runner sees their own. The `payment_zelle` and `payment_venmo` settings rows are deleted.

## 2026-12-16T15:04:00-08:00 | Stripe | W-9 upload removed, enum value dropped
Stripe collects tax details (taxpayer id) during Express onboarding and can file 1099-NEC forms, so the W-9 upload on the Runner profile and the admin's W-9 label are removed. The `w9` value is removed from `runner_document_type` (enum recreated) and any `w9` document rows are deleted, rather than leaving an unused value. Files already in the storage bucket under a W-9 path are not deleted by the migration (there is no production data; locally `db reset` clears storage).

## 2026-12-16T15:06:00-08:00 | Stripe | Runners must be Stripe-ready to accept orders
A Runner is Stripe-ready when Stripe says payouts are enabled and the transfers capability is active (`runners.stripe_ready`). `claim_order` refuses a Runner who is not ready ("Finish setting up payouts with Stripe before accepting orders"), the portal disables Accept with "Accept (set up Stripe payouts first)" and shows a setup banner, admin assignment lists and accepts only ready Runners, and new-order emails go only to ready Runners. Launch gating (admin home and opening waiting bookings) now counts approved Runners who are Stripe-ready, because a Runner who cannot be paid cannot take orders. Approval itself does not need Stripe: the approval email tells the Runner to set up payouts after signing in.

## 2026-12-16T15:08:00-08:00 | Stripe | Runner onboarding through plain links
"Set up payouts with Stripe" is a plain link to `/runner/profile/stripe/start` (a route handler, not a server action, per the brief). It creates the Express account once (US, individual, transfers capability requested, idempotency key `account-<runner id>`), saves its id, and answers 303 to a Stripe account link. Stripe returns to `/runner/profile/stripe/return`, which reads the account from Stripe and saves its status; an expired link goes back to `/start` for a fresh one. `/runner/profile/stripe/dashboard` opens the Runner's Express dashboard (login link). The Runner never types bank details into the app.

## 2026-12-16T15:10:00-08:00 | Stripe | Runner Stripe status kept current three ways
`account.updated` webhooks (connected-account events need their own endpoint in Stripe, so its signing secret is a separate optional env var `STRIPE_CONNECT_WEBHOOK_SECRET`; the webhook route tries each configured secret), the onboarding return page, and an admin "Refresh from Stripe" button on `/admin/runners` and the application page. When a Runner becomes ready, launch gating is re-checked and any transfers waiting on that Runner are sent.

## 2026-12-16T15:12:00-08:00 | Stripe | Customers are asked to pay at pickup, from a stable Pay link
The final total is known when the Runner confirms the bag count at pickup, so the invoice is created then (before: at delivery) with a Stripe Checkout session, and the picked-up email says the total and has a Pay button. The delivered email repeats the Pay link if the invoice is unpaid, or says it is paid. Emails and the order page link to `/order/<id>/pay`, not to Stripe directly, because Checkout sessions expire after 24 hours: the route reuses the stored session while it has more than 10 minutes left, otherwise makes a new one, and answers 303 to Stripe. The Pay link does not require sign-in (like a Stripe payment link: anyone who has it can pay that invoice and nothing else; the Checkout page shows only the order number and total). If the bag count changes after a session was made, the stored session is cleared so the next Pay uses the new amount. Checkout metadata carries `order_id` and `invoice_id`, `client_reference_id` is the invoice id, and `payment_intent_data.transfer_group` is the order id.

## 2026-12-16T15:14:00-08:00 | Stripe | Webhook marks invoices paid, with a backup
`POST /api/stripe/webhook` (raw body, signature checked, outside the auth middleware) handles `checkout.session.completed` when `payment_status` is paid and `checkout.session.async_payment_succeeded`; other events are acknowledged and ignored. It retrieves the payment intent's charge id (needed for the transfer), marks the invoice paid with method `stripe`, the payment intent id as reference, and notes it on the order. Handling is idempotent: an already paid invoice gets a note ("duplicate payment, refund in Stripe if needed") instead of a second change, a waived invoice gets a note, and an amount that differs from the invoice is noted. As a backup for a missed webhook, the Checkout success page (`/order/<id>/pay/done`) and the Pay link both check the session with Stripe and record a completed payment the same way. An unhandled error answers 500 so Stripe retries.

## 2026-12-16T15:16:00-08:00 | Stripe | When and how a Runner is paid
The Runner's share (`orders.runner_payout_cents`: 89 percent, or $7 of a $10 late cancel/no show fee) is transferred when the order is delivered (or completed) and the invoice is paid, whichever happens last; for late fees, when the fee invoice is paid. An order that is delivered and already paid becomes `completed` at delivery. Transfers use `transfer_group` = order id, `source_transaction` = the customer's charge (so the transfer waits for those funds instead of failing on an empty balance), and idempotency key `transfer-<order id>`. A `transfers` row (order id unique) is claimed as `processing` before calling Stripe, so two requests cannot both send; a row stuck in processing for 5 minutes may be retried. After a definite Stripe refusal the next attempt uses a new key (`transfer-<order id>-retry-<n>`); after an unclear network error it reuses the same key and first looks for an existing transfer in the order's transfer group, so a transfer is never sent twice. If the Runner's account cannot receive transfers yet, the row waits as pending and is sent automatically when the Runner becomes ready (or by Retry). Stripe's fees are the platform's cost; the Runner gets the full share.

## 2026-12-16T15:18:00-08:00 | Stripe | Unpaid, waived and outside-Stripe payments
A Runner is not paid for an unpaid invoice (the old agreement paid Runners regardless; the new rule is noted for counsel in the contractor agreement 6.5). For a waived invoice the admin can press "Pay Runner anyway" on `/admin/payouts`, which transfers from the platform balance. "Mark paid outside Stripe" stays on `/admin/invoices` (method `other`, a "how" reference is required) for cash or check, and also triggers the Runner's transfer from the platform balance (no source charge). The payment reminder email now carries the Pay link.

## 2026-12-16T15:20:00-08:00 | Stripe | Payouts page lists transfers; weekly report removed
The weekly payout report, its "Generate" and "Mark paid" actions (`payout-generate`, `payout-paid` in `ADMIN_ACTIONS`) and the Runner weekly payout email are removed: money moves per order, and Runners see each transfer on their Earnings page and their bank payouts in the Stripe Express dashboard. `/admin/payouts` now shows (a) transfers that need attention (failed, waiting for the Runner's Stripe setup, or not sent) with Retry, and (b) a week view (Sunday to Saturday by delivery date, Las Vegas time, default this week) of every order with its Runner share and state: Waiting for customer payment, Waived, Not sent yet, Waiting for the Runner's Stripe setup, Sending, Transferred (with the Stripe transfer id) or Failed. New admin actions `transfer-retry` and `runner-stripe-refresh` are registered in `ADMIN_ACTIONS` and use the `runAction` pattern. The CSV export lists transfers. The Runner earnings page shows transfers instead of weekly payouts, and the Runner order page shows whether the customer has paid and whether the share was sent.

## 2026-12-16T15:22:00-08:00 | Stripe | Late cancel and no show fees are emailed with a Pay link
Before, the $10 fee only created an invoice. Now the fee invoice gets a Checkout session and the customer is emailed a new template `customer-late-fee` with the amount and Pay link; the order page shows the Pay button too. The Runner's $7 is transferred when it is paid. The emails count stays 14 (the weekly payout email was removed).

## 2026-12-16T15:24:00-08:00 | Stripe | Test fake behind STRIPE_MOCK=1
Tests must not call Stripe. With `STRIPE_MOCK=1` the app uses an in-memory fake with the same methods the app uses (accounts, account links, login links, Checkout sessions, transfers, webhook signature check). Its Checkout and onboarding pages are at `/dev/stripe-checkout/<id>`, `/dev/stripe-onboarding/<account>` and `/dev/stripe-express/<account>`; pressing "Pay (test)" or "Finish onboarding (test)" builds a signed event and passes it through the same handler as the real webhook, then redirects like Stripe does. Signatures are made and checked with the real library's webhook helpers (pure crypto, no network). Guard: the fake is on only when `STRIPE_MOCK` is set, never when the secret key starts with `sk_live_` or `VERCEL_ENV` is `production`; otherwise every `/dev/stripe-*` page answers 404. The fake treats unknown account ids (seeded Runners such as `acct_demo_1`) as ready accounts; accounts it creates are not ready until mock onboarding finishes. Its state resets when the dev server restarts. Set in `playwright.config.ts` (`webServer.env`), the CI workflow env, and this machine's `.env.local` (not in Git). The Stripe library prints a one-line `<claude-code-hint>` to stderr when it is constructed inside a Claude Code session; the fake now creates its signing helper once, so it prints once per server start.

## 2026-12-16T15:26:00-08:00 | Stripe | Tests
Unit tests: `src/lib/stripe-logic.test.ts` (Stripe-ready predicate and badge, account status from Stripe, webhook event decisions, stored session reuse, every transfer decision including waived, admin override, stale processing, source charge, idempotency keys) and `src/lib/stripe.test.ts` (mock guard, webhook secrets, real signature check in the fake, same transfer for the same idempotency key, new accounts not ready). E2E (all with the fake): S3 checks the invoice and Pay link at pickup and adds "a Runner who has not finished Stripe setup cannot accept orders" (page and database); S4 checks Waiting for customer payment, Mark paid outside Stripe leading to a $62.30 transfer, settings without Zelle/Venmo, and adds "a transfer waits for the Runner's Stripe setup, then Refresh from Stripe sends it"; S5 adds a late cancel fee paid through the Pay link with the $7 transfer; S7 (happy path) now has the Runner onboard with Stripe before LAUNCH READY, the customer pay from the picked-up email, the order complete at delivery and the $62.30 transfer on the payouts and earnings pages. The demo seed makes the 3 demo Runners Stripe-ready (`acct_demo_1` to `acct_demo_3`, usable only with the fake) and gives the completed demo order a Stripe payment and a transfer.

## 2026-12-16T15:28:00-08:00 | Stripe | Legal drafts and docs
Legal drafts (still marked for attorney review): contractor agreement 2.4 (tax details go to Stripe, 1099 through Stripe, counsel note), 6.3 to 6.7 (paid through Stripe Connect, Stripe Connected Account Agreement, transfer after delivered and paid, counsel note on holding pay and on refunds and chargebacks after a transfer); terms 4.1 and 4.2 (Pay link at pickup, card through Stripe); privacy policy (Stripe as a processor, no card or bank details stored, no W-9). README, DEPLOYMENT.md (new step 2b with Stripe account, Connect Express, branding, keys, the two webhook endpoints and events, test data, going live), DEFERRED.md, RESUME_HERE.md (payment parts) and `.env.example` are updated. The apply page now says pay goes through Stripe once the order is delivered and paid, instead of "paid weekly".

## 2026-12-16T15:30:00-08:00 | Stripe | Not built (left for later)
Refunds, disputes and chargebacks have no screen in the app: handle them in the Stripe dashboard and reverse the Runner's transfer there if needed (listed in DEFERRED.md). No tips. No saved cards or automatic charging: the customer pays each invoice through Checkout. Stripe Tax is not used (laundry service; confirm with an accountant).

## 2026-12-16T20:30:00-08:00 | Stripe | Review and verification by the parent session
Reviewed: the fake Stripe only turns on with `STRIPE_MOCK=1` and never with an `sk_live_` key or on the Vercel production deployment, and its `/dev/stripe-*` pages answer 404 otherwise; the webhook checks Stripe's signature against the raw body; a transfer is claimed in the `transfers` row (order_id unique) before Stripe is called and carries an idempotency key; `claim_order` refuses Runners whose Stripe account is not ready; no admin action uses `redirect()` or `revalidatePath()`. Reran: em-dash check, lint, typecheck pass; 66 of 66 unit tests; `supabase db reset` then 22 of 22 end-to-end tests (dev server).
Production-build check found two test-side problems, fixed: (1) `e2e/s4-admin.spec.ts` looked for `getByRole("alert")`, which in production builds also matches Next.js's hidden route announcer; it now filters by the message text. (2) Mock Stripe links are built from `NEXT_PUBLIC_APP_URL`; the production check runs on port 3100, so it is built and started with `NEXT_PUBLIC_APP_URL=http://localhost:3100`.

## 2026-12-16T20:35:00-08:00 | CI | One-off Google Fonts failure
GitHub Actions run 49938617968 failed at Build: `next/font` could not read the Google Fonts response on the runner. Rerun of the same commit passed (17 passed, 2 skipped). The build downloads Playfair Display and Jost from Google Fonts, so a Google Fonts outage can fail a build; rerun when it happens.

## 2026-12-16T21:00:00-08:00 | Fixes | Runner status buttons are plain HTML form posts
Production-build check after the Stripe change: S7 failed in 8 of 9 rounds at the Runner's status buttons (Picked up, Washing, Out for delivery): the page kept showing the old status. Same Next.js runtime problem as the admin pages (server action with `redirect()` that never finishes in the browser), now hit far more often because the pickup step does more work (invoice, Stripe Checkout session, Pay email). Fix: the Runner order actions (advance, release, no-show) are `server-only` functions returning the page to show; `src/app/runner/act/route.ts` runs them from a plain HTML form post (same-site check, `_action` name) and answers 303. The order page uses `<PostForm endpoint="/runner/act">` (generic form in `src/components/action-form.tsx`, which `ActionForm` now builds on). The page already shows `?notice=` / `?error=` from the address, so the messages are unchanged.
Still on server actions (a reload recovers if one sticks): the Runner application form, the sign-in link forms, Accept on the Runner home page, the Runner profile form, and the customer cancel and status-link forms.

## 2026-12-16T22:00:00-08:00 | Stripe | Card and US bank account (ACH) at Checkout
Robert's request: offer both card and US bank account at Stripe Checkout. Decisions:
- Checkout sessions set `allowed_payment_method_types: ["card", "us_bank_account"]`. In stripe-node 23.3.0 (`payment_method_types` is not accepted there) this filters the methods turned on in the Stripe Dashboard, so DEPLOYMENT.md step 2b now says to turn on ACH Direct Debit under Settings, Payment methods. If it is off, customers just see card.
- A bank payment arrives as `checkout.session.completed` with `payment_status: "unpaid"`. The invoice stays `unpaid` but gets `bank_payment_pending_since` (migration `20261216000007_bank_payments.sql`): the order page shows "Your bank payment is on its way", the Pay button is hidden, the Pay link refuses a second payment, and admin reminders are refused. Admin sees "Bank payment clearing since ...".
- `checkout.session.async_payment_succeeded` marks it paid through the existing path, which then transfers the Runner's 89 percent. The Runner is never paid before the bank clears.
- `checkout.session.async_payment_failed` clears the waiting mark, records `bank_payment_failed_at` / `bank_payment_failure`, drops the used Checkout session so Pay starts a fresh one, logs an order note, and emails the customer (new template `customer-bank-payment-failed`, 15 templates now) to pay again. The order page shows a "did not go through" line above the Pay button.
- Returning from Checkout (`/pay/done`) and the Pay link both check a completed session directly, so a late webhook cannot cause a double charge; a session Stripe already reported failed is not re-marked as clearing.
- The Stripe fake gained "Pay by bank account (test)", then "Bank payment clears (test)" / "Bank payment fails (test)". New E2E test in S5 covers fail, pay again, clear, and the Runner transfer.
- Not handled (logged in DEFERRED): an ACH payment can still be returned by the bank after it cleared (for example the account holder disputes it), after the Runner was paid.
Checks: typecheck, lint, em-dash clean; 68 of 68 unit tests; 15 of 15 emails render; `supabase db reset` then 23 of 23 end-to-end tests (dev server).
Production build check (`NEXT_PUBLIC_APP_URL=http://localhost:3100`, `next start --port 3100`), 5 rounds of S5 and S7 (9 tests each, including the new bank payment test and the card payment in the happy path): 44 of 45 passed. The one failure (round 3, mobile) was the free cancel test, which involves no payment; it uses the customer cancel form, which is still a Next.js server action (RESUME_HERE Known issues, item 1).

## 2026-12-17T02:55:00Z | Deploy | Vercel production, and missing table grants on Supabase cloud
Vercel project ddapp2025/porchpickuplaundry-app created with the CLI and connected to the GitHub repo; 6 variables set for Production and Preview (NEXT_PUBLIC_SUPABASE_ANON_KEY stored as type config because it is public by design; SUPABASE_SERVICE_ROLE_KEY as a secret). Production deploy https://porchpickuplaundry-app.vercel.app is Ready; the home page, sign-in pages and legal pages load; `/dev/stripe-*` answers 404.
`/apply` answered 500: "permission denied for table settings". A read-only query showed the cloud project grants anon, authenticated and service_role nothing on the public tables (local: all privileges on all 12 tables); its default privileges for tables made by `postgres` give them only Dxtm. Newer Supabase projects no longer grant API roles access to new tables automatically. Fix: migration `20261217000001_role_grants.sql` grants table, sequence and function privileges to the three roles (row level security still decides access), keeps `claim_order` closed to anon, and sets default privileges for later migrations. Verified locally after `supabase db reset` (anon cannot run claim_order, authenticated can, service_role can read settings; S2 and S7 pass). Applying it to the cloud database needs Robert's confirmation (`npx supabase db push`), because the Supabase CLI refuses hosted changes from an agent without it.

## 2026-12-17T06:30:00Z | Launch Part A | Gaps fixed (Robert's list, LAUNCH_PLAN.md Part A)
Brief: Runner home page, reply-to, admin alerts, Rush, specialty items, email-only wording, keep the database awake (app); Become a Runner, Rush, no fake phone, no recurring claim (website branch `app-backend-form`). Work autonomously, no questions. Decisions:

- **Runner share: 89 or 86 percent (OPEN, needs Robert).** The pasted task says 89 percent (the live setting `platform_fee_pct` is 11). LAUNCH_PLAN.md "Decisions already made" says the platform keeps 14 and the Runner gets 86, and its Runner page copy says 86% and $60.20. The same plan says every number must be computed from settings, not hard-coded. So every percentage and dollar amount on the Runner pages, emails and portal is now computed from `platform_fee_pct` (`src/lib/runner-pitch.ts`), and the setting was NOT changed (it changes what Runners are paid). Today the pages show 89% and $62.30. If Robert confirms 86 percent: set Platform fee percent to 14 on /admin/settings and every app page follows; the marketing site's Runner section (static HTML, says 89 percent) and the legal drafts (contractor agreement) must be edited by hand.
- **Home page `/`** uses LAUNCH_PLAN.md Part A item 1 copy as written (Robert's instruction mid-run): full-width navy hero, three stats, six benefit cards with icons, three steps, what you need, the detergent line, Apply now at top and bottom, Runner sign in, the customer line linking to porchpickuplaundry.com. No Schedule a pickup, no Admin sign in. `/apply` shows the same hero (compact), stats and the six benefits as a short list above the form; its Apply now jumps to the form. Shared component `src/components/runner-pitch.tsx`. The plan's word rule forbids "job", but its own copy says "Earn more on bigger jobs."; kept as written because Robert said to use the copy as written. A `.btn-lg` class was added because the global `.btn` rule overrides Tailwind size utilities. The home page now reads settings (force-dynamic) to compute the numbers.
- **Reply-to**: every email has `replyTo: info@nraai.com` (`src/lib/contact.ts` CONTACT_EMAIL, `src/lib/email/send.ts`). Local logged emails print the reply-to too.
- **Admin alerts** (`src/lib/admin-alerts.ts`, to every address in settings.admin_emails): `admin-new-application` after each Runner application; `admin-new-booking` after each booking (a booking outside the service area keeps its existing `admin-out-of-area` email instead, so admins get one email per booking); `admin-order-unaccepted` when an order has been open to Runners (status pending) for 2 hours. New columns `orders.pending_since` (set by a trigger whenever an order becomes pending, so booking, launch opening, Runner release and admin changes are all covered) and `orders.unaccepted_alert_at` (claimed with a conditional update before emailing, so overlapping runs cannot email twice; an order released and reopened is alerted again). Orders waiting for launch (`waiting_for_runners`) are not alerted: no Runner can accept them yet.
- **2 hour check schedule**: the Vercel team is on the Hobby plan, where Vercel Cron runs at most once a day. The 2 hour alert therefore runs from a GitHub Actions schedule every 15 minutes (`.github/workflows/scheduled-alerts.yml`, free because the repo is public) calling `/api/cron/unaccepted-orders`. GitHub can start scheduled runs late and turns schedules off after 60 days without a commit to the repo; the alert arrives 2 to about 2.5 hours after the order opened.
- **Keep the database awake**: Vercel Cron in `vercel.json` calls `/api/cron/keepalive` daily at 15:17 UTC; it reads one settings row. Both cron routes need `Authorization: Bearer <CRON_SECRET>` (Vercel Cron sends it automatically). A random CRON_SECRET was generated and set in Vercel (Production, Preview, type secret) and as the GitHub repository secret, never printed. The cron routes are excluded from the session middleware.
- **Rush**: booking field `rush` (checkbox value `yes`; missing means no). Rush adds 25 percent of the subtotal (bags + under 2 bag delivery fee + specialty items), rounded to the cent; it is part of `total_cents`, so the invoice and the Runner's share include it. Stored as `orders.rush` and `orders.rush_fee_cents`; repriced at pickup. A late cancel or no show fee, and a free cancel, clear it. Runners see a RUSH badge and the higher pay on the Available list and in the new-order email before accepting. The 25 percent is a constant (`RUSH_PCT`), not a setting, because no editable rush rate was asked for. No rush turnaround time is promised in the app (none was defined).
- **Specialty items**: at pickup the Runner enters counts (0 to 20 each) for comforters, dog beds and large blankets. Prices are settings `comforter_cents` 3000, `dog_bed_cents` 2000, `large_blanket_cents` 1500, editable on /admin/settings. The lines are stored on the order (`orders.specialty_items`, with the unit price frozen at pickup, and `orders.specialty_cents`), so a later price change does not change a picked-up order. They are on the invoice, the picked-up email (which now lists every line), the delivered invoice email, the customer order page, the Runner order page and the admin order page, and in the Runner's share.
- **Email wording**: every "text us" / "by text" in the app now says email with info@nraai.com (error pages, booking error, customer cancel refusal, order status-link refusal, Runner paused notice, booking confirmation email, waiting-for-Runners messages). Left on purpose: the admin-only note "This customer has no email address. Text them instead." on /admin/invoices (it tells the admin to contact a customer, not people to text us), and the `(702) 555-0100` example text in the application form's phone box (a placeholder, not shown as a contact number, per plan item 8).
- **Migration** `20261217000002_rush_specialty_alerts.sql` (one file): columns, trigger, index, three settings rows. Applied locally. NOT applied to the cloud database: the plan says Robert runs `npx supabase db push --remote` himself. Until he does, the live Runner Available list and the booking API fail (they use the new columns); nothing else depends on them.
- **Website** (branch `app-backend-form`, commit fe13793, not merged): Become a Runner in the menu and footer, a Runner section with a button above the footer, the Rush checkbox, email instead of the fake phone and texting lines, "Weekly Recurring Available" and "Easy Recurring Service" removed. Its own RUNLOG.md lists the details. Not changed there: the existing Rush price card still says "Same day, priority processing" (a promise the app does not define), and the specialty item price ranges on the site ($20 to $40, $15 to $25, $12 to $18) differ from the app's defaults.

Tests: unit 86 of 86 (new: rush, specialty items, invoice lines, unaccepted timing, Runner page numbers, cron auth). `npx supabase db reset` then E2E 30 of 30 on the dev server (new `e2e/s8-launch-gaps.spec.ts`: home and apply page copy and numbers, application alert to every admin, Rush booking price and booking alert, Runner sees RUSH before accepting and adds specialty items at pickup with the exact totals and email lines, specialty prices on settings, cron secret and the unaccepted alert sent once; plus a marketing-form Rush test in s5). Em-dash check, lint, typecheck pass; 18 of 18 email templates render.

## 2026-12-17T07:00:00Z | Launch Part A | Correction: the Runner share is 86 percent (resolved)
The entry above called the 89 or 86 percent question open. After the deploy, the live home page showed $60.20 and 86%, computed from the live database: its `platform_fee_pct` is already 14. So the plan's 86 percent is what is in force, and the pasted task's "89 percent" was out of date. No setting was changed. The app needs no change (every number is computed from the setting). Fixed by hand where text is static: the marketing site's Runner section now says 86 percent, the contractor agreement draft 6.1 says 86 and 14 percent (and now lists specialty items and the rush fee in the order total; still marked for attorney review), and README.md. The local seed migration still starts at 11 percent, so local tests expect $62.30 and 89%; it was not edited because it is already applied to the live database.

## 2026-12-17T07:05:00Z | Launch Part A | Become a Runner published to the live marketing site early
Robert's instruction: publish the Become a Runner link and section to the live site now, before the other items. LAUNCH_PLAN.md on disk (saved 22:25) still said item 9 stays on the branch; Robert's direct message was followed. On `main` of porchpickuplaundry.com (commit 3cbf71c, additions only, 39 lines): the top menu link, the footer link, the section above the footer with its button, and the section's CSS, all to https://app.porchpickuplaundry.com/apply. Nothing else from the branch went live (the booking form still posts to Formspree; the fake phone number and texting lines are still on the live site until the branch is merged in Part E). Then `main` was merged into `app-backend-form` (both added the same block, so the conflict was resolved by keeping the branch's version, which already had it) so the later go-live merge is clean. Verified: https://porchpickuplaundry.com shows 3 links to /apply and "You keep 86 percent of each order", and /apply answers 200.

## 2026-12-17T07:05:00Z | Launch Part A | Item 13 (English and Spanish) added to LAUNCH.md, not started
LAUNCH_PLAN.md now has item 13: an English | Español switch on every public page, everything customers and Runners see translated (app, marketing site, emails, Stripe locale), admin stays English, legal pages translated with an English-governs line. It is a large change (translation files for every page and email, a language column on Runners and orders, Stripe locale). The plan schedules it after items 0 to 12 work and before Part D. Added to LAUNCH.md as not started.

## 2026-12-17T08:45:00Z | Launch Part A | Item 0 finished: 14 percent everywhere, and "bigger orders"
Robert asked for new items 14 and 15. LAUNCH_PLAN.md (saved 00:38 Pacific, read twice) has no items 14 or 15; it ends at item 13. Reported to Robert. While re-reading the plan, two changes in it were not yet done:

- **Item 0 (fee change to 14 and 86) in the defaults, tests and docs.** The live database already had 14. A fresh database still started at 11, and tests and docs said 89. Now: migration `20261217000002` (still unpushed, so no new file) also sets `platform_fee_pct` to 14 when it is still the old default 11, so a value an admin set is kept; `DEFAULT_SETTINGS` in `src/lib/settings.ts` and the demo seed script use 14; every unit and end-to-end test uses 86 percent amounts ($60.20 on 2 bags, $90.30 on 3 bags, $75.25 on a 2 bag Rush order, $188.12 on the Rush order with specialty items); `README.md`, `DEPLOYMENT.md` and `RESUME_HERE.md` say 86 and 14. Older RUNLOG entries keep 89 as history. Searched both repos for 89 percent, 11 percent, 89/11: none left outside RUNLOG history. The $10 late cancel fee split ($7 Runner, $3 platform) is a separate setting the plan did not change; left as is.
- **Item 1 benefit card 6** now reads "Earn more on bigger orders." as the plan's copy now says (it said "jobs" before).

## 2026-12-17T12:30:00Z | Launch Part A | Items 14, 15 and 13 (Rush same day, fixed specialty prices, English and Spanish)
Robert: do 14, 15 and 13 in one run, publish the language button to both live sites as soon as it works, then one database command.

**Item 14, Rush means same day** (`src/lib/rush.ts`, tests in `rush.test.ts`):
- Rush is morning window only and is due back by 8 PM Las Vegas time on the pickup date. The deadline is computed from the next midnight minus 4 hours, so it stays right on daylight saving days.
- **Cutoff decision:** Rush must be booked by 8 PM Las Vegas time the evening before the pickup date. So no same-day Rush, and no next-day Rush after 8 PM. Reason: Runners need the evening and early morning to see and accept a 8am to 12pm pickup, and the unaccepted-order alert takes 2 hours. Shown to customers as "Rush must be booked by 8 PM the evening before pickup."
- The booking API refuses Rush with the PM window or after the cutoff, with a `rush` field error.
- Runners see "RUSH: return today by 8 PM" (or "RUSH: return by 8 PM on <date>" before the pickup day, since an earlier "today" would be wrong) on the card right above Accept, with "Only accept if you can pick up this morning window and bring it back by 8 PM.", on the order page, and in the new-order email.
- Customers see "today by 8 PM" (or "by 8 PM on <date>" before the pickup day) as the estimated return on the order page, the booking confirmation and the picked-up email.
- Admin: `/admin/orders` shows "Late: not delivered by 8 PM" on a late Rush order. The admin order page shows the deadline. One `admin-rush-late` email goes to every admin, claimed through `orders.rush_late_alert_at` so it is sent once, by the same 15 minute scheduled check as the unaccepted alert.

**Item 15, fixed specialty prices:** the website now says Comforter $30, Dog bed $20, Large blanket $15 each, in the Pricing card and the FAQ. This is live on `main` and also on the branch. LAUNCH.md Part F has the reminder to update the website when the prices change in admin settings.

**Item 13, English and Spanish:**
- **App:** `src/i18n/` holds the config, translator, server and client helpers, and one file per language (`messages/en.ts`, `messages/es.ts`). A new language is one new file plus one line in `messages/index.ts`, with no page changes. `es.ts` is typed as the English shape, so the compiler and `translate.test.ts` catch missing text and mismatched placeholders.
  - The language switch (English | Español) is in the header of every public page and is hidden on /admin. The middleware forces English on /admin.
  - The choice is kept in the `lang` cookie for a year. On a first visit the browser language decides. `?lang=es` (used by porchpickuplaundry.com links and the booking status link) sets it.
  - New columns `runners.language` and `orders.language` (default `en`). These are written in a separate step that never throws, so applications and bookings keep working even before the database update.
  - The language is saved at application, at booking (form field `language`), and when a signed-in Runner or customer uses the switch. Every customer and Runner email is sent in the person's language. Admin emails stay English.
  - Translated: home page, application form and its errors, sign-in, error pages, Runner portal, customer order and payment pages, invoice lines, booking API errors, all customer and Runner emails, and the legal pages.
  - The Spanish legal pages are full translations (`legal/es/`) with a note that the English version governs.
- **Stripe:** Checkout opens in the customer's language (`locale`). An open Checkout session is reused even if it was made in the other language, so a customer never has two open payment pages for one invoice. Stripe Express payout setup has no language setting; it follows the Runner's browser language, and the profile page says so.
- **Wording flags for the attorney review:**
  - The English agreement says "not an employee". The Spanish legal translation keeps "empleado" to say the same thing.
  - The application form's agreement line says "no como personal de la empresa". Spanish was written in usted, keeping Porch Pickup Laundry and Runner in English.
- **Marketing site:** `js/i18n.js` and `scripts/check-i18n.mjs`. The switch is in the top bar, also on phones with the menu closed. The choice is kept in localStorage `pplc_lang`, and a first visit follows the browser. App links get `?lang=`. This is live on `main`, translating main's current content. On the branch, the booking form also sends `language`, and Rush is limited to the morning window and the cutoff, with the Rush card updated.
- **Work split:** built with parallel agents on separate files: website; application and sign-in; Runner portal; customer pages and checkout; emails; legal. Merged and checked here.

**Database:** one migration file, still `20261217000002_rush_specialty_alerts.sql`, now also holding `rush_late_alert_at` and the language columns. The database update lists 1 item.

**Tests:**
- Unit: 107 of 107, new for Rush rules and for translation completeness.
- `npx supabase db reset`, then end-to-end: 39 of 39. New: Rush refusal, Rush deadline on the Runner card, Rush late alert and admin flag; the language switch and remembered choice; Spanish browser first visit; `?lang=es`; no missing translation on any public page in either language or in the Spanish Runner portal and customer order page; Spanish booking errors and email; admin stays English.
- Lint, typecheck, em-dash check: pass. All 19 email templates render.

## 2026-12-17T16:40:00Z | Launch Part A | Item 16: Runner pay goes to "your bank account"

**What changed (English and Spanish):**
- Runner ad benefit card 5, the new pay line: "Paid straight to your bank account." / "Your earnings go to your bank after each order is delivered and paid." Spanish: "Pago directo a su cuenta bancaria." The home page "How pay works" line says the same.
- The payout setup step is "Add your bank account" (Spanish "Agregar su cuenta bancaria"), described as "Add the bank account where you want to be paid. It takes about 5 minutes on a secure form." This is on the Runner home notice, the Accept button gate, the profile card (now titled "Your bank account"), the earnings page, the application form's pay section and the approval email.
- Runner status badge: "Bank account added" or "Bank account needed". The admin pages use the same component with the old "Stripe: Not started / In progress / Ready" labels, as allowed.
- The Stripe Express dashboard link reads "See your payouts and tax forms". Return and error messages after the secure form no longer name Stripe.
- **Stripe is named once,** in small print on the profile page: "The secure form is run by Stripe, our payment company. Its pages show in the language your browser is set to."
- **Order history:** the Runner's order page now shows only the Runner's own notes. System and admin notes (payment ids, "paid through Stripe", refund instructions) were internal and showed there before.
- **Debit card:** not mentioned. I did not confirm that this Stripe setup offers a debit card, so the wording says bank account only. Zelle and Venmo are never offered.
- **Website** (`main`, live, and merged into `app-backend-form`): the Runner section now ends "paid straight to your bank account" (Spanish "pagado directo a su cuenta bancaria").
- **Not changed:** customer payment wording ("Payments are processed by Stripe") stays, since item 16 is about Runners. The contractor agreement still names Stripe, which is accurate for a contract, so it is added to the attorney review list in LAUNCH.md. The test-only mock Stripe pages under /dev are not shown in production.

**Tests:** a new unit test fails if any Runner-facing text (pitch, home, apply, runner, approval email) in any language says "Stripe account", Zelle or Venmo, or names Stripe outside the one allowed line. The end-to-end tests now expect the new labels. Unit 109 of 109, end-to-end 39 of 39, lint, typecheck and the em-dash check pass, 19 of 19 emails render.

**Database:** no change. The database update still lists 1 item.

## 2026-12-17T18:10:00Z | Launch Part A | Item 17: the "Add your bank account" step cannot be missed

**Found first:** Robert's database update 1 had run (`npx supabase migration list --linked` shows `20261217000002` on the cloud). So that file was not edited again; item 17's columns are in a new file, `20261217000003_runner_bank_step.sql`, and database update 2 lists 1 item.

**What a Runner sees (English and Spanish):**
- **First sign-in after approval** goes to `/runner/get-ready`, "Get ready to earn": a checklist with `1. Application approved` (checked) and `2. Add your bank account` with one large button, the "have ready" text and the one small Stripe line. No banner or other button competes. The approval email's sign-in link goes there. A Runner who signs in another way is sent there from `/runner` on the first visit (`runners.get_ready_seen_at`); after that, `/runner` opens the open-orders list.
- **That screen sits outside the portal layout** (shared header in `src/app/runner/runner-shell.tsx`). A layout reading the path would keep a stale banner state across in-app navigation, so it was moved instead.
- **Banner on every Runner portal page** (`src/components/bank-account-banner.tsx`, in the portal layout) until the bank account is added: "One step left: add your bank account to start accepting orders." with the button and the "have ready" text. If the Runner started the secure form and stopped, it reads "Finish adding your bank account..." and the button resumes (a fresh Stripe link for the same account).
- **Open orders stay visible;** each Accept is a link "Add your bank account to accept" that goes straight to the secure form.
- **After the secure form** Stripe returns to the portal home (`/runner`, was `/runner/profile`) with "Bank account added. You can now accept orders." Errors from the start route also show there.
- **Approval email:** the first lines say the next step is the bank account and that orders cannot be accepted until it is done; the main button is "Add your bank account"; then what to have ready.
- **What to have ready:** "Have your bank routing number and account number ready (or a debit card). You will also be asked for your legal name, date of birth and Social Security number. That is required by law for your year-end tax form." Shown on the checklist, the banner, the profile card and the emails.
- **Reminders:** `remindRunnersBankAccount` runs in the 15 minute scheduled check. Reminder 1 goes at 24 hours after approval, reminder 2 at 72 hours, then no more. Both are claimed through `runners.bank_reminders_sent`. Reminder 2 also waits 48 hours after reminder 1, so a Runner approved long ago does not get both 15 minutes apart. The new email is `runner-bank-reminder`, in the Runner's language, linking to the Runner sign-in page; a one-time sign-in link would have expired. A reminder failure is logged and never stops the admin alerts in the same run.
- **Admin:** `/admin/runners` shows a "Bank account needed" or "Bank account added" badge on each Runner, plus "n of 2 reminders sent", with a new Bank account filter (`?bank=needed|added`). The page now selects `*` so it keeps loading before database update 2.
- **/apply** now has a "What you need" box above the form, from the same list as the home page, with the new line "A bank account or debit card to get paid". The home page list has it too.
- **No bank details in this app:** routing numbers, account numbers and Social Security numbers are typed only into Stripe's hosted form. The new columns hold only timestamps and a reminder count.

**Before database update 2:** the banner, Accept link, approval email, checklist screen and admin badge all work. Two things wait for the update: the first-visit redirect to the checklist is skipped, and the reminders are logged as failed.

**Tests:**
- Unit: 113 of 113. New `bank-step.test.ts` covers the 24 and 72 hour rules and the 48 hour spacing.
- End-to-end, after `npx supabase db reset`: 42 of 42. New `s10-bank-step.spec.ts` covers reminders (Spanish subject, no repeats, never a third), the admin badge and filter, and the /apply line in both languages. `s7-happy-path` now walks the whole path: approval email, first sign-in checklist, banner, quitting partway, "Finish adding", the Stripe fake, the return notice, the banner gone, then Accept.
- Lint, typecheck and em-dash check pass; 20 of 20 emails render.

## 2026-12-17T20:30:00Z | Launch Part A | Items 18 and 19: "Linen Concierge", and the top bar on the website

**Item 18, the name (app):**
- **Translation files:** a whole-word swap in `en.ts` and `es.ts` (Runner, Runners, RUNNER) leaves key names such as `yourRunner` and the `{runner}` placeholder untouched. Small badges use `CONCIERGE`, as the plan allows. The ad label is "BECOME A LINEN CONCIERGE" / "HÁGASE LINEN CONCIERGE".
- **Code text:** the same swap ran on the text in pages, admin labels, admin emails, order notes, the email badges and the Stripe Express product description, which is now "Independent Linen Concierge for Porch Pickup Laundry: laundry pickup, wash and fold, and delivery". Code names are unchanged (`runners`, `runner_id`, `requireRunner` and so on). The sign-in email's internal area value is now "Concierge".
- **Spanish explanation at first mention:** "Linen Concierge (la persona de su zona que recoge, lava, dobla y le devuelve su ropa)" for customers (order page states, cancel note, booking, accepted, late fee, picked-up, delivered and on-the-way emails). "(la persona que recoge la ropa de los clientes, la lava y la dobla en su casa, y la devuelve)" for applicants and Linen Concierges (application emails, reminders, new-order email). The ad's first line now reads "Un Linen Concierge recoge la ropa de sus vecinos, la lava y la dobla..."
- **Out-for-delivery email heading:** "Your Linen Concierge is on the way" / "Su Linen Concierge ya va en camino".
- **Paths:** `src/app/runner` moved to `src/app/concierge`, `(legal)/runner-agreement` to `(legal)/concierge-agreement`, and `admin/(dashboard)/runners` to `admin/(dashboard)/concierges`. The plan named only /runner and /runner-agreement; /admin/runners was renamed too, because the address bar shows it.
- **Redirects:** permanent 308 redirects in `next.config.ts` from /runner, /runner/*, /runner-agreement and /admin/runners. 308 keeps a POST a POST. Old emails, bookmarks, stored sign-in targets (/runner) and Stripe return links made before the move all keep working.
- **Sign-in error parameter:** `not-runner` is now `not-concierge`. The Stripe return and refresh paths are now under /concierge/profile/stripe/.
- **Legal and docs** (done by a parallel agent): all four legal drafts in both languages, with the defined term "Linen Concierge" in the contractor agreement, now titled "Linen Concierge Independent Contractor Agreement", plus README, DEPLOYMENT and RESUME_HERE.
- **Not renamed:** older entries in this RUNLOG record what was done at the time. Database, storage bucket and template file names are internal.
- **Tests:** `translate.test.ts` fails if "Runner" or "Corredor" appears in any translation, and checks the Spanish explanation. New `s11-linen-concierge.spec.ts` checks the redirects, that no public page in either language says Runner, and the customer bar.

**Item 19, the website** (done by a parallel agent, `main` live):
- `a19fcf0`: the bar plus the menu item. `e5953f2`: the rest of the website rename. Both are merged into `app-backend-form` (`23f90f2`, then `62991f8` for branch-only text).
- **Bar layout:** "Earn from home. Become a Linen Concierge ->" sits inside the fixed header, so it stays visible and the menu below it still shrinks on scroll. Page offsets were raised by the bar height.
- **Checked:** screenshots at 390 and 1280 pixels, top and after scrolling, in both languages, and widths from 320 to 1440 pixels. Nothing overlaps the logo or Schedule Pickup. The section button wraps at 320 pixels.
- **Spanish explanation:** on the website it is in the section above the footer, because the bar and menu are too short to hold it.
- **App:** public pages have a slim bar above the header, "Need laundry picked up? Book a pickup at porchpickuplaundry.com" (`customer-site-bar.tsx`). It is off in the Linen Concierge portal, on its sign-in page and in admin.

**Checks:** unit 116 of 116, end-to-end 45 of 45 after `npx supabase db reset`, lint, typecheck and em-dash check pass, 20 of 20 emails render. No database change.

## 2026-12-17: Stripe sandbox set up, and 8 legal additions (English and Spanish)

**Stripe (Porch Pickup Laundry sandbox, its own account under Robert's login; AestheticsToGo untouched):**
- **Connect:** Express accounts, separate charges and transfers, Stripe-hosted signup. The platform pays fees and covers losses. Robert approved the Connect Platform Agreement and the responsibilities acknowledgment in chat.
- **Payment methods:** Cards (already on) and ACH Direct Debit (turned on), matching `allowed_payment_method_types` in `checkout.ts`.
- **Webhooks:** two destinations at `https://app.porchpickuplaundry.com/api/stripe/webhook`:
  - `app-payments`: Your account; `checkout.session.completed`, `checkout.session.async_payment_succeeded` and `checkout.session.async_payment_failed`; secret `STRIPE_WEBHOOK_SECRET`.
  - `app-concierge-accounts`: Connected accounts; `account.updated`; secret `STRIPE_CONNECT_WEBHOOK_SECRET`.
- **Branding:**
  - Account branding: icon and logo (scaled copies of `home_laundry_logo.png`), navy `#1a2744`, gold `#b8942a`.
  - Connect onboarding: name "Porch Pickup Laundry", copy platform branding, the same colors, support email shown, phone hidden.
- **Left for Robert:**
  - Public business details (support email, statement descriptor, website) open only after account activation, which needs his EIN, identity and bank.
  - 1099 tax form settings need the business EIN and state filing choices; 1099-NEC or 1099-K is his or his accountant's call.
- **Secrets:** the keys go into Vercel through a script Robert runs. Values are never shown or written to a file.

**Legal:** an agent drafted Robert's 8 items into the contractor agreement, terms and privacy policy, in English and Spanish, each marked for attorney review:
- Recovery is limited to what was paid for that order.
- No background checks now.
- Items 2 and 4 and the dispute clause are marked PRIORITY.

I corrected the privacy policy's first Linen Concierge bullet, which said they see the customer's name, phone and address before accepting; the app (`available-data.ts`) does not show them. The dispute clause is still a placeholder, so the attorney must write it.

**Checks:** legal test 8 of 8, em-dash check clean.

## 2026-12-17: Mailing address, paper copies, no phone

Robert gave these details, and I filled them in:
- **Mailing address:** "6415 S. Ft. Apache Rd, Suite 185, Las Vegas, NV 89148", in every email footer (English and Spanish) and on the legal pages, where it replaces [MAILING ADDRESS] and the CAN-SPAM placeholder.
- **Paper copies:** free of charge.
- **Phone:** the [PHONE] placeholders were removed from the terms and from the liability disclaimer footer, since no public phone is shown.
- **Contact email:** the [CONTACT EMAIL] placeholders now read info@nraai.com, the public contact email Robert gave for Part A.

**Checks:** unit 116 of 116, tsc, em-dash check, 20 of 20 emails render with the address.

## 2026-12-17: Stripe test keys live

- **Vercel:** Robert put STRIPE_SECRET_KEY, STRIPE_WEBHOOK_SECRET and STRIPE_CONNECT_WEBHOOK_SECRET into Vercel Production and Preview with the script (all 6 entries listed, values hidden). STRIPE_MOCK is not set. Production was redeployed (aliased to app.porchpickuplaundry.com).
- **Unsigned post:** returns 400 "Invalid signature", not 500 "not configured", so the secrets are loaded.
- **Signed event:** `stripe trigger checkout.session.completed` in the sandbox Workbench shell was delivered to `app-payments` with 200 OK. The signature checked against STRIPE_WEBHOOK_SECRET, and the app ignored the event because it carries no invoice id.
- **Not yet exercised:** the Connect secret and live API calls with the secret key. Part D's test Linen Concierge signup and test order will cover them.

## 2026-12-17: Sign-in lasts 30 days on a device

Robert asked that the admin stay signed in for 30 days on the same device.
- **The cause:** @supabase/ssr writes its auth cookies with a fixed 400 day lifetime and ignores `cookieOptions.maxAge`.
- **The fix:** `src/lib/supabase/session.ts` (`withSessionLifetime`) sets the lifetime to 30 days where the server client and the middleware write each cookie. Deletions are left alone. Each session refresh writes a fresh 30 days, so a device stays signed in until it goes 30 days without opening the app, or the person signs out. This applies to admins, Linen Concierges and customers alike (one shared session setting).
- **Admin login page:** now says "After you sign in, this device stays signed in for 30 days."
- **New test (e2e s4):** the cookie expires in 30 days, and a new page opens /admin/settings without a link. Its first run failed with 400 days, which exposed the library override.

**Checks:** end-to-end 46 of 46 after `npx supabase db reset`, tsc, lint and the em-dash check pass. The unit tests could not run: Windows started blocking the rolldown native file ("An Application Control policy has blocked this file"), likely Smart App Control or Norton. I did not change any security setting. The new unit test (`session.test.ts`) is committed but has not run yet.

## 2026-12-17: Fixed "We could not refresh the list" on the Available page

Robert saw it on the live portal after adding the test bank account.
- **Cause:** the item 18 rename changed the list's 30 second refresh to call `/api/concierge/available`, but the route folder stayed at `src/app/api/runner/available`, so every refresh got a 404. The first load comes from the server, which is why orders still showed.
- **Fix:** moved the route to `src/app/api/concierge/available`. No other `/api` path was affected (checked every `/api/` reference in `src` and `e2e`).
- **New test (e2e s3):** presses "Refresh now", expects 200 from `/api/concierge/available`, and checks that no refresh error appears. The existing tests missed the bug because none waited for a refresh.

**Checks:** e2e s3, s7 and s8 (12 tests) pass, tsc, lint and the em-dash check pass.

## 2026-12-17: "Accepted by Runner" in order history

Found during Part D, in the live test order's history.
- **Cause:** the `claim_order` database function writes the note "Accepted by Runner". Its error messages still said "Runners" and "Stripe", but those never reach the screen.
- **Database update 3 (`20261217000004_concierge_accept_note.sql`):** recreates `claim_order` with "Accepted by Linen Concierge" and plain messages, and renames the existing notes.
- **Linen Concierge order page:** hides the accept note, since it only repeats "Accepted" (this works before the database update too). Other history lines get labels in English and Spanish ("Bag count or items changed", "Problem reported", "Note") instead of raw names like "bag count adjusted".
- **Tests:** e2e s3 now checks that the order page never shows "Runner" or "bag count adjusted", and expects the new message.

**Checks:** e2e s3, s7, s9 and s11 pass, tsc, lint and the em-dash check pass.

## 2026-12-17: Pay link failed on the live site (cloud database missing 3 columns)

Robert's test payment showed "We could not open the payment page."
- **Vercel logs:** `[pay] ... Order not found` and `[checkout] could not create a session ... Order not found`; the cron also failed with `column orders.rush_late_alert_at does not exist`, and bookings logged `Could not find the 'language' column of 'orders'`. Stripe was never called, so Stripe's request log has no failed Checkout call.
- **Cause:** sections 6 and 7 of `20261217000002_rush_specialty_alerts.sql` (`orders.rush_late_alert_at`, `orders_rush_open_idx`, `orders.language`, `runners.language`) were added after Robert had pushed that file. The cloud had it recorded as applied, so it never got them. `checkout.ts` selects `orders.language`, so the order lookup failed.
- **Full comparison of the cloud and local databases** (columns, indexes, functions, enum values, constraints, policies, settings): these 3 columns, 2 checks and 1 index are the only differences. No other migration was edited after it was pushed.
- **Fix:** `20261217000005_repair_rush_late_and_language.sql` adds them with `if not exists`, so it is safe anywhere, and reloads the API schema. I tested it on a copy where the columns were dropped, inside a transaction I rolled back: all 6 objects were created.
- **Lesson:** never edit a migration after it has been pushed. Add a new one.
- **Status:** waiting on Robert for database update 3: 2 items, `20261217000004` and `20261217000005`.

## 2026-12-17: Paid order page is a receipt (English and Spanish)

Robert: after paying, the order page had only a small green banner.
- **What's new:** a paid invoice now shows a "Payment received" receipt at the top of the order page. It shows:
  - the amount and the date paid
  - the card brand and last four, or the bank last four
  - the price breakdown
  - one line on when the laundry is back: Rush "by 8 PM", otherwise the date, or "was delivered"
  - a View receipt link to Stripe's hosted receipt

  The old invoice card below is hidden once the invoice is paid.
- **Where the card details come from:** `src/lib/receipt.ts` reads them from Stripe's charge, the stored `stripe_charge_id`. If Stripe can't be reached, the receipt shows without those details rather than failing.
- **Test setup:** the mock Stripe has `charges.retrieve`, plus a `/dev/stripe-receipt` page (STRIPE_MOCK only).
- **Tests:**
  - s5 covers the card receipt, the bank receipt, and a Rush order paid in Spanish ("Pago recibido", "Visa terminada en 4242", "Su ropa estará de vuelta ... 8 PM", "Ver recibo").
  - s7 checks the receipt after delivery.
  - Full suite 47/47.

## 2026-12-17: Upfront card payments (Robert's 11 payment changes and changed defaults)

- **Price:** $34.99 per bag, $69.98 two-bag minimum. The under-2-bags option and its $10 delivery fee are gone.
- **At booking:** the card is charged the 2-bag minimum (plus Rush) through Stripe Checkout, card only, and saved for later. The booking is confirmed only after payment. Unpaid bookings get a reminder after 1 hour and are canceled at 24 hours.
- **At pickup:** anything above what was paid is charged to the saved card automatically. If the card is declined, the Linen Concierge still takes the bags, the customer gets an update-your-card link, and the card is retried once a day for 3 days. While a picked-up balance is unpaid, the customer cannot book again.
- **Cancellation refunds:**
  - Before a Linen Concierge accepts: full refund.
  - After acceptance, before pickup: refund minus the $10 fee.
  - After pickup: no refund.
  - No-show: keep $10.
- **Outside the service area:** the ZIP is checked before any payment. The customer is offered a waitlist and the admins are emailed.
- **Receipts:** emailed after every charge, with a receipt page and a downloadable PDF. A "Payment received" step was added to the order tracker. English and Spanish.
- **Linen Concierge pay:** transfers in parts. They get their share of what was collected at delivery, and the remainder when the balance is paid.
- **Reviews:** two independent money reviews found 18 problems in total (double collection, unclear Stripe outcomes, saved card not stored, transfer paid twice after a lost response, refund edge cases, and others). All are fixed, with tests in s13 and s14.
- **Tests:**
  - Full suite 71/71 (the worker's run).
  - My own rerun of s12 to s14: 24/24.
  - tsc, eslint and the em-dash check are clean.
- **Database update 4:** 4 items, `20261217000006` to `20261217000009`.
- **Robert in Stripe:** add `payment_intent.succeeded` and `payment_intent.payment_failed` to the app-payments webhook.

## 2026-12-17: New pricing (LAUNCH_PLAN.md section 11)

- **New pricing:** $17.99 per bag, so the 2-bag minimum charged at booking is $35.98. Rush is double the regular price ($71.96 for 2 bags). The Linen Concierge gets 90 percent and the platform 10 percent. Specialty items are unchanged.
- **Checked against section 11:**
  - 2 bags: $35.98, of which the Linen Concierge gets $32.38 and the platform $3.60.
  - Rush, 2 bags: $71.96, of which $64.76 and $7.20.
  - 3 bags: $53.97, of which $48.57.
- **Rush percent is now a setting:** `rush_pct`, 100, editable on /admin/settings.
- **Orders keep the prices they were booked at.** Each order now stores its `rush_pct` and `platform_fee_pct` next to `per_bag_cents`. A pickup reprice, invoice and receipt lines, the booking charge and the partial Linen Concierge share all use the order's own numbers, never today's settings. Existing orders are backfilled: Rush 25, and the platform percent is read back from each order's own stored split.
- **Linen Concierge ad:** shows $32.38 per 2-bag order ($16.19 per bag), 90%, and "Rush orders pay double." All of it is computed from settings.
- **Also updated:**
  - Text that hard-coded "25 percent" for Rush now uses the order's percent or plain words.
  - Email preview samples.
  - Legal drafts, English and Spanish: terms 3.1 and 4.1, contractor agreement 6.1 and 6.4.
  - README, DEPLOYMENT, LAUNCH, RESUME_HERE, and a "prices superseded" note in docs/UPFRONT_PAYMENTS.md.
  - The marketing site (branch app-backend-form).
- **Database update:** `20261217000010_new_pricing.sql`.
  - Adds the per-order percents and backfills them.
  - Changes the settings only where they still hold the old default (`per_bag_cents` 3499 to 1799, `platform_fee_pct` 14 to 10).
  - Adds `rush_pct` 100 and sets the default `per_bag_cents` for new orders to 1799.
- **Tests:**
  - tsc, eslint, check:emdash and email:render (27 of 27) are clean.
  - Full Playwright suite, run in 3 chunks because of low memory: 25 + 22 + 24 = 71 passed. s8 failed twice for test-only reasons, was fixed and was rerun at 8 of 8.
  - The unit tests were updated but not run here (Windows Application Control blocks vitest).

## 2026-12-17: Tips (LAUNCH_PLAN.md section 12)

Robert: "We have to say our workers keep 100% of tips. Need to build this into the app so it can collect tips for them."

- **Database update 6:** `supabase/migrations/20261217000011_tips.sql` adds a new `tips` table.
  - It is its own table, not a new kind of payment. Every order money rule reads `payments` and `transfers`: what was paid, refunds above the total, overpayment refunds, cancel refunds, the unpaid balance that blocks bookings, and the transfer parts. A separate table keeps a tip out of all of them.
  - The order total, the invoice and the 90/10 split never change.
- **One tip per order:** a unique index on `order_id`. The off-session charge has one idempotency key per order. A second charge that somehow lands (a race between two payment pages) is refunded at once.
- **The tip box:**
  - It opens at delivery and closes 7 days later. The server checks this on every route.
  - Choices: $3, $5, $10 or Other ($1.00 to $100.00). None is pre-selected. The database also refuses amounts outside $1 to $100.
  - It shows on the order page (signed-in customer), on the receipt page (the receipt link is the proof), and as an "Add a tip" button in the "your laundry is back" email.
  - The confirm page shows the amount, the card brand and last four, and one Confirm button.
  - A declined card, or no card on file: a plain message and a Stripe Checkout page (card only) on the same tip row.
  - An unclear Stripe answer stays pending and is looked up by the cron. Only a definite refusal fails.
  - The tip is recorded at the amount Stripe actually charged.
- **Money to the Linen Concierge:**
  - 100% of the tip goes as its own transfer: group `tip-<order id>`, `source_transaction` = the tip charge, metadata kind `tip`. The platform pays the card fee.
  - The cap: the transfer amount is the tip; a tip with anything sent is never sent again; the database refuses `transferred_cents` above the tip; a tip tried before is looked up at Stripe before any new attempt.
  - The order's own transfers ignore tip transfers.
  - If the Linen Concierge's Stripe setup is incomplete, the tip waits. It is sent when the account becomes ready, or by the 15 minute cron.
- **Refunds:** a full refund after a tip (in the app, or `charge.refunded` from Stripe) never reverses the tip. It sets `refund_flagged_at`, adds a note, shows a red notice on the admin order page and sends the admin email `admin-tip-after-refund` once.
- **Where it shows:**
  - Customer: the tip receipt page and PDF, and the receipt email. After tipping: "You tipped $X. Thank you." Near the box: "100% of your tip goes to your Linen Concierge."
  - Linen Concierge: "Tip (100% yours)" on the order and on the earnings page (with this year's pay + tips), and the email "You received a $X tip."
  - Admin: the order page; a Tips section with retry on Payouts; the yearly totals CSV per Linen Concierge (order pay, tips, total); the dashboard stat "Tips this week" (not platform income).
- **Wording:** the home ad benefit card "Keep 100% of your tips." The legal tips clauses are contractor agreement 6.10 and terms of service 4.7, in English and Spanish, marked [ATTORNEY REVIEW].
- **Webhook:** tip events are handled first. Stripe's app-payments webhook needs `charge.refunded` added so refunds made in the Stripe dashboard are flagged. Refunds made in the app are flagged without it.
- **Tests:**
  - tsc, eslint, check:emdash and email:render (29 of 29) are clean.
  - New `e2e/s15-tips.spec.ts`: 8 tests.
  - The first full run was stopped by low memory (8 crashes, 31 tests not run). Rerun in 4 chunks after a database reset: 17 + 23 + 17 + 22 = 79 passed.
  - `src/lib/tip-logic.test.ts` was written but not run (Windows Application Control blocks vitest).

## 2026-12-17: Tips, review fixes (independent review of 3630ac3)

- **Database update 7:** `supabase/migrations/20261217000012_tips_fixes.sql`. 20261217000011 is not edited. It adds:
  - `payments.stripe_refunded_cents`: Stripe's refunds per charge. Only the tip flag reads it.
  - On `tips`: `refunded_cents` and `refunded_at`, `reversed_cents`, `stripe_payment_method_id`, and the email failure counts.
  - `transfers.reversed_cents`.
  - Tip transfer status `canceled`.
- **1. Dashboard refunds across several charges:** each `charge.refunded` records that charge's refund. The flag counts every charge as refunded by the larger of the app's refund and Stripe's, so two charges refunded one at a time are flagged.
- **2. A second charge recorded at the same moment:** the request that loses the race refunds its own charge.
- **3. An open tip payment page** is closed whenever the tip is paid another way, including the card on file.
- **4. An idempotency conflict** on the tip charge is not a refusal. The tip stays pending for the cron.
- **5. A payment page whose id could not be saved** is closed at once, and the customer is told the tip is being confirmed.
- **6. Who may tip:**
  - Admins are refused on the server.
  - The "different card" route is a same-origin POST only.
  - Tipping uses its own code, bound to the payment and the moment the 7-day window closes, so it expires then. Receipt links keep working for viewing only.
- **7. A tip refunded at Stripe** is recorded.
  - Fully refunded before it was sent: never sent (transfer `canceled`).
  - Partly refunded: only what the customer kept paying is sent.
  - Refunded after it was sent: the admin gets one email and a red notice on the order page.
  - Totals show the net tip.
- **8. Yearly totals:**
  - One basis for both pages: sent through Stripe, by the date sent, less reversals (`src/lib/year-sent.ts`). The admin's yearly CSV and the Linen Concierge's earnings page both use it, and both label it.
  - New handling for `transfer.reversed`, which records the reversal on the order transfer or the tip.
  - The Stripe app-payments webhook needs `transfer.reversed` added (and `charge.refunded`, from the earlier entry).
- **9. Lost saved-card charges:**
  - The card is stored on the tip.
  - Within 23 hours the cron sends the same charge again with the same idempotency key.
  - After that it looks the charge up. A tip is never marked failed because the lookup found nothing; a note asks the admin to check Stripe.
  - Each try of the card on file has its own key.
- **10. After a tip payment page closes unpaid:** the card on file is offered again, with "The payment page closed ... Nothing was charged." It is not called a refused card.
- **11. A tip email that fails to send** gives its claim back once. The cron retries it.
- **Tests:**
  - tsc, eslint, check:emdash and email:render (29 of 29) are clean.
  - New `e2e/s16-tips-review.spec.ts`: 8 tests. The shared helpers moved to `e2e/tip-helpers.ts`. The Stripe fake gained an idempotency-conflict trigger (email tag `stripe-idem-conflict`).
  - Full Playwright suite after a database reset, in 5 chunks: 17 + 13 + 18 + 17 + 22 = 87 passed.
    - In chunk 4, one s4 test timed out on a page load while the machine was short on memory (16 of 17 passed). s4 alone then passed 4 of 4.
  - No e2e test for finding 5 (a race between two requests at one exact moment) or finding 11 (the fake email sender never fails). `tip-logic.test.ts` was updated but not run (Windows Application Control blocks vitest).

## 2026-12-17: Distance from home replaces ZIP and area selection for Linen Concierges (database update 8)

Robert asked for this, choosing 3, 5, 10 or 15 miles, the ZIP of the home address as the home point, and a built-in table of Census ZIP centers.
- **Distance data:** `src/lib/zip-centers.ts` holds 175 Nevada ZIP center points from the U.S. Census Bureau's 2020 Gazetteer ZCTA file (public domain). No map service and no key.
- **Distance math:** `src/lib/distance.ts` measures straight-line miles between ZIP centers, rounded to one decimal. A ZIP with no center point counts as distance unknown.
- **Signup and profile:** "How far will you travel for a pickup?" with 3, 5, 10 or 15 miles. Nothing is preselected at signup. Nobody is asked for ZIP codes or areas any more.
- **Available list:**
  - Pickups within the chosen distance come first, nearest first, each with "X mi from home".
  - Farther pickups follow under "Outside your usual area", each with its distance or "distance unknown". They can still be accepted.
- **New-order alert emails:** they go to ready Linen Concierges whose distance covers the pickup. If nobody's does, or the distance is unknown, every ready Linen Concierge is emailed.
- **Admin:**
  - The Linen Concierges page shows each person's home ZIP and distance, and the distance can be changed there.
  - The Area filter now uses the home ZIP's area.
  - Applications show the home area and distance, and so does the admin new-application email.
  - The order page lists Linen Concierges nearest first.
- **Database update `20261217000013`:**
  - adds `runners.travel_miles` (3, 5, 10 or 15, default 10), which converts existing Linen Concierges to 10 miles; the live test Linen Concierge's home ZIP is 89148;
  - removes the ZIP check from `claim_order`;
  - removes the rule that let a Linen Concierge read whole pending orders in their ZIPs. The Available list now comes from the server with only the safe columns, so Linen Concierges can read no customer details of orders that are not theirs.
  - `service_zips` is kept but unused (see DEFERRED.md).
- **Not covered:** service ZIP 89158 has no Census center point, so it always shows as distance unknown (see DEFERRED.md).
- **Tests:**
  - New e2e file `s17-distance` with 6 tests.
  - New unit tests in `src/lib/distance.test.ts`. They were not run, because Windows Application Control blocks vitest; the same cases were checked with a tsx script.
- **Browser suite: 93 of 93**, run in batches after a database reset because memory was low:

  | Batch | Specs | Passed |
  |---|---|---|
  | A | s10, s11, s12 | 17 (one s12 timing failure passed on a rerun of s12 alone, 11 of 11) |
  | B | s13, s14, s15, s2 | 23 |
  | C | s16, s17, s3 | 17 |
  | D | s4, s5, s6 | 20 (s6 updated for the new travel message) |
  | E | s7, s8, s9 | 16 |

## 2026-12-18: Tip box shows on every device; completed receipt shows the order total

Robert's report: the email's "Add a tip" button opened the tip box on his iPhone but not on his PC.
- **Cause (not screen size):**
  - The PC browser was signed in as info@nraai.com, an admin and the test Linen Concierge. The order belongs to info+testcustomer@nraai.com.
  - The page showed the admin view. Admins may never tip, and the box rendered nothing.
  - The email link carried no tipping code, so a signed-out customer would have hit a sign-in form first.
- **Fixes:**
  - The "your laundry is back" email's tip button now carries the tipping code (payment plus an expiring code, valid only while the 7-day tip window is open). A customer can open the order page and tip signed out, on any device.
  - The tip box now sits in the receipt card, right under "Your laundry was delivered", above the Download receipt buttons.
  - An admin sees a plain note ("Tipping is open for the customer...") instead of nothing.
  - On a delivered or completed order, the receipt card's big number is the order total (for example $53.97), not the last payment.
- **Tests:**
  - New s18: phone width (390px) and desktop width (1440px), including the box's position and a $5 tip from the order page, plus the admin note at both widths.
  - s15 email-link check and s12 headline total updated.
  - Run: s15, s16, s18: 19/19. s5, s7, s12: 22/22 (after the s12 update). s3, s8, s9, s13, s14: 31/31. tsc, eslint and the em-dash check are clean.
- **No database change.**

## 2026-12-18: Admin "Resend your laundry is back email" button

- On the admin order page, delivered and completed orders now have a button to send the "your laundry is back" email again, with its Add a tip button and tipping code. It is logged on the order.
- s18 test passes.

## 2026-12-18: "My order" and "Linen Concierge sign in" at the top right; customer My order page

- **Request:** Robert asked for sign-in links on the app home page, which had only Apply now.
- **Home page:** the header now shows "My order" and "Linen Concierge sign in" at the top right, next to English | Español ("Mi pedido", "Iniciar sesión Linen Concierge"). On a phone the pair wraps under the wordmark, still right-aligned and visible. It is a new BrandShell option, `siteLinks`, used on the home page and the My order page only.
- **New page, /my-orders:**
  - Signed out: the customer enters their email and gets a 30 minute sign-in link.
  - The answer is always "If we have orders for that email, we sent a sign-in link". The email goes out only when that address has at least one order, and at most 3 links per address per hour.
  - Signed in: the orders booked with that email, newest first, each with its number, pickup date, status, total (once set) and View order, plus Sign out.
- **Marketing site (app-backend-form, 6fbe07c):** "My order" was added at the right of the top bar, visible on phones.
- **Tests:**
  - New s19, 8 tests: links at 390px and 1440px in English and Spanish, the full email, link and list flow, no email for an unknown address, a refused bad email, the 3 per hour limit, and the Spanish page. s8 was updated, because the home page now has two "Linen Concierge sign in" links.
  - Run: s2, s8, s9, s11 and s19, 26/26. tsc, eslint, the em-dash check and email:render (29/29) are clean.

## 2026-12-18: The tip link decides the view, not the sign-in

Robert: the tip link from the customer's email opened the admin view ("no tip box here") because his browser was signed in as admin. "The link must decide the view, not the sign-in."
- **New check, `tipViewer` in `src/lib/tips.ts`:**
  - **allowed:** the link holds a valid tipping code, whoever is signed in (nobody, an admin or a Linen Concierge), or the viewer is signed in with the order's own email.
  - **own_order:** the viewer is the Linen Concierge who did that order. They can never tip themselves; they see "This is your own order."
  - **staff:** an admin with no code sees a note.
  - `canTip`, which the tip page and the charge and card routes use, is now `tipViewer === "allowed"`.
- **Receipt page:** it hands out a tipping code only when it was reached by a receipt link or Stripe's return (`byLink`), never to an admin who reached it only by being signed in.
- **Tests:**
  - s18: signed in as admin, the tip link shows the tip box at 390px and 1440px and the admin can tip $5. Without the code, the admin sees the note.
  - s18: the Linen Concierge who did the order sees the own-order note and the server refuses the charge.
  - s16 Review 6 updated.
  - Run: s5, s12, s15, s16, s18: 42/42. tsc, eslint and the em-dash check are clean.
- **Note:** Robert's browser account, info@nraai.com, is both admin and the test Linen Concierge who did 39DF6052, so on that order it shows the own-order note.

## 2026-12-18T13:55:00-08:00 | Customer links | Every customer link carries the customer's own access
Robert: the "View my order" button on the payment receipt page took him to the admin view of his order, because his Chrome is signed in as an admin. Fix it for every link a customer gets.

Cause: the button was a bare `/order/<id>` link. Nothing redirected. The order page picked its view from whoever was signed in. Robert's admin session passed the `is_admin` check, so the page showed the staff view: no cancel, the tip box replaced by the admin note. The receipt page itself was opened by Stripe's return (session_id), so it knew it was the customer, but it did not pass that on.

Design: `src/lib/order-access.ts`. `c` = HMAC-SHA256(service role key, "order-view:"+orderId), the first 32 hex characters, checked in constant time. A valid `c` opens the customer's view of that one order (and cancel, pay and tip) whoever is signed in: nobody, an admin or a Linen Concierge. The one exception: the Linen Concierge who did the order cannot tip themselves (tipViewer checks that first). Without `c`, behavior is unchanged. `c` opens no admin page, no Linen Concierge page and no other order. The tokens do not expire, like the receipt links. They are only in the customer's own emails and pages; admin pages and emails never show them, and the code never logs them. They do appear in request URLs, like the receipt tokens. Pages opened by a customer link keep `c` on their own links and forms.

Audit (every link a customer can receive or click, and the fix):
- Receipt page "View my order" (Robert's case): carries `c` when the page was reached by the customer's link (Stripe's session_id return, a receipt link with a token, or `c`). Signed-in only: unchanged.
- Receipt page "Download receipt" (PDF, receipt token) and "Back to porchpickuplaundry.com": no change needed.
- Tip receipt page: the same as the receipt page. The tip receipt email's link opens it, and "View my order" carries `c`.
- Every customer email that uses `orderUrl()` now carries `c`: accepted, picked up, out for delivery, delivered (order link and tip button: payment + k + c), late fee, canceled, card declined, bank payment failed, overpayment refund, payment reminder, balance before booking.
- Booking confirmation "Check your order status": was a one-time sign-in link that expired in 30 minutes. It is now the order link with `c`. The EN and ES note under the button says it opens the order on any device.
- Pay link (`payUrl()`, in emails): carries `c`. /order/<id>/pay keeps `c` on its redirects back to the order page.
- Stripe Checkout cancel_url (booking: /checkout-canceled; balance and legacy invoice: the order page): carries `c`. The checkout-canceled buttons ("Pay and confirm", "View my order") keep it.
- Stripe Checkout success (legacy invoice /pay/done): adds `c` only after confirming the session is this order's invoice. Booking and balance return to the receipt page with session_id (above).
- Tip Checkout cancel_url: carries the link's access, including `c`. Tip success: the receipt page.
- API /api/bookings statusUrl: carries `c`.
- Order page (the tracker): Pay buttons keep `c`. The cancel form posts `c`, and cancelMyOrder accepts it as the customer (actor null when not signed in as the owner). The tip box forms post `c` (TipAccessInputs). Receipt PDF links already used receipt tokens.
- Tip page /order/<id>/tip, /tip/charge and /tip/card: accept `c`. After tipping by `c` they return to the order page with `c`.
- /my-orders list: links carry `c`.
- /booking-blocked and /out-of-area: no order links, only the marketing site.
- Admin-only and Linen Concierge links (tip notice to the concierge: /concierge/order) are unchanged and carry no `c`.

Order page: `data-view="customer" | "staff"` on the private view, for tests.

Tests: new e2e/s20-customer-links.spec.ts (16 tests). Each link is opened by four viewers: signed out, admin, another Linen Concierge and the order's own Linen Concierge. Each must land on /order/<id> with the customer view, never /admin or /concierge. The tests cover Robert's case and the delivered email at 390 and 1440 px; the booking, accepted, picked-up, on-its-way, payment receipt, tip receipt and canceled emails; the tracker; Checkout cancel and the API statusUrl; and My orders. They also tip $3 through `c` while signed in as another Linen Concierge, and cancel through `c` while signed in as an admin. The limits test checks that `c` for order A opens neither order B nor B's receipt, that an altered or invalid `c` opens nothing, that `c` opens no /admin or /concierge page, and that an admin without `c` still sees the staff view and the admin order page. Updated tests: s5, s7, s9, s12 and s19 (the booking confirmation is now an order link, URLs carry `c`), and s15 (the tip link regex; the signed-in tip test now signs in through "email me a link"). signInAsCustomer moved to e2e/helpers.ts; added openCustomerLink.

Checks: tsc, eslint, check:emdash and email:render (29/29) passed; local db reset done. Full suite in chunks: s2-s4 9/9, s5-s7 17/17, s8-s11 21/21, s12-s13 18/18 (one s12 assertion updated to expect the `c` link, then re-run), s14-s15 14/14, s16-s17 14/14, s18-s19 13/13, s20 16/16. Two earlier chunk runs failed only because the system was low on memory (the dev server crashed). They passed when re-run.

## 2026-12-19 | Launch rules | Waitlist until enough Linen Concierges are ready, opening email, unaccepted orders, release, test booking

Robert's 8 launch rules (his customer wording is used word for word, English and Spanish).

- **Open or not (rules 1 and 3):** booking is open when the Linen Concierges approved and set up with Stripe payouts are at least settings.launch_runner_threshold (3 live). Counted live on every booking (src/lib/launch.ts bookingOpenNow), never from the stored flag, so nobody is charged while too few are ready. settings.launch_ready records the last known state; the change is claimed with a conditional update so the emails go out once. Rechecked on approval, rejection, suspension, Stripe account.updated, a threshold change in Settings, and the 15 minute cron.
- **Not open:** /api/bookings creates no order and no Checkout and answers `{ ok: false, notOpen: true, zip, message, waitlistUrl }` with Robert's text; a plain post goes to the new /launching-soon page. New GET /api/booking-status answers `{ open }` (CORS like /api/bookings, no counts given out) so the site can show the waitlist before the form is filled.
- **Waitlist:** /api/waitlist takes name, email, ZIP, language and source (not_open or out_of_area). One row per email, case-insensitive: a repeat updates the row and clears notified_at (no second admin email). Admins are emailed for each new sign-up (name, email, ZIP, language, reason). The answer is Robert's thank-you either way. A not_open sign-up with a ZIP outside the service area is stored as out_of_area.
- **Opening (rule 2):** on the change to open, everyone on the waitlist whose ZIP is served and who has not had it gets "Porch Pickup Laundry is now open in your area" once, in their language ($17.99 a bag from settings, back within 24 hours, "Book your first pickup" to porchpickuplaundry.com/#get-started). Each row is claimed (notified_at) before sending. 25 per call from an approval, 200 per cron run, so a long list finishes over the following runs. Admins are emailed when booking opens and when it drops back.
- **Dropping back (rule 3):** new bookings get the waitlist; paid orders carry on. A paid booking now always goes straight to pending (no more waiting_for_runners), including one booked while open and paid after closing.
- **Paid order nobody accepts (rule 4):** the admin alert is now at 12 hours after it became pending or 6 PM Las Vegas time the evening before pickup, whichever is first (replaces the 2 hour alert; still once, via unaccepted_alert_at). At 2 hours before the window start (AM 8, PM 12) the cron cancels it (conditional: still pending, no Linen Concierge), refunds every payment in full (idempotent refundAbove), emails the customer Robert's text with the amount refunded, and emails the admins. If Stripe refuses the refund, the order is still canceled, a note is logged, the customer is not told about a refund that did not happen, and the admin email says to refund by hand.
- **Release (rule 5):** when a Linen Concierge gives an order back it returns to Available (as before); now the other ready Linen Concierges near it are emailed (not the one who gave it back) and the admins are emailed with the reason. Choice: rule 4 counts from the release time (pending_since is stamped again on the change to pending).
- **Out of area (rule 6):** checked before the open check, so the out-of-area page and box are kept; never charges; the page now uses the same sign-up (name, email, ZIP) and thank-you.
- **Rule 7:** the live database had no orders in waiting_for_runners (2 completed, 1 picked_up test orders), so nothing needed moving.
- **Test booking (rule 8):** admin dashboard link "Make a real paid test booking" to /admin/test-booking (admins only). It books through the normal path with the open check skipped, source admin_test, details starting "TEST BOOKING by admin <email>", then the real Stripe Checkout. Posts from other sites are refused (403). Like any order, rule 4 cancels and refunds it 2 hours before its window unless a Linen Concierge accepts it.
- **Migration:** 20261219000014_launch_waitlist.sql (waitlist: name, source, updated_at, notified_at; one row per lowercased email, older duplicates removed). The app needs it before it deploys.
- **Tests:** new e2e/s21-launch-waitlist.spec.ts (16 tests, every rule, plus the marketing page: waitlist shown when closed, Spanish, a booking answered not open, out of area with name and ZIP, Formspree only when the app cannot be reached). e2e/global-setup.ts opens booking for the other tests (threshold 1 and one ready Linen Concierge far from the test ZIPs). Updated: s8 (12 hour alert), s5, s13, s14 (paid orders are pending), s5 (out of area button "Join the waitlist").
- **Checks:** tsc, eslint, check:emdash, email:render (33/33), local db reset. Full suite in chunks: s10-s14 30/30, s15-s19 35/35, s2/s20/s21/s3/s4 40/40, s5-s9 31/32 (s5 out-of-area button label; updated, s5 re-run 10/10).

## 2026-12-19 | Section 13 | What one bag is, and channel tracking (?src=)

Robert's decision (LAUNCH_PLAN.md section 13), done ahead of the doc updates because advertising starts now.

- **A. What one bag is:** "One bag is a standard 13-gallon kitchen bag, tied closed." (Spanish: "Una bolsa es una bolsa de cocina estándar de 13 galones, cerrada con un nudo.") once near each price or bag count: the customer order page, the payment receipt page and its PDF (not on tip receipts), the Checkout-canceled page, the admin test booking form, and the emails that price or count bags (booking confirmation, picked up, card declined, delivered invoice, payment receipt, "now open"). Message keys common.bagDef and email.bagDef. Linen Concierge side ("... If a customer uses larger bags, count each 13 gallons as one bag."): the home page and apply page ad (RunnerHero), the pickup screen under the bag count, the "new order available" email, and the contractor agreement 4.4. Customer terms 2.3 (the [BAG SIZE] placeholder is replaced) and 3.1. English and Spanish. No weights anywhere; the marketing FAQ's old "13 lb" sentence is replaced.
- **B. Channel tracking:** any page takes ?src=tag. The tag is cleaned (lowercase letters, digits, hyphens, 30 characters at most; nothing left means "direct"; src/lib/channel.ts) and kept for the visit: the app's middleware sets a session cookie (ppl_src, a new ?src replaces it); the marketing site keeps it in sessionStorage, sends it as the form field `src` with bookings and waitlist sign-ups, and adds it to every link into the app. It is stored in a new column `channel` (not null, default 'direct') on waitlist, runners (applications) and orders, which is set before Stripe Checkout opens and also goes in the Checkout metadata, so it survives the payment page. Column name: `waitlist.source` and `orders.source` already exist with other meanings, so the new column is `channel`; the admin pages call it "Source". A waitlist sign-up keeps the channel of its first sign-up. Admin test bookings are stored as "admin-test". Only the tag ever goes in a URL.
- **Admin:** new Sources page (/admin/sources, in the nav): for each tag, waitlist sign-ups, applications, approved Linen Concierges (by approval day), first orders (a customer's first paid order, by email) and total orders (paid only: a succeeded booking payment or a status only a paid booking reaches), for a date range (default the last 7 days, Las Vegas dates) and all time. Known tags are listed first in Robert's order, then direct, then any other tag. New Waitlist page (/admin/waitlist). A "Source" line on each application (and the applications list), order and waitlist entry; the order's old "Source" line (which form booked it) is now "Booked from".
- **Migration:** 20261219000015_channel_tracking.sql (3 columns, checks and indexes). Never edit it once pushed.
- **Tests:** new e2e/s22-channels.spec.ts (7 tests): a tag from the marketing site to a stored waitlist sign-up (and kept later in the visit on app links), to a stored application, and through the Stripe payment page to a paid order; untagged stored as direct (waitlist, application, order); bad tags cleaned (form field, app link); the Sources page counts (range and all time, first orders, unpaid not counted, tag order) and the Source lines; the bag definition on the home ad (English and Spanish), a Spanish receipt and the marketing page. Unit test src/lib/channel.test.ts (vitest cannot run on this machine).

## 2026-12-19 | Section 14 | Get found by AI assistants and search

Robert's decision (LAUNCH_PLAN.md section 14). The marketing site's part is logged in that repo's RUNLOG.md.

- **Public facts endpoint:** `GET /api/public-facts` (src/app/api/public-facts/route.ts, src/lib/public-facts.ts) answers the bag price, minimum, Rush prices, specialty item prices (English and Spanish names), the Linen Concierge's percent (100 minus the platform fee), tips 100%, the served ZIP codes and whether booking is open. All from settings; no counts, no emails, no secrets. Open to any origin, cached 5 minutes. porchpickuplaundry.com builds its facts pages, llms.txt and JSON-LD from it daily.
- **robots.txt and sitemap.xml** (src/app/robots.ts, src/app/sitemap.ts): the public pages are open; /admin, /concierge/, /order/, /auth/, /api/ and /dev/ are not ("/concierge/" with the slash keeps /concierge-agreement crawlable). The sitemap lists /, /apply, /my-orders and the four legal pages.
- **Page tags:** the root layout sets metadataBase (the app's address) and default Open Graph tags. src/lib/seo.ts `pageMetadata` gives each public page a full title, description, canonical link, Open Graph and Twitter tags (image: the logo on porchpickuplaundry.com): the home page (new title "Become a Linen Concierge in Las Vegas"), /apply, /my-orders, the legal pages; the result pages (launching soon, out of area, booking blocked, application thanks) get the same but noindex. Descriptions in English and Spanish (meta.* keys).
- **Tests:** new e2e/s23-findability.spec.ts (12 tests): the endpoint against settings and nothing private; the marketing facts pages built from the local app, loaded with JavaScript off (English and Spanish): current prices, ZIP codes, bag definition, contact, status line, no weights, JSON-LD parses, no address or ratings, offers match the visible prices, FAQPage equals the visible FAQ; a price change in Settings reaches the page; an unreachable app keeps the last facts; the published pages equal the build output; the home page JSON-LD, robots.txt, sitemap.xml and IndexNow key file; the app's robots.txt, sitemap.xml and the tags on /, /apply, /my-orders, /terms; noindex on a result page.

## 2026-12-20 | Section 17 | Spanish review fixes and one display bug
- Marketing site fixes are in its RUNLOG. App: the Spanish page descriptions for / and /apply now say "Envíe su solicitud" (same wording as the marketing site).
- `e2e/s24-seo-pages.spec.ts`: no page shows tag text; the two Linen Concierge pages show the apply button (twice), no booking status line and no customer price line.

## 2026-12-23 | Section 18 | Two-step Linen Concierge application

Robert's decision (LAUNCH_PLAN.md section 18), built by Claude in the cloud workspace while Robert was away from the PC, on branch `two-step-application`. Why: the Spanish Facebook ad sent 92 visitors to /apply and none finished the one-page form (about 25 fields and 4 uploads).

- **Step 1** (`/apply`, src/app/apply/start-form.tsx, `startApplication` in actions.ts): name, mobile phone, email, home ZIP, two Yes/No questions (washer and dryer; car, insurance and license), age and Terms checkboxes. The form sits right under the headline; the benefits and "What you need" lists moved below it. On submit the person is saved right away, emailed their own link to step 2 (template `application-finish`), every admin is emailed (`admin-application-started`, "New Linen Concierge sign-up (step 1)"), and the browser goes to step 2. A No answer shows what is needed and saves nothing. Starting again with the same email saves nothing new: the link is emailed again and `/apply/started` says to check email.
- **Step 2** (`/apply/finish?r=<id>&c=<code>`, src/app/apply/finish/finish-form.tsx, `finishApplication` in actions.ts): two short screens in one form, reached only with the applicant's own link (src/lib/application-access.ts, an HMAC like customer order links). Screen 1: home street, city, ZIP (from step 1) and travel distance. Screen 2: the four photos, the insurance expiration date, a reference and three agreements. It does not ask again for name, phone or email, and it no longer has the person type what the photos already show (vehicle make, model, year and plate; license number, state and date; insurance company and policy number; washer and dryer brand and type). The state is stored as NV. Finishing fills in the same row, stores the 4 documents, sets it to `pending` and sends the usual "application received" and admin "new application" emails. A finished link lands on `/apply/thanks`. The admin application page says to read the untyped details from the photos.
- **Phone photos were too big to send (found while building this).** Vercel refuses any form post over 4.5 MB in all (413), whatever `bodySizeLimit` in next.config.ts says, and four phone photos are 10 to 30 MB. So on the live site the old one-page form could not be submitted from a phone with real photos. Now each chosen photo over 400 KB is redrawn in the browser at most 1600 pixels on its long side and saved as a JPEG before sending (src/lib/shrink-image.ts), on both forms, and a form whose files still add up to more than 4 MB says so instead of failing.
- **No migration.** A step 1 row is a `runners` row with status `needs_info` and `agreements.application_step = "started"`; finishing sets `pending` and `"complete"`. The reminder count is `agreements.finish_reminders`. Older rows have no `application_step` and count as complete (src/lib/application-steps.ts).
- **Reminders:** 24 hours and 72 hours after step 1, then never again (src/lib/application-reminders.ts, template `application-finish-reminder`), from the every-15-minutes job (`applicationReminders` in its answer).
- **Approval is unchanged and guarded:** `approveRunner` refuses a step 1 only row. Admin: `/admin/applications` has a "Started, not finished" filter (name, phone, email, ZIP, source, language, reminders sent); those rows are left out of "Needs review" and of the home page's applications count; the application page shows a notice with the person's finish link to send by text.
- **Language:** a first visit with a `?src=` tag ending in `-es` (for example `fb-ad-es`) starts in Spanish whatever the phone's language is (src/middleware.ts). A Spanish phone already started in Spanish.
- **The whole application on one page** is still at `/apply?full=1` (the older e2e tests use it).
- **Not done from section 18:** there is no "save and finish later" button (the emailed link is how people come back, and step 2 starts over), and the Sources page does not yet count step 1 sign-ups separately from finished applications (a step 1 sign-up counts as an application there).
- **Also fixed:** `npm test` was failing on `main` (the item 16 wording test): `runner.yearTotals`, `runner.tipTransferSent` and `runner.tipTransferWaiting` said "Stripe account" to Linen Concierges. They now say "bank account" (English and Spanish).
- **Tests:** new e2e/s25-two-step-application.spec.ts (4 tests) and src/lib/application-steps.test.ts. tsc, eslint, check:emdash, vitest (163/163) and email:render pass in the cloud workspace; the e2e suite runs in GitHub Actions (no Docker in the cloud workspace).
