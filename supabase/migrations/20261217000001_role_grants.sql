-- Table, sequence and function privileges for Supabase's API roles (2026-12-17).
-- Newer Supabase cloud projects no longer grant anon, authenticated and service_role access to new tables
-- in the public schema automatically (the local stack still does). Without these grants every query from
-- the app failed with "permission denied for table ...". Access stays controlled by the row level security
-- policies in 20261216000002_functions_and_rls.sql and 20261216000006_stripe.sql, exactly as tested locally.

grant usage on schema public to anon, authenticated, service_role;
grant all on all tables in schema public to anon, authenticated, service_role;
grant all on all sequences in schema public to anon, authenticated, service_role;
grant execute on all functions in schema public to anon, authenticated, service_role;

-- Signed-out visitors must not claim orders (as in the earlier migrations).
revoke all on function public.claim_order(uuid) from public, anon;
grant execute on function public.claim_order(uuid) to authenticated, service_role;

-- Tables, sequences and functions added by later migrations get the same privileges.
alter default privileges in schema public grant all on tables to anon, authenticated, service_role;
alter default privileges in schema public grant all on sequences to anon, authenticated, service_role;
alter default privileges in schema public grant execute on functions to anon, authenticated, service_role;
