import { LegalPage, legalMetadata } from "../legal-page";

// Rendered per request: the document is shown in the visitor's language (English or Spanish).
export const dynamic = "force-dynamic";

export function generateMetadata() {
  return legalMetadata("liability");
}

export default function Page() {
  return <LegalPage doc="liability" />;
}
