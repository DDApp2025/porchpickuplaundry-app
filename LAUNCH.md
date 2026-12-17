# Launch checklist

Tracks `LAUNCH_PLAN.md`. Updated 2026-12-17.

## Part A: Fix the gaps in the code

- [x] Item 0: platform keeps 14 percent, Linen Concierge gets 86, in the live setting, the default for a new database, every page, email, test and doc
- [x] Item 14: Rush means same day (morning pickup, back by 8 PM; book by 8 PM the evening before; late Rush flagged and emailed to admins)
- [x] Item 15: fixed specialty prices on the website ($30, $20, $15), live
- [x] Linen Concierge home page with the plan's copy; same pitch, shorter, on /apply. Numbers come from settings.
- [x] Reply-to info@nraai.com on every email
- [x] Admin alerts: new application, new booking, order not accepted for 2 hours
- [x] Rush service (+25 percent) on booking, shown to Linen Concierges before they accept, in the total, invoice and Linen Concierge share
- [x] Specialty items at pickup (comforter, dog bed, large blanket), prices on /admin/settings
- [x] Email instead of text in all app wording
- [x] Daily Vercel job that keeps the database awake (plus a 15 minute GitHub schedule for the 2 hour alert)
- [x] Phone placeholder: only example text in the application form, never shown as a contact number
- [x] Website (branch app-backend-form only): Become a Linen Concierge menu, footer and section; Rush option; no fake phone; no recurring claim
- [x] Tests: em-dash, lint, typecheck, 86 unit, 30 end-to-end (rerun after the 14 percent change)
- [x] Committed and pushed both repos
- [x] Database update 1 done by Robert: `20261217000002_rush_specialty_alerts.sql` is on the cloud database (Rush, specialty items, alerts, 14 percent fee, Rush late alert, language columns).
- [ ] **Waiting on Robert:** database update 2. Run in plain PowerShell, press the left arrow to choose Yes, press Enter:
      `cd C:\Projects\porchpickuplaundry-app; npx supabase db push --remote`
      It should list 1 item: `20261217000003_runner_bank_step.sql` (item 17: checklist seen, bank account reminders).
- [x] Linen Concierge share is 86 percent: the live setting is already 14 percent platform fee. The app computes every number from it; the website section, contractor agreement draft and README now say 86.
- [x] New home page live at https://app.porchpickuplaundry.com (shows $60.20 and 86%)
- [x] Become a Linen Concierge menu link, footer link and section published early to the live site https://porchpickuplaundry.com (Robert's request)
- [x] Item 13: English and Spanish with an English | Español switch in the top bar, live on both sites; emails in each person's language; Stripe Checkout in Spanish; legal pages translated (English governs)
- [x] Item 16: Linen Concierges read "your bank account", never "Stripe account", in English and Spanish: Linen Concierge ad on / and /apply, application form, Linen Concierge portal, profile, earnings, approval email, and the website Linen Concierge section. The setup step is "Add your bank account"; status reads "Bank account added" or "Bank account needed". Stripe is named once, in small print on the profile page. Admin pages keep Stripe. The contractor agreement still names Stripe (see attorney review).
- [x] Item 18: "Runner" is now "Linen Concierge" (plural "Linen Concierges") everywhere people read it, in English and Spanish, on both sites: pages, portal, emails (badge CONCIERGE), admin labels, titles, legal drafts and docs. Paths moved to /concierge/..., /concierge-agreement and /admin/concierges, with permanent redirects from the old /runner paths. Database and code names stay. Spanish keeps the name in English and explains it at first mention. A test fails if "Runner" appears in either translation file.
- [x] Item 19: the website has a slim navy bar at the very top of every screen size, "Earn from home. Become a Linen Concierge ->", plus the desktop menu item, the first item in the phone menu, the section above the footer and the footer link. Live on porchpickuplaundry.com. The app header has the matching "Need laundry picked up? Book a pickup at porchpickuplaundry.com" bar on public pages.
- [x] Item 17: the "Add your bank account" step cannot be missed, in English and Spanish. First sign-in after approval opens "Get ready to earn" (1. Application approved, checked; 2. Add your bank account, one large button). A banner on every Linen Concierge page until it is done ("Finish adding your bank account" if they stopped partway); Accept is replaced by "Add your bank account to accept"; what to have ready is listed; the approval email leads with the bank step; after the form the portal says "Bank account added. You can now accept orders."; reminder emails at 24 and 72 hours; /admin/concierges shows and filters Bank account needed or added; /apply lists "A bank account or debit card to get paid". Bank details go only to Stripe's form.

## Part B: Email key

- [x] RESEND_API_KEY set in Vercel (Production and Preview) and production redeployed
- [ ] **Waiting on Robert:** sign in once at https://app.porchpickuplaundry.com/admin/login with rsmith@spiregroupinc.com to prove emails arrive

## Parts C to E

Not started. See `LAUNCH_PLAN.md`.

## Part F: Things that are not code

- [ ] A native Spanish speaker should read the Spanish pages and emails before launch (including the role name: "Linen Concierge" stays in English, explained the first time it appears, for example "Linen Concierge (la persona de su zona que recoge, lava, dobla y le devuelve su ropa)", and "Hágase Linen Concierge" on the website)
- [ ] If you change specialty prices in admin settings, tell Claude Code to update the website to match.
- [ ] Attorney review of the legal drafts (including the Spanish translations, which say the English version governs, and the Spanish wording for "not an employee"; the contractor agreement sections 2.4 and 6.3 to 6.7 still name Stripe and "your Stripe account", which is accurate for a contract, so the attorney decides whether to keep that or say "your bank account")
  - Look most closely at: refund and chargeback recovery (contractor agreement section 6.9), electronic consent (contractor agreement section 14 and terms section 11), and the arbitration clause (contractor agreement section 16.2)
  - New clauses added 2026-12-17, each marked [ATTORNEY REVIEW] or [ATTORNEY REVIEW: PRIORITY]. English section numbers are listed; the Spanish files mirror them section for section.
  - Contractor agreement 6.8: Stripe's terms and your information (accept the Stripe Connected Account Agreement, information shared with Stripe, Stripe holds bank and tax details)
  - Contractor agreement 6.9: Refunds and chargebacks (recovery from later payouts, limited to what was paid for that order; email notice; dispute under 6.7) (PRIORITY)
  - Contractor agreement 10: Customer information
  - Contractor agreement 11: Account security
  - Contractor agreement 12: Fraud and misuse
  - Contractor agreement 13: Background checks (none now; future only with FCRA disclosures and separate written consent)
  - Contractor agreement 14: Electronic signatures and documents (E-SIGN Act, NRS Chapter 719, 1099s, paper copies, withdrawing consent) (PRIORITY)
  - Contractor agreement 15.3: cross-reference added so payouts held under 12.2 stay held until the investigation ends
  - Contractor agreement 16.2: dispute resolution, still a placeholder; arbitration or court venue not yet drafted (PRIORITY)
  - Contractor agreement: old sections 10 and 11 are now 15 and 16
  - Terms of Service 8: new paragraph on account security
  - Terms of Service 9: Refunds and payment disputes (PRIORITY)
  - Terms of Service 10: Fraud and misuse (including chargeback abuse)
  - Terms of Service 11: Electronic signatures and notices (PRIORITY)
  - Terms of Service 12: Emails, not text messages (CAN-SPAM; mailing address 6415 S. Ft. Apache Rd, Suite 185, Las Vegas, NV 89148)
  - Terms of Service 13: Accessibility (WCAG 2.1 AA)
  - Terms of Service 14: Age (18 or older to book)
  - Terms of Service 17: dispute resolution, still a placeholder (PRIORITY)
  - Terms of Service: old sections 9, 10 and 11 are now 15, 16 and 17
  - Privacy Policy 1: cookie sentence now points to Section 7
  - Privacy Policy 3: two new paragraphs (what the assigned Linen Concierge sees and may do with it; what we give Stripe for payouts)
  - Privacy Policy 3: first bullet corrected to match the app. Before accepting, Linen Concierges see only ZIP and area, date and window, estimated bags and Rush; name, phone and street only after they accept
  - Questions for the attorney the drafts leave open: partial refunds and what happens with no later payouts (6.9); whether withdrawing electronic consent may end the ability to accept orders (14.4); whether the application checkbox is enough E-SIGN consent or a separate checkbox is needed; separate IRS consent for electronic 1099s (Stripe collects it); Nevada 603A small-business exemption and opt-out deadline; whether the account-security and fraud clauses affect contractor status
  - Filled in 2026-12-17 from Robert: mailing address 6415 S. Ft. Apache Rd, Suite 185, Las Vegas, NV 89148 (legal pages and every email footer), contact email info@nraai.com, paper copies free of charge, no phone shown (the [PHONE] placeholders in the terms and liability disclaimer were removed)
  - Privacy Policy 7: Cookies and browser storage
  - Privacy Policy 8: Emails and text messages
  - Privacy Policy 9: Nevada privacy notice and your rights (NRS Chapter 603A; opt out of sale)
  - Privacy Policy 10: Children, new paragraph (customers must be 18 or older)
  - Privacy Policy: old sections 7 and 8 are now 10 and 11
- See `LAUNCH_PLAN.md` Part F for the rest.
