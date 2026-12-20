import type { MetadataRoute } from "next";
import { env } from "@/lib/env";
import { LEGAL_PATHS } from "@/lib/legal-paths";

// sitemap.xml for app.porchpickuplaundry.com (LAUNCH_PLAN.md section 14 C 2): the Linen Concierge page and
// application, My order and the legal pages. porchpickuplaundry.com has its own sitemap for its pages, and its
// robots.txt names both.
export default function sitemap(): MetadataRoute.Sitemap {
  const pages: { path: string; priority: number }[] = [
    { path: "/", priority: 0.8 },
    { path: "/apply", priority: 0.8 },
    { path: "/my-orders", priority: 0.4 },
    ...Object.values(LEGAL_PATHS).map((path) => ({ path, priority: 0.3 })),
  ];
  return pages.map((p) => ({ url: `${env.appUrl}${p.path === "/" ? "" : p.path}`, changeFrequency: "weekly", priority: p.priority }));
}
