# Launch checklist

Tracks `LAUNCH_PLAN.md`. Updated 2026-12-17.

## Part A: Fix the gaps in the code

- [x] Runner home page with the plan's copy; same pitch, shorter, on /apply. Numbers come from settings.
- [x] Reply-to info@nraai.com on every email
- [x] Admin alerts: new application, new booking, order not accepted for 2 hours
- [x] Rush service (+25 percent) on booking, shown to Runners before they accept, in the total, invoice and Runner share
- [x] Specialty items at pickup (comforter, dog bed, large blanket), prices on /admin/settings
- [x] Email instead of text in all app wording
- [x] Daily Vercel job that keeps the database awake (plus a 15 minute GitHub schedule for the 2 hour alert)
- [x] Phone placeholder: only example text in the application form, never shown as a contact number
- [x] Website (branch app-backend-form only): Become a Runner menu, footer and section; Rush option; no fake phone; no recurring claim
- [x] Tests: em-dash, lint, typecheck, 86 unit, 30 end-to-end
- [x] Committed and pushed both repos
- [ ] **Waiting on Robert:** database update. Run in plain PowerShell, press the left arrow to choose Yes, press Enter:
      `cd C:\Projects\porchpickuplaundry-app; npx supabase db push --remote`
      It should list 1 item: `20261217000002_rush_specialty_alerts.sql`.
- [ ] **Waiting on Robert:** Runner share. The plan says 86 percent, the task and the live setting say 89 percent. If 86 is right, set Platform fee percent to 14 on /admin/settings; the app pages follow. The website's Runner section and the legal drafts then need editing.
- [ ] Confirm the new home page is live at https://app.porchpickuplaundry.com

## Parts B to F

Not started. See `LAUNCH_PLAN.md`.
