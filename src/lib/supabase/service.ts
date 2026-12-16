import "server-only";
import { createClient as createSupabaseClient } from "@supabase/supabase-js";
import { env } from "@/lib/env";
import type { Database } from "./database.types";

/**
 * Service-role Supabase client. Bypasses Row Level Security.
 * Server-only: use it for trusted writes (audit events, public bookings, file uploads, emails log).
 * Never import this from a Client Component.
 */
export function createServiceClient() {
  return createSupabaseClient<Database>(env.supabaseUrl, env.supabaseServiceRoleKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}
