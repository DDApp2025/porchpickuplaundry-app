import { LegalPage } from "../legal-page";

export const metadata = { title: "Liability Disclaimer" };
export const dynamic = "force-static";

export default function Page() {
  return <LegalPage doc="liability" />;
}
