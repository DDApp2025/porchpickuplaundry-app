import { CTA, Details, EmailLayout, Muted, P } from "./components/layout";

export type AdminNewApplicationProps = {
  applicantName: string;
  email: string;
  phone: string;
  areas: string;
  documents: number;
  adminApplicationUrl: string;
};

export default function AdminNewApplication({ applicantName, email, phone, areas, documents, adminApplicationUrl }: AdminNewApplicationProps) {
  return (
    <EmailLayout preview={`New Linen Concierge application: ${applicantName}`} heading="New Linen Concierge application" badge="ADMIN">
      <P>Someone applied to be a Linen Concierge. The application is waiting for your review.</P>
      <Details
        rows={[
          ["Name", applicantName],
          ["Email", email],
          ["Phone", phone],
          ["Areas", areas],
          ["Documents uploaded", String(documents)],
        ]}
      />
      <P>The applicant was told we review applications within 2 business days.</P>
      <CTA href={adminApplicationUrl}>Review the application</CTA>
      <Muted>Sent automatically by the Porch Pickup Laundry app to every admin email on the Settings page.</Muted>
    </EmailLayout>
  );
}

AdminNewApplication.PreviewProps = {
  applicantName: "Jordan Linen Concierge",
  email: "jordan@example.com",
  phone: "(702) 555-0142",
  areas: "Henderson, Las Vegas",
  documents: 4,
  adminApplicationUrl: "https://app.porchpickuplaundry.com/admin/applications/example",
} satisfies AdminNewApplicationProps;
