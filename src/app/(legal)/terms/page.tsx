import { LegalPage } from "../legal-page";

export const metadata = { title: "Terms of Service" };
export const dynamic = "force-static";

export default function Page() {
  return <LegalPage doc="terms" />;
}
