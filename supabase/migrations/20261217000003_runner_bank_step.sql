-- Item 17 (Robert, 2026-12-17): make the "Add your bank account" step impossible to miss.
-- No bank details are stored here: routing numbers, account numbers and Social Security numbers go only to
-- Stripe's secure form. These columns only track what the Runner has been shown and sent.

-- 1. When the approved Runner first saw the "Get ready to earn" checklist. Until then, opening the Runner
--    portal goes to that screen first (only while the bank account is still missing).
alter table public.runners
  add column get_ready_seen_at timestamptz;

-- 2. Bank account reminder emails: one after 24 hours and one after 72 hours from approval, then no more.
--    bank_reminders_sent is claimed with a conditional update so each reminder goes out once.
alter table public.runners
  add column bank_reminders_sent smallint not null default 0 check (bank_reminders_sent between 0 and 2),
  add column bank_reminder_at timestamptz;
