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
      <P>
        One more step before you can accept orders: set up payouts with Stripe. When you sign in, press &quot;Set up payouts with Stripe&quot; on
        your Runner profile. Stripe, our payment partner, asks for your bank account and tax details (it takes about 5 minutes) and handles your
        tax forms. After each order is delivered and paid, we send your share to your Stripe account and Stripe pays it out to your bank.
      </P>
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
