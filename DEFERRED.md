# DEFERRED

Operator actions the build could not do on its own. Each item names exactly what to do.

- [ ] Supabase: create cloud project named porchpickuplaundry, run `npx supabase link --project-ref <ref>` then `npx supabase db push`, paste URL, anon key and service role key into Vercel env vars
- [ ] Vercel: link GitHub repo DDApp2025/porchpickuplaundry-app, add env vars from .env.example
- [ ] DNS: add CNAME record for app.porchpickuplaundry.com pointing to cname.vercel-dns.com
- [ ] Resend: create account, add porchpickuplaundry.com as sending domain, paste API key into Vercel env vars
- [ ] Legal: have attorney review /legal/*.md files and remove "pending legal review" banner from app/{terms,privacy,runner-agreement}/page.tsx
- [ ] Insurance: get general liability quote for the platform operator entity
- [ ] W-9: collect and upload W-9 for each approved Runner
