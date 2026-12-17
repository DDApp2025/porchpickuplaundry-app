# Deployment runbook

Exact steps to put the marketplace live at `https://app.porchpickuplaundry.com`. Do them in order. Each step says what to click or run and how to check it worked.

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

Customers pay by card or US bank account (ACH) through Stripe Checkout. Linen Concierges are paid through Stripe Connect with Express accounts: the platform transfers each order's 86 percent to the Linen Concierge's Stripe account, and Stripe pays it out to their bank. Build and test everything in **test mode** first (the toggle at the top right of the Stripe dashboard).

1. **Create the account** at https://dashboard.stripe.com/register with the business email. Complete **Settings > Business** (legal business name, EIN or SSN, address, bank account for the platform's own payouts). Live mode stays locked until this is done; test mode works right away.
2. **Enable Connect**: open **Connect** in the left menu, press **Get started**, choose **Marketplace** (you collect payments and pay out to sellers), and choose **Express** accounts for the people you pay. When asked who pays Stripe fees and who is responsible for losses, choose the platform (Porch Pickup Laundry). Fill in the platform profile Stripe asks for (what Linen Concierges do, that customers pay the platform).
3. **Connect settings > Onboarding options**: country United States. **Connect settings > Payouts**: leave the default payout schedule (daily automatic) or choose one; Linen Concierges can see it in their Express dashboard. Under **Tax reporting** (Connect > Tax forms), turn on 1099 reporting for Express accounts if you want Stripe to file and deliver 1099-NEC forms.
4. **Branding** (**Settings > Business > Branding** and **Connect settings > Branding**): upload the Porch Pickup Laundry logo and icon, brand color `#1a2744` (navy) and accent `#b8942a` (gold). Checkout, receipts and the Linen Concierge onboarding pages use them. Under **Settings > Business > Public details** set the statement descriptor (for example `PORCHPICKUPLAUNDRY`), the support email and phone, and the website `https://porchpickuplaundry.com`.
5. **Emails** (**Settings > Business > Customer emails**): turn on "Successful payments" so customers get a Stripe receipt.
5b. **Payment methods** (**Settings > Payment methods**, in test mode and again in live mode): make sure **Cards** is on and turn on **ACH Direct Debit** (US bank accounts). The app asks Checkout for exactly these two, but Stripe only shows a method that is also turned on here, so if ACH is off customers simply see card only. A bank payment takes a few business days to clear: the order page shows "Your bank payment is on its way" until Stripe confirms it, and the Linen Concierge's 86 percent is sent only after it clears. If it fails, the customer is emailed to pay again. ACH has its own Stripe fee (see https://stripe.com/pricing); the platform absorbs it like card fees.
6. **API keys** (**Developers > API keys**): copy the test **Secret key** (`sk_test_...`). Later, in live mode, copy the live secret key (`sk_live_...`). Never paste a secret key anywhere except Vercel.
7. **Webhooks** (**Developers > Webhooks**, or **Workbench > Webhooks**), in test mode first. Create two endpoints with the same URL:
   - Endpoint 1, events from **Your account**: URL `https://app.porchpickuplaundry.com/api/stripe/webhook`, events `checkout.session.completed`, `checkout.session.async_payment_succeeded` and `checkout.session.async_payment_failed` (the last two are bank payments clearing or failing). Open it and reveal the **Signing secret** (`whsec_...`): this is `STRIPE_WEBHOOK_SECRET`.
   - Endpoint 2, events from **Connected accounts**: same URL, event `account.updated`. Its signing secret is `STRIPE_CONNECT_WEBHOOK_SECRET`.
   Repeat both in live mode when you go live; live endpoints have their own signing secrets.
8. Put the keys in Vercel (step 3): `STRIPE_SECRET_KEY`, `STRIPE_WEBHOOK_SECRET`, `STRIPE_CONNECT_WEBHOOK_SECRET`. Use the test values for Preview and, until you launch, for Production too. Do not set `STRIPE_MOCK` in Vercel.
9. **Test in test mode** after the deploy: approve a test Linen Concierge, sign in as that Linen Concierge, press **Set up payouts with Stripe** on the profile and use Stripe's test data (phone `000 000 0000`, SMS code `000000`, SSN `000-00-0000`, routing `110000000`, account `000123456789`). Book a test order, accept it, mark it picked up, open the Pay link from the email and pay with card `4242 4242 4242 4242` (any future date, any CVC). Check `/admin/invoices` shows it paid. Then book a second test order and pay by **US bank account** using Stripe's test bank (the test account numbers for success and failure are listed at https://docs.stripe.com/payments/ach-direct-debit/accept-a-payment under Test your integration); in test mode the payment clears within minutes, and `/admin/invoices` should show "Bank payment clearing" first and then Paid. Mark the order delivered and check `/admin/payouts` shows the transfer as Transferred. In Stripe, **Payments** shows the charge and **Connect > Transfers** shows the transfer.
10. **Go live**: switch the dashboard to live mode, repeat steps 6 and 7 with live values, replace the three Stripe variables in Vercel Production with the live ones, and redeploy. Real Linen Concierges then onboard again in live mode (test accounts do not carry over).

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

4. Click **Deploy**. When it finishes, open the `*.vercel.app` URL Vercel shows and confirm the home page loads.
5. **Project > Settings > Domains > Add**: `app.porchpickuplaundry.com`. Vercel shows the DNS record to add (a CNAME to `cname.vercel-dns.com`).

From now on every push to `main` deploys automatically.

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

The form change is ready on branch `app-backend-form` of `DDApp2025/porchpickuplaundry.com` (adds an Email field, posts to `https://app.porchpickuplaundry.com/api/bookings`, and falls back to Formspree if the app cannot be reached).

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

## 7. Launch gating

New bookings wait as "Waiting for Linen Concierges" until 3 Linen Concierges are approved **and** have finished Stripe payout setup. When the third such Linen Concierge is ready, the admin home shows **LAUNCH READY**, waiting orders open to Linen Concierges automatically, and Linen Concierges serving those ZIP codes get an email.

## Production checklist

- [ ] Supabase project created, migrations pushed, Auth URLs set
- [ ] Resend domain verified, API key in Vercel
- [ ] Stripe account created, Connect (Express) enabled, branding set, both webhook endpoints created, test payment and test transfer done (step 2b)
- [ ] Vercel project deployed with all environment variables
- [ ] `app` CNAME added; HTTPS works
- [ ] Admin sign-in works; `/admin/settings` shows the expected Stripe mode
- [ ] Attorney has reviewed `/legal/*.md`; `SHOW_DRAFT_BANNER` set to `false` in `src/app/(legal)/draft-banner.tsx`
- [ ] Branch `app-backend-form` merged in the marketing repo; one live test booking done
