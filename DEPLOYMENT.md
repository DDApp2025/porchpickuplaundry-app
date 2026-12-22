# Deployment runbook

Exact steps to put the marketplace live at `https://app.porchpickuplaundry.com`. Do them in order. Each step says what to click or run and how to check it worked.

**Status (2026-12-21): every step below is done and live.** Supabase cloud, Resend with a verified domain, Vercel with the `app` domain, Stripe in live mode with both live webhooks, the marketing form posting to the app, and the booking gate. The steps stay here as the record of how it was set up and how to redo any part. What is still open is in `DEFERRED.md`; where things stand is in `RESUME_HERE.md`.

Accounts needed: Supabase, Vercel, Resend (all free tiers are enough to start), Stripe, and access to the DNS for `porchpickuplaundry.com`.

## 1. Supabase cloud project

1. Go to https://supabase.com/dashboard and create a new project.
   - Name: `porchpickuplaundry`
   - Region: West US (closest to Las Vegas)
   - Save the database password in your password manager.
2. In the project, open **Project Settings > API** and copy:
   - Project URL (looks like `https://<ref>.supabase.co`)
   - `anon` public key
   - `service_role` secret key (never share this one)
3. On your computer, in `C:\Projects\porchpickuplaundry-app`:
   ```bash
   npx supabase login
   npx supabase link --project-ref <ref>      # <ref> is the part before .supabase.co
   npx supabase db push                       # applies every file in supabase/migrations
   ```
   Check: in the dashboard **Table Editor** you see `orders`, `runners`, `settings` and the other tables, and **Storage** shows a private bucket `runner-docs`.
4. **Authentication > URL Configuration**:
   - Site URL: `https://app.porchpickuplaundry.com`
   - Redirect URLs: add `https://app.porchpickuplaundry.com/**`
5. **Table Editor > settings**: confirm `admin_emails` holds the values you want (you can also change it later on `/admin/settings`).

The app sends its own sign-in emails through Resend, so Supabase's built-in email templates are not used.

## 2. Resend (email)

1. Create an account at https://resend.com.
2. **Domains > Add domain**: `porchpickuplaundry.com`. Resend shows DNS records (SPF and DKIM as TXT records, and an MX record for the bounce subdomain). Add each one exactly as shown at your DNS provider (step 4 below can be done at the same time).
3. Wait until the domain shows **Verified**.
4. **API Keys > Create API key** with "Sending access". Copy it.

Until the domain is verified, Resend refuses to send from `notifications@porchpickuplaundry.com`. Every attempt is still recorded in the `email_log` table with status `failed`.

## 2b. Stripe (customer payments and Linen Concierge payouts)

Customers pay by card only, through Stripe Checkout. The ZIP is checked first: outside the service area nothing is charged and the customer can join an email list for when the area is served. The 2-bag minimum ($35.98, or $71.96 with Rush) is charged when they book and the card is saved (an unpaid booking gets one reminder after 1 hour and is canceled after 24 hours); at pickup, any extra for more bags or specialty items is charged to the saved card automatically (if it is declined, the Linen Concierge still takes the bags, the customer is emailed a Pay link for the balance, the saved card is retried once a day for 3 days with an email each time, and the customer cannot book again until it is paid; the Linen Concierge gets 90 percent of what was collected at delivery and the rest when the balance is paid). The price never goes down. Cancellations are refunded through Stripe: in full before a Linen Concierge accepts, all but the $10 late cancel fee after that and before pickup, and the same for a no show. A receipt is emailed after each charge. Linen Concierges are paid through Stripe Connect with Express accounts: the platform transfers each order's 90 percent to the Linen Concierge's Stripe account, and Stripe pays it out to their bank. Build and test everything in **test mode** first (the toggle at the top right of the Stripe dashboard).

1. **Create the account** at https://dashboard.stripe.com/register with the business email. Complete **Settings > Business** (legal business name, EIN or SSN, address, bank account for the platform's own payouts). Live mode stays locked until this is done; test mode works right away.
2. **Enable Connect**: open **Connect** in the left menu, press **Get started**, choose **Marketplace** (you collect payments and pay out to sellers), and choose **Express** accounts for the people you pay. When asked who pays Stripe fees and who is responsible for losses, choose the platform (Porch Pickup Laundry). Fill in the platform profile Stripe asks for (what Linen Concierges do, that customers pay the platform).
3. **Connect settings > Onboarding options**: country United States. **Connect settings > Payouts**: leave the default payout schedule (daily automatic) or choose one; Linen Concierges can see it in their Express dashboard. Under **Tax reporting** (Connect > Tax forms), turn on 1099 reporting for Express accounts if you want Stripe to file and deliver 1099-NEC forms.
4. **Branding** (**Settings > Business > Branding** and **Connect settings > Branding**): upload the Porch Pickup Laundry logo and icon, brand color `#1a2744` (navy) and accent `#b8942a` (gold). Checkout, receipts and the Linen Concierge onboarding pages use them. Under **Settings > Business > Public details** set the statement descriptor (for example `PORCHPICKUPLAUNDRY`), the support email and phone, and the website `https://porchpickuplaundry.com`.
5. **Emails** (**Settings > Business > Customer emails**): turn on "Successful payments" so customers get a Stripe receipt.
5b. **Payment methods** (**Settings > Payment methods**, in test mode and again in live mode): make sure **Cards** is on. The app asks Checkout for cards only, so no other method is shown to customers even if it is turned on here. ACH Direct Debit can stay on or be turned off; the app no longer offers it.
6. **API keys** (**Developers > API keys**): copy the test **Secret key** (`sk_test_...`). Later, in live mode, copy the live secret key (`sk_live_...`). Never paste a secret key anywhere except Vercel.
7. **Webhooks** (**Developers > Webhooks**, or **Workbench > Webhooks**), in test mode first. Create two endpoints with the same URL:
   - Endpoint 1, events from **Your account**: URL `https://app.porchpickuplaundry.com/api/stripe/webhook`, events `checkout.session.completed`, `checkout.session.async_payment_succeeded`, `checkout.session.async_payment_failed`, `payment_intent.succeeded`, `payment_intent.payment_failed`, `charge.refunded` and `transfer.reversed`. Open it and reveal the **Signing secret** (`whsec_...`): this is `STRIPE_WEBHOOK_SECRET`. Tip: the create page accepts `?events=a,b,...` in its address to pre-select events.
   - Endpoint 2, events from **Connected accounts**: same URL, event `account.updated`. Its signing secret is `STRIPE_CONNECT_WEBHOOK_SECRET`.
   Repeat both in live mode when you go live; live endpoints have their own signing secrets. Live (done 2026-12-18): `app-payments-live` (the events above; Stripe also added `transfer.canceled`, which the app ignores) and `app-concierge-accounts-live` (`account.updated`), API version `2026-11-18.endive`.
8. Put the keys in Vercel (step 3): `STRIPE_SECRET_KEY`, `STRIPE_WEBHOOK_SECRET`, `STRIPE_CONNECT_WEBHOOK_SECRET`. Use the test values for Preview and, until you launch, for Production too. Do not set `STRIPE_MOCK` in Vercel.
9. **Test in test mode** after the deploy: approve a test Linen Concierge, sign in as that Linen Concierge, press **Set up payouts with Stripe** on the profile and use Stripe's test data (phone `000 000 0000`, SMS code `000000`, SSN `000-00-0000`, routing `110000000`, account `000123456789`). Book a test order with 3 bags: the booking goes to Stripe Checkout; pay $35.98 with card `4242 4242 4242 4242` (any future date, any CVC) and check you land on the receipt page and get the receipt email. Accept it as the Linen Concierge and mark it picked up with 3 bags: the saved card is charged the extra $17.99 automatically and a second receipt is emailed. Check `/admin/invoices` shows it paid. To test a declined extra charge, pay a second test booking with Stripe's test card `4000 0027 6000 3184` and complete the test authentication at Checkout (this card asks for authentication on every charge, so the automatic charge at pickup fails; confirm the card in Stripe's testing docs at https://docs.stripe.com/testing if it behaves differently), mark it picked up with more than 2 bags, check the Linen Concierge's warning and the customer's Pay link email, check that the customer cannot book again, and pay the balance with `4242 4242 4242 4242`. Also try a booking with a ZIP outside the service area: it must not reach Checkout and must offer the email list. Cancel a third test booking before it is accepted and check the full refund in Stripe **Payments**. Mark the first order delivered and check `/admin/payouts` shows the transfer as Transferred. In Stripe, **Payments** shows the charge and **Connect > Transfers** shows the transfer.
10. **Go live** (done 2026-12-18 and 2026-12-19): switch the dashboard to live mode, repeat steps 6 and 7 with live values, replace the three Stripe variables in Vercel Production with the live ones, and redeploy. `/admin/settings` then shows Stripe mode `live`. Real Linen Concierges onboard again in live mode (test accounts do not carry over). The live account has Radar Lite, statement descriptor `PORCH PICKUP LAUNDRY`, and Link turned off (Settings > Payment methods), so customers see card only. The app does not use the publishable key.

## 3. Vercel (hosting)

1. Go to https://vercel.com/new and import the GitHub repository `DDApp2025/porchpickuplaundry-app`.
2. Framework preset: Next.js (detected). Leave build settings as they are.
3. Add these Environment Variables (Production and Preview):

   | Name | Value |
   |---|---|
   | `NEXT_PUBLIC_SUPABASE_URL` | Project URL from step 1.2 |
   | `NEXT_PUBLIC_SUPABASE_ANON_KEY` | anon key from step 1.2 |
   | `SUPABASE_SERVICE_ROLE_KEY` | service_role key from step 1.2 |
   | `RESEND_API_KEY` | API key from step 2.4 |
   | `RESEND_FROM_EMAIL` | `notifications@porchpickuplaundry.com` |
   | `NEXT_PUBLIC_APP_URL` | `https://app.porchpickuplaundry.com` |
   | `NEXT_PUBLIC_MARKETING_URL` | `https://porchpickuplaundry.com` |
   | `BOOKING_ALLOWED_ORIGINS` | leave empty |
   | `STRIPE_SECRET_KEY` | `sk_test_...` from step 2b.6 (live key `sk_live_...` in Production at launch) |
   | `STRIPE_WEBHOOK_SECRET` | signing secret of webhook endpoint 1 (step 2b.7) |
   | `STRIPE_CONNECT_WEBHOOK_SECRET` | signing secret of webhook endpoint 2 (step 2b.7) |
   | `CRON_SECRET` | a long random string; put the same value in GitHub (repository **Settings > Secrets and variables > Actions**, secret `CRON_SECRET`) for the 15-minute workflow |

4. Click **Deploy**. When it finishes, open the `*.vercel.app` URL Vercel shows and confirm the home page loads.
5. **Project > Settings > Domains > Add**: `app.porchpickuplaundry.com`. Vercel shows the DNS record to add (a CNAME to `cname.vercel-dns.com`).

From now on every push to `main` deploys automatically. If the push needs a new migration, apply it first (`npx supabase db push --remote`), then push.

Scheduled work: `.github/workflows/scheduled-alerts.yml` calls `/api/cron/unaccepted-orders` every 15 minutes (unaccepted order alerts and the cancel with refund, the booking gate and waitlist emails, unpaid booking reminders and cancels, card retries, transfer and tip sweeps). GitHub turns a schedule off after 60 days without a commit to the repository; if that happens, re-enable it under **Actions**. `vercel.json` runs a daily keepalive so the Supabase project is not paused.

## 4. DNS

At the DNS provider for `porchpickuplaundry.com`, add:

| Type | Name / Host | Value |
|---|---|---|
| CNAME | `app` | `cname.vercel-dns.com` |
| TXT, MX | as shown by Resend in step 2.2 | as shown by Resend |

Do not change the existing records for the marketing site (GitHub Pages).

Check: after a few minutes, `https://app.porchpickuplaundry.com` loads with a valid certificate (Vercel issues it automatically).

## 5. First sign-in and smoke test

1. Open `https://app.porchpickuplaundry.com/admin/login`, enter an email from `settings.admin_emails`, and use the emailed link (it expires in 15 minutes).
2. On `/admin/settings`, check "Stripe mode on this server" says `test` (or `live` after launch).
3. Open `https://app.porchpickuplaundry.com/apply` in a private window and submit a test application with your own second email. Approve it on `/admin/applications`, then reject or suspend it on `/admin/concierges` when done.
4. Check `/admin` shows the stats and the launch status.

## 6. Point the marketing site form at the app

Done 2026-12-18 (merge commit 41f1dfb in the marketing repo). The form posts to `https://app.porchpickuplaundry.com/api/bookings` and falls back to Formspree only if the app cannot be reached. Since then the marketing site's pages are generated by `scripts/build-facts.mjs` in that repo from `GET /api/public-facts` (daily GitHub Action, IndexNow), and the form shows the waitlist while booking is not open. The steps below are kept for the record.

```bash
cd C:\Projects\porchpickuplaundry.com
git checkout main
git pull
git merge app-backend-form
git push
```

GitHub Pages republishes within a minute or two. Then submit one booking on https://porchpickuplaundry.com and confirm:
- the success message shows a "Check status" link,
- the order appears on `/admin/orders`,
- the confirmation email arrives.

To roll back, revert the merge commit on `main` and push; the form goes back to Formspree.

## 7. Booking gate (waitlist until enough Linen Concierges are ready)

Booking is open only while at least `launch_runner_threshold` (3, on `/admin/settings`) Linen Concierges are approved **and** have finished Stripe payout setup. Until then the booking form takes no payment and offers the waitlist, and admins are emailed for each sign-up. When the count is reached, booking opens by itself, everyone waitlisted in a served ZIP is emailed once, and admins are emailed; if it drops back, new bookings go back to the waitlist and admins are emailed. Paid orders nobody accepts are alerted (12 hours, or 6 PM the evening before) and canceled with a full refund 2 hours before the window. To make a real paid test booking while the waitlist shows, sign in as admin and use **Make a real paid test booking** on `/admin`.

## 8. Search engines

The marketing site carries `google52a8a4460b8acba3.html` at its root for Google Search Console (URL-prefix property `https://porchpickuplaundry.com/`). Never delete it. Submit `https://porchpickuplaundry.com/sitemap.xml` and `https://app.porchpickuplaundry.com/sitemap.xml` in Search Console, then in Bing Webmaster Tools use **Import from Google Search Console**.

## Production checklist

- [x] Supabase project created, migrations pushed, Auth URLs set
- [x] Resend domain verified, API key in Vercel
- [x] Stripe account created, Connect (Express) enabled, both webhook endpoints created, test payment and test transfer done (step 2b)
- [x] Stripe live mode: verification submitted, live key and both live webhook secrets in Vercel Production, `/admin/settings` shows `live`
- [x] Vercel project deployed with all environment variables, including `CRON_SECRET` (also a GitHub secret)
- [x] `app` CNAME added; HTTPS works
- [x] Admin sign-in works
- [x] Branch `app-backend-form` merged in the marketing repo
- [ ] One real paid booking on the live site (use `/admin/test-booking` while the waitlist shows)
- [ ] Attorney has reviewed `/legal/*.md`; `SHOW_DRAFT_BANNER` set to `false` in `src/app/(legal)/draft-banner.tsx`
- [ ] Google Search Console verified and both sitemaps submitted; Bing imported
