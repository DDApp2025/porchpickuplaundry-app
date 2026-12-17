import "server-only";
import { createHash, randomBytes } from "node:crypto";
import { env } from "@/lib/env";
import { createClient } from "@/lib/supabase/server";
import { createServiceClient } from "@/lib/supabase/service";

export type LinkPurpose = "runner" | "admin" | "customer";

/** Sign-in link lifetimes (playbook Section 4): 15 minutes for Linen Concierges, 30 minutes for Customers. */
export const LINK_TTL_MINUTES: Record<LinkPurpose, number> = {
  runner: 15,
  admin: 15,
  customer: 30,
};

function hashToken(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}

/** Only allow same-site relative redirects. */
export function safeRedirect(path: string | null | undefined, fallback = "/"): string {
  if (!path || !path.startsWith("/") || path.startsWith("//") || path.includes("\\")) return fallback;
  return path;
}

/**
 * Creates a single-use sign-in link. Only the hash of the token is stored.
 * Returns the full URL to email to the person.
 */
export async function createLoginLink(opts: { email: string; purpose: LinkPurpose; redirectTo: string }) {
  const token = randomBytes(32).toString("base64url");
  const ttl = LINK_TTL_MINUTES[opts.purpose];
  const expiresAt = new Date(Date.now() + ttl * 60_000);

  const supabase = createServiceClient();
  const { error } = await supabase.from("login_links").insert({
    token_hash: hashToken(token),
    email: opts.email.trim().toLowerCase(),
    purpose: opts.purpose,
    redirect_to: safeRedirect(opts.redirectTo),
    expires_at: expiresAt.toISOString(),
  });
  if (error) throw new Error(`Could not create sign-in link: ${error.message}`);

  return {
    url: `${env.appUrl}/auth/verify?token=${encodeURIComponent(token)}`,
    expiresAt,
    ttlMinutes: ttl,
  };
}

export type ConsumeResult =
  | { ok: true; redirectTo: string; email: string; purpose: LinkPurpose }
  | { ok: false; reason: "invalid" | "expired" | "used" | "error"; message: string };

/**
 * Uses a sign-in link once and starts a Supabase session for its email (session cookies are set
 * on the current response). Must run in a Server Action or Route Handler.
 */
export async function consumeLoginLink(token: string): Promise<ConsumeResult> {
  if (!token) return { ok: false, reason: "invalid", message: "This sign-in link is not valid." };
  const service = createServiceClient();
  const tokenHash = hashToken(token);

  const { data: link, error: findError } = await service
    .from("login_links")
    .select("*")
    .eq("token_hash", tokenHash)
    .maybeSingle();
  if (findError) return { ok: false, reason: "error", message: "Something went wrong. Please request a new link." };
  if (!link) return { ok: false, reason: "invalid", message: "This sign-in link is not valid." };
  if (link.used_at) return { ok: false, reason: "used", message: "This sign-in link was already used. Please request a new one." };
  if (new Date(link.expires_at).getTime() < Date.now()) {
    return { ok: false, reason: "expired", message: "This sign-in link has expired. Please request a new one." };
  }

  // Mark used atomically so a link can only be used once, even with two clicks at the same moment.
  const { data: claimed } = await service
    .from("login_links")
    .update({ used_at: new Date().toISOString() })
    .eq("id", link.id)
    .is("used_at", null)
    .select("id")
    .maybeSingle();
  if (!claimed) return { ok: false, reason: "used", message: "This sign-in link was already used. Please request a new one." };

  // Make sure an auth user exists for this email (the database trigger creates the profile and role).
  const { error: createError } = await service.auth.admin.createUser({ email: link.email, email_confirm: true });
  if (createError && !/already|exists|registered/i.test(createError.message)) {
    return { ok: false, reason: "error", message: "Could not sign you in. Please request a new link." };
  }

  // Mint a one-time Supabase token server side and exchange it for a session cookie.
  const { data: generated, error: genError } = await service.auth.admin.generateLink({
    type: "magiclink",
    email: link.email,
  });
  const hashed = generated?.properties?.hashed_token;
  if (genError || !hashed) {
    return { ok: false, reason: "error", message: "Could not sign you in. Please request a new link." };
  }

  const supabase = await createClient();
  const { error: verifyError } = await supabase.auth.verifyOtp({ type: "magiclink", token_hash: hashed });
  if (verifyError) {
    return { ok: false, reason: "error", message: "Could not sign you in. Please request a new link." };
  }

  return { ok: true, redirectTo: safeRedirect(link.redirect_to), email: link.email, purpose: link.purpose as LinkPurpose };
}
