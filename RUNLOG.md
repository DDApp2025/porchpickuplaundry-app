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
