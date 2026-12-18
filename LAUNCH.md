# Launch checklist

Tracks `LAUNCH_PLAN.md`. Updated 2026-12-17.

## Part A: Fix the gaps in the code

- [x] Section 11, new pricing (Robert, 2026-12-17 5:17 PM): $17.99 per bag, 2-bag minimum $35.98, Rush is double the regular price ($71.96 for 2 bags), Linen Concierge 90 percent, platform 10 percent, specialty items unchanged. Settings, pages, emails, Linen Concierge ad, admin settings, legal drafts, marketing site (app-backend-form) and docs. Orders store the prices and percents they were booked at. Database update: `20261217000010_new_pricing.sql`. The older lines below that mention 14, 86, 25 percent Rush or $60.20 are history.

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
- [x] Database update 2 done by Robert: `20261217000003_runner_bank_step.sql` is on the cloud database (all 10 migrations applied).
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
- [x] Robert signed in at /admin/login (emails arrive). A sign-in now lasts 30 days on a device.

## Part C: Stripe (test mode)

- [x] Separate Porch Pickup Laundry Stripe account and sandbox under Robert's login
- [x] Connect: Express, separate charges and transfers, Stripe-hosted signup, platform pays fees and covers losses (Robert approved the agreement and responsibilities)
- [x] Cards and ACH Direct Debit on (the app is now card only, so customers no longer see ACH; see `docs/UPFRONT_PAYMENTS.md`); branding (logo, navy, gold) on Checkout and Linen Concierge signup
- [x] Two webhooks to https://app.porchpickuplaundry.com/api/stripe/webhook; test keys in Vercel Production and Preview; a signed test event delivered with 200
- [ ] Public business details and 1099 settings: at go-live (they need account activation)

## Part D: One full test order (in progress)

- [x] Test Linen Concierge applied, approved by Robert, bank account added with Stripe test data
- [x] Fixed: the Available list refresh failed (route path left behind by the rename)
- [x] Rush test booking made (order 578167D6, customer info+testcustomer@nraai.com)
- [ ] Waiting on Robert: set "Linen Concierges needed to launch" to 1 in /admin/settings for the test (it holds bookings until 3 are ready), and set it back to 3 afterward
- [ ] With upfront card payments: booking payment and receipt page, accept, picked up with a specialty item (automatic extra charge and receipt), a declined extra charge and the Pay link, a cancel refund, delivered and 90 percent payout, reply-to check, clean up test data

## Part E: Go live

- [ ] Stripe activation: use Stripe's option to copy the business details from Robert's existing Stripe account; ask Robert only for what it cannot copy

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
  - Upfront card payments, added 2026-12-17, with the new pricing of 2026-12-17 5:17 PM (price $17.99 per bag, 2-bag minimum $35.98, Rush is double the regular price so the Rush minimum is $71.96, Linen Concierge 90 percent and platform 10 percent, no under-2-bags fee), each marked [ATTORNEY REVIEW]:
  - Terms of Service 1: the ZIP is checked before payment; outside the service area no booking is taken and nothing is charged; the customer may leave email and ZIP for when we expand
  - Terms of Service 2.2: booking confirmed only after the booking payment succeeds
  - Terms of Service 3.1 and 3.2: new prices, fewer than 2 bags billed as the 2-bag minimum, specialty items and Rush, the price never goes down
  - Terms of Service 4.1 to 4.6 (replaces old 4.1 to 4.3): authorization to charge the card at booking (one reminder after 1 hour, unpaid bookings canceled after 24 hours), to save the card with Stripe, and to charge the saved card automatically at pickup for extra bags or specialty items; card payments only; a receipt after each charge; if the extra charge fails, the Linen Concierge still takes the laundry, we email a Pay link, retry the saved card once a day for 3 days with an email each time, the customer must pay within [PAYMENT TERMS] and cannot book again until it is paid. Look most closely at the automatic charge authorization in 4.3
  - Terms of Service 5.1 to 5.6 (replaces old 5.1 to 5.3): full refund before a Linen Concierge accepts; after acceptance and before pickup, refund minus the $10 late cancel fee; no refund after pickup; no show keeps $10 and refunds the rest; our cancels follow the same rules; refunds per 9.2
  - Terms of Service 9.2: refunds to the card paid with, newest charge first; 10.1: card only wording; 11.1 and 12.1: receipts added to electronic notices and transactional emails
  - Contractor agreement 6.1: 90 percent to the Linen Concierge, 10 percent platform fee (the platform pays card fees), $17.99 per bag, fewer than 2 bags billed as the 2-bag minimum, Rush is double the regular price, each order keeps the prices it was booked at, under-minimum delivery fee removed
  - Contractor agreement 6.2: the $10 late cancel or no show fee is kept from the customer's booking payment
  - Contractor agreement 6.4: at delivery the Linen Concierge is paid 90 percent of the amount collected so far, and the rest when the customer pays a declined balance
  - Contractor agreement 6.5: customers pay by card only, charged at booking and automatically at pickup; if the extra charge is declined the Linen Concierge still takes the bags
  - Privacy Policy 1: Stripe saves the customer's card; what Stripe shares with us (customer and card identifiers, brand, last 4, receipt link); Privacy Policy 3: Stripe listed for card payments and saved cards, not bank accounts
  - Privacy Policy 1 and 2: expansion email list (email and ZIP of people outside the service area, used only to tell them when we serve their area, removed on request). Question for the attorney: whether the "we now serve your area" email is a commercial message under CAN-SPAM (Privacy Policy 8 and Terms 12.2 say we send no marketing emails), and how long to keep the list
  - Decided by Robert 2026-12-17 and now in the drafts: outside the service area nothing is charged (no booking, email list instead), and when the extra charge at pickup fails the Linen Concierge still takes the bags, the card is retried daily for 3 days, and the customer cannot book again until the balance is paid
  - Questions for the attorney the drafts leave open: partial refunds and what happens with no later payouts (6.9); whether withdrawing electronic consent may end the ability to accept orders (14.4); whether the application checkbox is enough E-SIGN consent or a separate checkbox is needed; separate IRS consent for electronic 1099s (Stripe collects it); Nevada 603A small-business exemption and opt-out deadline; whether the account-security and fraud clauses affect contractor status
  - Filled in 2026-12-17 from Robert: mailing address 6415 S. Ft. Apache Rd, Suite 185, Las Vegas, NV 89148 (legal pages and every email footer), contact email info@nraai.com, paper copies free of charge, no phone shown (the [PHONE] placeholders in the terms and liability disclaimer were removed)
  - Privacy Policy 7: Cookies and browser storage
  - Privacy Policy 8: Emails and text messages
  - Privacy Policy 9: Nevada privacy notice and your rights (NRS Chapter 603A; opt out of sale)
  - Privacy Policy 10: Children, new paragraph (customers must be 18 or older)
  - Privacy Policy: old sections 7 and 8 are now 10 and 11
- See `LAUNCH_PLAN.md` Part F for the rest.
