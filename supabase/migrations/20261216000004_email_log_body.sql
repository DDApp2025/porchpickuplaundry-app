-- Keep the plain-text body of emails that were logged instead of sent (local development and tests,
-- when RESEND_API_KEY is empty). Bodies of emails actually sent through Resend are not stored.
alter table public.email_log add column body_text text;
