# DEFERRED

Things still open that the build cannot finish on its own. Each item names exactly what to do. Updated 2026-12-21.

Done and removed from this list: Supabase cloud project, Vercel project and environment variables, the `app` DNS record, the Resend sending domain, the Stripe account with Connect, Stripe live mode (verification, live key, both live webhooks, Link turned off), the marketing form posting to the app, the booking gate and waitlist, channel tracking, and the search engine groundwork on the marketing site.

## Needs Robert

- [ ] Google Search Console: on the URL-prefix property `https://porchpickuplaundry.com/`, click **Verify** (the file `google52a8a4460b8acba3.html` is live at the site root; never delete it). Then under **Sitemaps** submit `https://porchpickuplaundry.com/sitemap.xml` and `https://app.porchpickuplaundry.com/sitemap.xml`
- [ ] Bing Webmaster Tools: sign in with the existing Microsoft account and choose **Import from Google Search Console**
- [ ] Free local listings, after the trade name is filed: Google Business Profile, Bing Places, Apple Business Connect, Yelp and Nextdoor. Use the same name, phone, website and description on all of them (written in the marketing repo's `SEO_NOTES.md`)
- [ ] Home page offers removed on 2026-12-20 because nothing in the app backs them: "From $12-$20 per bed set", "Weekly contracts and dedicated routes", "Flat weekly contracts", "Custom quote, dedicated route". Put back only if Robert says they are real (listed in the marketing repo's `SEO_NOTES.md`)
- [ ] One real paid booking on the live site while the waitlist shows: sign in as admin, `/admin` > **Make a real paid test booking**. Unless a Linen Concierge accepts it, it is canceled and refunded in full 2 hours before its pickup window
- [ ] Linen Concierges: recruit, approve and get 3 through Stripe payout setup. Booking opens by itself at 3 (`launch_runner_threshold` on `/admin/settings`); today 0 are ready
- [ ] Legal: have an attorney review `legal/*.md` (fill the remaining `[BRACKETED]` placeholders, resolve each `[CONFIRM WITH COUNSEL: ...]`), then set `SHOW_DRAFT_BANNER = false` in `src/app/(legal)/draft-banner.tsx`
- [ ] Spanish: a native speaker reviews the Spanish text of the app (`src/i18n/messages/es.ts`, Spanish emails) and the marketing site's Spanish pages
- [ ] Insurance: get a general liability quote for the platform operator entity
- [ ] Stripe tax forms: decide whether Stripe files 1099-NEC forms for Linen Concierges (Connect > Tax forms) and confirm with counsel

## Operations notes

- [ ] Refunds and disputes: the app refunds cancellations, no shows and unaccepted orders automatically. Any other refund (for example a complaint after delivery) has no button in the app: refund in the Stripe dashboard and, if the Linen Concierge was already paid, reverse the transfer there too (Connect > Transfers > Reverse). Note it on the order in `/admin/orders`
- [ ] Card disputes (chargebacks): the app does not watch for `charge.dispute.created`; Stripe emails you about disputes. Decide whether to reverse the Linen Concierge's transfer (contractor agreement 6.9) and handle it in the Stripe dashboard
- [ ] If Stripe refuses an automatic refund for an unaccepted order, the order is still canceled and the admin email says to refund it by hand in Stripe
- [ ] The 15-minute GitHub Actions schedule (`.github/workflows/scheduled-alerts.yml`) is turned off by GitHub after 60 days without a commit to this repository. Re-enable it under **Actions** if that happens
- [ ] Customer links carry an access code keyed with `SUPABASE_SERVICE_ROLE_KEY`. Rotating that key turns off every customer and tip receipt link already emailed

## Cleanup

- [ ] Test data in the live database: the test orders from 2026-12-18 (2 completed, 1 picked up) and the test Linen Concierge. Mark or remove them before real numbers matter on `/admin` and `/admin/sources`
- [ ] The test Linen Concierge's Stripe payout setup was cleared for live mode on 2026-12-19. To use it again it must redo payout setup in live mode
- [ ] Database cleanup: `runners.service_zips` and the `current_runner_zips()` function are no longer used (Linen Concierges choose a travel distance from their home ZIP, `runners.travel_miles`). Remove them in a later migration once the distance feature has run for a while
- [ ] ZIP 89158 is in the service area but has no Census center point (it is not a ZIP Code Tabulation Area), so its pickups show to every Linen Concierge as "Outside your usual area · distance unknown" and alert everyone. Add a center point in `src/lib/zip-centers.ts` if it should be matched by distance

## Development machine

- [ ] Vitest unit tests cannot run on Robert's Windows machine (Windows Application Control blocks them). They run in CI (`.github/workflows/ci.yml`); run them there or on another machine before relying on a unit test change
