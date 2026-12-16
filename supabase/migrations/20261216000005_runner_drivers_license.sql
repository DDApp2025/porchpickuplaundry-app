-- Driver's license details collected on the Runner application (number, state, expiration).
-- The license photo itself is a runner_documents row of type drivers_license.
alter table public.runners add column drivers_license jsonb not null default '{}'::jsonb;
