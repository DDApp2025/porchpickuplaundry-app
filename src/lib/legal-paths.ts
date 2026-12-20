import type { LegalDocKey } from "@/lib/legal";

/** Where each legal document is served (the folders under src/app/(legal)). */
export const LEGAL_PATHS: Record<LegalDocKey, string> = {
  terms: "/terms",
  privacy: "/privacy",
  "runner-agreement": "/concierge-agreement",
  liability: "/liability",
};
