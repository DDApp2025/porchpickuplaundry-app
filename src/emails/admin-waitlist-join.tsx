import { Details, EmailLayout, Muted, P } from "./components/layout";

export type AdminWaitlistJoinProps = {
  email: string;
  zip: string;
  language: string;
};

/** Someone outside the service area joined the waitlist. */
export default function AdminWaitlistJoin({ email, zip, language }: AdminWaitlistJoinProps) {
  return (
    <EmailLayout preview={`Waitlist: ZIP ${zip}`} heading="New waitlist sign-up" badge="ADMIN">
      <P>Someone outside the service area asked to be told when we serve their ZIP code.</P>
      <Details
        rows={[
          ["Email", email],
          ["ZIP", zip],
          ["Language", language === "es" ? "Spanish" : "English"],
        ]}
      />
      <Muted>Sent automatically by the Porch Pickup Laundry app.</Muted>
    </EmailLayout>
  );
}

AdminWaitlistJoin.PreviewProps = {
  email: "alex@example.com",
  zip: "89048",
  language: "en",
} satisfies AdminWaitlistJoinProps;
