# DEFERRED

Operator actions the build could not do on its own. Each item names exactly what to do.

- [ ] Supabase: create cloud project named porchpickuplaundry, run `npx supabase link --project-ref <ref>` then `npx supabase db push`, paste URL, anon key and service role key into Vercel env vars
- [ ] Vercel: link GitHub repo DDApp2025/porchpickuplaundry-app, add env vars from .env.example
- [ ] DNS: add CNAME record for app.porchpickuplaundry.com pointing to cname.vercel-dns.com
- [ ] Resend: create account, add porchpickuplaundry.com as sending domain, paste API key into Vercel env vars
- [ ] Legal: have attorney review /legal/*.md files (fill the [BRACKETED] placeholders), then remove the "Draft terms, pending legal review" banner from /terms, /privacy, /runner-agreement and /liability by setting SHOW_DRAFT_BANNER = false in src/app/(legal)/draft-banner.tsx
- [ ] Insurance: get general liability quote for the platform operator entity
- [ ] Stripe: create the account, enable Connect with Express accounts, set branding, create the two webhook endpoints, put `STRIPE_SECRET_KEY`, `STRIPE_WEBHOOK_SECRET` and `STRIPE_CONNECT_WEBHOOK_SECRET` (test mode) in Vercel, and run one test payment and transfer (DEPLOYMENT.md step 2b)
- [ ] Stripe live mode: finish Stripe business verification, repeat the keys and webhooks in live mode, put the live values in Vercel Production, redeploy (DEPLOYMENT.md step 2b.10)
- [ ] Stripe tax forms: decide whether Stripe files 1099-NEC forms for Runners (Connect > Tax forms) and confirm with counsel
- [ ] Refunds and disputes: there is no refund button in the app; refund in the Stripe dashboard and, if the Runner was already paid, reverse the transfer there too (Connect > Transfers > Reverse). Note it on the order in /admin/orders
- [ ] Marketing site: after app.porchpickuplaundry.com is live, merge branch app-backend-form into main in DDApp2025/porchpickuplaundry.com (`git checkout main && git merge app-backend-form && git push`), then submit one test booking on porchpickuplaundry.com
- [ ] Runners: recruit and approve 3 Runners (launch gating); see RESUME_HERE.md step 7
- [x] Code: production blank-page issue after admin actions, fixed 2026-12-16 (see RUNLOG)
