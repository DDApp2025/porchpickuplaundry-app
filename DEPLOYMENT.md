# Deployment runbook

Exact steps to put the marketplace live at `https://app.porchpickuplaundry.com`. Do them in order. Each step says what to click or run and how to check it worked.

Accounts needed: Supabase, Vercel, Resend (all free tiers are enough to start), and access to the DNS for `porchpickuplaundry.com`.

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
5. **Table Editor > settings**: confirm `admin_emails`, `payment_zelle` and `payment_venmo` hold the values you want (you can also change them later on `/admin/settings`).

The app sends its own sign-in emails through Resend, so Supabase's built-in email templates are not used.

## 2. Resend (email)

1. Create an account at https://resend.com.
2. **Domains > Add domain**: `porchpickuplaundry.com`. Resend shows DNS records (SPF and DKIM as TXT records, and an MX record for the bounce subdomain). Add each one exactly as shown at your DNS provider (step 4 below can be done at the same time).
3. Wait until the domain shows **Verified**.
4. **API Keys > Create API key** with "Sending access". Copy it.

Until the domain is verified, Resend refuses to send from `notifications@porchpickuplaundry.com`. Every attempt is still recorded in the `email_log` table with status `failed`.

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
2. On `/admin/settings`, set the real Zelle email and Venmo handle customers should pay.
3. Open `https://app.porchpickuplaundry.com/apply` in a private window and submit a test application with your own second email. Approve it on `/admin/applications`, then reject or suspend it on `/admin/runners` when done.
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

New bookings wait as "Waiting for Runners" until 3 Runners are approved. When the third is approved, the admin home shows **LAUNCH READY**, waiting orders open to Runners automatically, and Runners serving those ZIP codes get an email.

## Production checklist

- [ ] Supabase project created, migrations pushed, Auth URLs set
- [ ] Resend domain verified, API key in Vercel
- [ ] Vercel project deployed with all environment variables
- [ ] `app` CNAME added; HTTPS works
- [ ] Admin sign-in works; Zelle and Venmo handles updated
- [ ] Attorney has reviewed `/legal/*.md`; `SHOW_DRAFT_BANNER` set to `false` in `src/app/(legal)/draft-banner.tsx`
- [ ] Branch `app-backend-form` merged in the marketing repo; one live test booking done
