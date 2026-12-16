import { CTA, EmailLayout, Muted, P } from "./components/layout";

export type SignInLinkProps = { url: string; ttlMinutes: number; area: "Runner" | "Admin" | "Customer" };

export default function SignInLink({ url, ttlMinutes, area }: SignInLinkProps) {
  const badge = area === "Runner" ? "RUNNER" : area === "Admin" ? "ADMIN" : undefined;
  return (
    <EmailLayout preview="Your sign-in link" heading="Your sign-in link" badge={badge}>
      <P>Use the button below to sign in. The link works once and expires in {ttlMinutes} minutes.</P>
      <CTA href={url}>Sign in</CTA>
      <Muted>If you did not ask for this, you can ignore this email.</Muted>
      <Muted>Link not working? Copy this address into your browser: {url}</Muted>
    </EmailLayout>
  );
}

SignInLink.PreviewProps = { url: "https://app.porchpickuplaundry.com/auth/verify?token=example", ttlMinutes: 15, area: "Runner" } satisfies SignInLinkProps;
