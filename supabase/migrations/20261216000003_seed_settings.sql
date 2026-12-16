-- Porch Pickup Laundry marketplace: default settings
-- Service area ZIPs: 57 standard residential ZIPs for Las Vegas, Henderson, Summerlin and
-- North Las Vegas, verified against zip-codes.com Clark County data on 2026-12-16.
-- P.O. Box, business-only and outlying rural ZIPs (89124 Mt Charleston, 89161 Mountain Springs) are excluded.
-- Admins can edit every value on /admin/settings.

insert into public.settings (key, value) values
  ('platform_fee_pct', '11'::jsonb),
  ('per_bag_cents', '3500'::jsonb),
  ('min_bags', '2'::jsonb),
  ('under_minimum_fee_cents', '1000'::jsonb),
  ('late_cancel_fee_cents', '1000'::jsonb),
  ('late_cancel_runner_cents', '700'::jsonb),
  ('launch_runner_threshold', '3'::jsonb),
  ('service_area_zips', '[
    "89002","89011","89012","89014","89015","89030","89031","89032","89044","89052",
    "89074","89081","89084","89085","89086","89101","89102","89103","89104","89106",
    "89107","89108","89109","89110","89113","89115","89117","89118","89119","89120",
    "89121","89122","89123","89128","89129","89130","89131","89134","89135","89138",
    "89139","89141","89142","89143","89144","89145","89146","89147","89148","89149",
    "89156","89158","89166","89169","89178","89179","89183"
  ]'::jsonb),
  ('admin_emails', '["robert@spiregroup.com","info@nraai.com","robert@porchpickuplaundry.com"]'::jsonb),
  ('payment_zelle', '"payments@porchpickuplaundry.com"'::jsonb),
  ('payment_venmo', '"@PorchPickupLaundry"'::jsonb),
  ('launch_ready', 'false'::jsonb)
on conflict (key) do nothing;
