import { EmailLayout, Muted, P } from "./components/layout";

export type ApplicationReceivedProps = { firstName: string };

export default function ApplicationReceived({ firstName }: ApplicationReceivedProps) {
  return (
    <EmailLayout preview="We received your Runner application" heading="We got your application" badge="RUNNER">
      <P>Hi {firstName},</P>
      <P>Thanks for applying to be a Porch Pickup Laundry Runner. We review every application by hand, including your documents, and usually reply within 2 business days.</P>
      <P>If we need anything else, we will email you at this address.</P>
      <Muted>Questions? Reply to this email.</Muted>
    </EmailLayout>
  );
}

ApplicationReceived.PreviewProps = { firstName: "Jordan" } satisfies ApplicationReceivedProps;
