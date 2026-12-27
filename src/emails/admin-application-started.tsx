import { CTA, Details, EmailLayout, Muted, P } from "./components/layout";

export type AdminApplicationStartedProps = {
  applicantName: string;
  email: string;
  phone: string;
  homeZip: string;
  source: string;
  language: string;
  adminApplicationUrl: string;
};

/** Step 1 of a Linen Concierge application was saved (LAUNCH_PLAN.md section 18). Step 2 is not done yet. */
export default function AdminApplicationStarted({ applicantName, email, phone, homeZip, source, language, adminApplicationUrl }: AdminApplicationStartedProps) {
  return (
    <EmailLayout preview={`Started, not finished: ${applicantName}`} heading="Started, not finished (call or text them)" badge="ADMIN">
      <P>This is not a finished application. This person only gave a name, phone, email and ZIP. They have not sent their 4 pictures yet. A quick call or text from you is the best way to get them to finish.</P>
      <Details
        rows={[
          ["Name", applicantName],
          ["Email", email],
          ["Phone", phone],
          ["Home ZIP", homeZip],
          ["Source", source],
          ["Language", language],
        ]}
      />
      <P>They were emailed their own link to finish, and get a reminder after 24 hours and after 72 hours. You can also call or text them. There is nothing to approve until step 2 is done.</P>
      <CTA href={adminApplicationUrl}>Open the sign-up</CTA>
      <Muted>Sent automatically by the Porch Pickup Laundry app to every admin email on the Settings page.</Muted>
    </EmailLayout>
  );
}

AdminApplicationStarted.PreviewProps = {
  applicantName: "Jordan Linen Concierge",
  email: "jordan@example.com",
  phone: "(702) 555-0142",
  homeZip: "89148 (Summerlin)",
  source: "fb-ad-es",
  language: "Spanish",
  adminApplicationUrl: "https://app.porchpickuplaundry.com/admin/applications/example",
} satisfies AdminApplicationStartedProps;
