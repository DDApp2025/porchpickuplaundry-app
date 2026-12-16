import { CTA, Callout, EmailLayout, Muted, P } from "./components/layout";

export type ApplicationApprovedProps = { firstName: string; signInUrl: string; ttlMinutes: number; runnerLoginUrl: string };

export default function ApplicationApproved({ firstName, signInUrl, ttlMinutes, runnerLoginUrl }: ApplicationApprovedProps) {
  return (
    <EmailLayout preview="You are approved as a Porch Pickup Laundry Runner" heading="Welcome aboard, you are approved" badge="RUNNER">
      <P>Hi {firstName},</P>
      <P>Your Runner application is approved. You can now sign in to the Runner portal, see pickups in your area, and accept the ones you want.</P>
      <CTA href={signInUrl}>Open the Runner portal</CTA>
      <Callout>
        <P>This sign-in link works once and expires in {ttlMinutes} minutes. After that, sign in any time at {runnerLoginUrl} and we will email you a fresh link.</P>
      </Callout>
      <P>Before your first payout we need a W-9. You can upload it from your Runner profile.</P>
      <Muted>Questions? Reply to this email.</Muted>
    </EmailLayout>
  );
}

ApplicationApproved.PreviewProps = {
  firstName: "Jordan",
  signInUrl: "https://app.porchpickuplaundry.com/auth/verify?token=example",
  ttlMinutes: 15,
  runnerLoginUrl: "https://app.porchpickuplaundry.com/runner/login",
} satisfies ApplicationApprovedProps;
