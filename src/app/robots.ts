import type { MetadataRoute } from "next";
import { env } from "@/lib/env";

// robots.txt for app.porchpickuplaundry.com (LAUNCH_PLAN.md section 14 C). The public pages (the Linen Concierge
// page and application, My order, the legal pages) are open to every crawler; the signed-in areas, order pages
// and the API are not. "/concierge/" (with the slash) keeps /concierge-agreement crawlable.
export default function robots(): MetadataRoute.Robots {
  return {
    rules: [{ userAgent: "*", allow: "/", disallow: ["/admin", "/concierge/", "/order/", "/auth/", "/api/", "/dev/"] }],
    sitemap: `${env.appUrl}/sitemap.xml`,
  };
}
