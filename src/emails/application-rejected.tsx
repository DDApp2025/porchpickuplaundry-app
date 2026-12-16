import { Callout, EmailLayout, Muted, P } from "./components/layout";

export type ApplicationRejectedProps = { firstName: string; reason?: string | null };

export default function ApplicationRejected({ firstName, reason }: ApplicationRejectedProps) {
  return (
    <EmailLayout preview="An update on your Runner application" heading="An update on your application" badge="RUNNER">
      <P>Hi {firstName},</P>
      <P>Thank you for applying to be a Porch Pickup Laundry Runner. After reviewing your application, we are not able to approve it at this time.</P>
      {reason ? (
        <Callout>
          <P>{reason}</P>
        </Callout>
      ) : null}
      <P>If your situation changes, you are welcome to apply again.</P>
      <Muted>Questions? Reply to this email.</Muted>
    </EmailLayout>
  );
}

ApplicationRejected.PreviewProps = { firstName: "Jordan", reason: "We need Runners with a home washer and dryer." } satisfies ApplicationRejectedProps;
