// Central access to environment variables. See .env.example for descriptions.

function required(name: string, value: string | undefined): string {
  if (!value) {
    throw new Error(`Missing environment variable ${name}. Copy .env.example to .env.local and fill it in.`);
  }
  return value;
}

export const env = {
  get supabaseUrl() {
    return required("NEXT_PUBLIC_SUPABASE_URL", process.env.NEXT_PUBLIC_SUPABASE_URL);
  },
  get supabaseAnonKey() {
    return required("NEXT_PUBLIC_SUPABASE_ANON_KEY", process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY);
  },
  get supabaseServiceRoleKey() {
    return required("SUPABASE_SERVICE_ROLE_KEY", process.env.SUPABASE_SERVICE_ROLE_KEY);
  },
  get resendApiKey() {
    return process.env.RESEND_API_KEY || "";
  },
  get resendFromEmail() {
    return process.env.RESEND_FROM_EMAIL || "notifications@porchpickuplaundry.com";
  },
  get appUrl() {
    return (process.env.NEXT_PUBLIC_APP_URL || "http://localhost:3000").replace(/\/$/, "");
  },
  get marketingUrl() {
    return (process.env.NEXT_PUBLIC_MARKETING_URL || "https://porchpickuplaundry.com").replace(/\/$/, "");
  },
  get allowedOrigins(): string[] {
    const extra = (process.env.BOOKING_ALLOWED_ORIGINS || "")
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean);
    const base = this.marketingUrl;
    const www = base.replace("://", "://www.");
    return Array.from(new Set([base, www, ...extra]));
  },
};
