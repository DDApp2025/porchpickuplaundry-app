# DEFERRED

Operator actions the build could not do on its own. Each item names exactly what to do.

- [ ] Supabase: create cloud project named porchpickuplaundry, run `npx supabase link --project-ref <ref>` then `npx supabase db push`, paste URL, anon key and service role key into Vercel env vars
- [ ] Vercel: link GitHub repo DDApp2025/porchpickuplaundry-app, add env vars from .env.example
- [ ] DNS: add CNAME record for app.porchpickuplaundry.com pointing to cname.vercel-dns.com
- [ ] Resend: create account, add porchpickuplaundry.com as sending domain, paste API key into Vercel env vars
- [ ] Legal: have attorney review /legal/*.md files (fill the [BRACKETED] placeholders), then remove the "Draft terms, pending legal review" banner from /terms, /privacy, /concierge-agreement and /liability by setting SHOW_DRAFT_BANNER = false in src/app/(legal)/draft-banner.tsx
- [ ] Insurance: get general liability quote for the platform operator entity
- [ ] Stripe: create the account, enable Connect with Express accounts, set branding, make sure Cards is on under Settings > Payment methods (the app is card only), create the two webhook endpoints, put `STRIPE_SECRET_KEY`, `STRIPE_WEBHOOK_SECRET` and `STRIPE_CONNECT_WEBHOOK_SECRET` (test mode) in Vercel, and run a test booking payment, an extra charge at pickup, a declined extra charge, a cancel refund and a transfer (DEPLOYMENT.md step 2b)
- [ ] Stripe live mode: finish Stripe business verification, repeat the keys and webhooks in live mode, put the live values in Vercel Production, redeploy (DEPLOYMENT.md step 2b.10)
- [ ] Stripe tax forms: decide whether Stripe files 1099-NEC forms for Linen Concierges (Connect > Tax forms) and confirm with counsel
- [ ] Refunds and disputes: the app refunds cancellations and no shows automatically (full before a Linen Concierge accepts, all but the $10 late cancel fee after that). Any other refund (for example a complaint after delivery) has no button in the app: refund in the Stripe dashboard and, if the Linen Concierge was already paid, reverse the transfer there too (Connect > Transfers > Reverse). Note it on the order in /admin/orders
- [ ] Card disputes (chargebacks): a customer can dispute a card charge with their card issuer, possibly after the Linen Concierge was paid. The app does not watch for this (no `charge.dispute.created` handling); Stripe emails you about disputes. Decide whether to reverse the Linen Concierge's transfer in that case (contractor agreement 6.9), and handle it in the Stripe dashboard. Customers can no longer pay by bank account, so ACH returns only apply to bank payments made before the app went card only
- [ ] Marketing site: after app.porchpickuplaundry.com is live, merge branch app-backend-form into main in DDApp2025/porchpickuplaundry.com (`git checkout main && git merge app-backend-form && git push`), then submit one test booking on porchpickuplaundry.com
- [ ] Linen Concierges: recruit and approve 3 Linen Concierges (launch gating); see RESUME_HERE.md step 7
- [x] Code: production blank-page issue after admin actions, fixed 2026-12-16 (see RUNLOG)
- [ ] Database cleanup: `runners.service_zips` and the `current_runner_zips()` function are no longer used (2026-12-17: Linen Concierges now choose a travel distance from their home ZIP, `runners.travel_miles`). They were kept so no data was dropped. Remove them in a later database update once the distance feature has run for a while
- [ ] ZIP 89158 is in the service area but has no Census center point (it is not a ZIP Code Tabulation Area), so its pickups show to every Linen Concierge as "Outside your usual area · distance unknown" and alert everyone. Add a center point for it in `src/lib/zip-centers.ts` if it should be matched by distance
