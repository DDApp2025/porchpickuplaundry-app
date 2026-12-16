import { LegalPage } from "../legal-page";

export const metadata = { title: "Runner Independent Contractor Agreement" };
export const dynamic = "force-static";

export default function Page() {
  return <LegalPage doc="runner-agreement" />;
}
