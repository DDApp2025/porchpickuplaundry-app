import { Details, EmailLayout, Muted, P } from "./components/layout";

export type AdminWaitlistJoinProps = {
  name: string | null;
  email: string;
  zip: string;
  language: string;
  /** not_open: booking is not open yet (too few Linen Concierges). out_of_area: a ZIP we do not serve. */
  source: "not_open" | "out_of_area";
};

/** Someone joined the waitlist (booking not open yet, or outside the service area). */
export default function AdminWaitlistJoin({ name, email, zip, language, source }: AdminWaitlistJoinProps) {
  return (
    <EmailLayout preview={`Waitlist: ${name ?? email}, ZIP ${zip}`} heading="New waitlist sign-up" badge="ADMIN">
      <P>
        {source === "not_open"
          ? "Someone tried to book while booking is not open yet (not enough Linen Concierges ready) and joined the waitlist. No payment was taken."
          : "Someone outside the service area asked to be told when we serve their ZIP code. No payment was taken."}
      </P>
      <Details
        rows={[
          ["Name", name || "(not given)"],
          ["Email", email],
          ["ZIP", zip],
          ["Language", language === "es" ? "Spanish" : "English"],
          ["Why", source === "not_open" ? "Booking not open yet" : "Outside the service area"],
        ]}
      />
      <Muted>Sent automatically by the Porch Pickup Laundry app, once per email address.</Muted>
    </EmailLayout>
  );
}

AdminWaitlistJoin.PreviewProps = {
  name: "Alex Customer",
  email: "alex@example.com",
  zip: "89101",
  language: "en",
  source: "not_open",
} satisfies AdminWaitlistJoinProps;
