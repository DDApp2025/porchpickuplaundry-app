import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  experimental: {
    serverActions: {
      // Linen Concierge applications carry up to four document uploads of 10 MB each.
      bodySizeLimit: "45mb",
    },
  },
  // Item 18: the role is "Linen Concierge", so the visible paths moved from /runner to /concierge. Permanent
  // redirects keep every old link working: emails already sent, bookmarks, sign-in links whose stored target is
  // /runner, and Stripe onboarding links made with the old return and refresh paths. 308 keeps POST as POST.
  async redirects() {
    return [
      { source: "/runner", destination: "/concierge", permanent: true },
      { source: "/runner/:path*", destination: "/concierge/:path*", permanent: true },
      { source: "/runner-agreement", destination: "/concierge-agreement", permanent: true },
      { source: "/admin/runners", destination: "/admin/concierges", permanent: true },
    ];
  },
};

export default nextConfig;
