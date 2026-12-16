# DEFERRED

Operator actions the build could not do on its own. Each item names exactly what to do.

- [ ] Supabase: create cloud project named porchpickuplaundry, run `npx supabase link --project-ref <ref>` then `npx supabase db push`, paste URL, anon key and service role key into Vercel env vars
- [ ] Vercel: link GitHub repo DDApp2025/porchpickuplaundry-app, add env vars from .env.example
- [ ] DNS: add CNAME record for app.porchpickuplaundry.com pointing to cname.vercel-dns.com
- [ ] Resend: create account, add porchpickuplaundry.com as sending domain, paste API key into Vercel env vars
- [ ] Legal: have attorney review /legal/*.md files (fill the [BRACKETED] placeholders), then remove the "Draft terms, pending legal review" banner from /terms, /privacy, /runner-agreement and /liability by setting SHOW_DRAFT_BANNER = false in src/app/(legal)/draft-banner.tsx
- [ ] Insurance: get general liability quote for the platform operator entity
- [ ] W-9: collect and upload W-9 for each approved Runner
- [ ] Marketing site: after app.porchpickuplaundry.com is live, merge branch app-backend-form into main in DDApp2025/porchpickuplaundry.com (`git checkout main && git merge app-backend-form && git push`), then submit one test booking on porchpickuplaundry.com
- [ ] Payment handles: replace placeholder Zelle (payments@porchpickuplaundry.com) and Venmo (@PorchPickupLaundry) on /admin/settings
- [ ] Runners: recruit and approve 3 Runners (launch gating); see RESUME_HERE.md step 7
- [ ] Code: fix the production blank-page issue after admin actions before real admin use (RESUME_HERE.md, Known issues 1)
