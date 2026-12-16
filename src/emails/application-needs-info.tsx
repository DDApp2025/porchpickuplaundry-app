import { Callout, EmailLayout, Muted, P } from "./components/layout";

export type ApplicationNeedsInfoProps = { firstName: string; note: string };

export default function ApplicationNeedsInfo({ firstName, note }: ApplicationNeedsInfoProps) {
  return (
    <EmailLayout preview="We need a little more information" heading="We need a little more information" badge="RUNNER">
      <P>Hi {firstName},</P>
      <P>We are reviewing your Runner application and need one more thing before we can finish:</P>
      <Callout>
        <P>{note}</P>
      </Callout>
      <P>Reply to this email with the information or files and we will pick your application back up.</P>
      <Muted>Thanks for your patience.</Muted>
    </EmailLayout>
  );
}

ApplicationNeedsInfo.PreviewProps = { firstName: "Jordan", note: "Your insurance card photo is blurry. Please send a clearer photo." } satisfies ApplicationNeedsInfoProps;
