import { LegalPage } from "../legal-page";

export const metadata = { title: "Privacy Policy" };
export const dynamic = "force-static";

export default function Page() {
  return <LegalPage doc="privacy" />;
}
