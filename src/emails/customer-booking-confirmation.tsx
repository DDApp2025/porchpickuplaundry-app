import { CONTACT_EMAIL } from "../lib/contact";
import { CTA, Callout, Details, EmailLayout, Muted, P } from "./components/layout";

export type CustomerBookingConfirmationProps = {
  firstName: string;
  orderNumber: string;
  pickupDate: string;
  windowLabel: string;
  bags: string;
  rush: boolean;
  /** For a Rush order, when it comes back, like "by 8 PM on Fri, Dec 18, 2026". */
  rushReturn?: string | null;
  estimatedTotal: string;
  statusUrl: string;
  ttlMinutes: number;
  state: "pending" | "waiting_for_runners" | "pending_out_of_area";
};

const NEXT_STEP: Record<CustomerBookingConfirmationProps["state"], string> = {
  pending: "A local Runner will accept your pickup soon. We will email you as soon as they do.",
  waiting_for_runners:
    "We are bringing on Runners in your area right now. We will confirm your pickup by email before your pickup day.",
  pending_out_of_area:
    "Your address may be outside our current service area. We will contact you shortly to let you know if we can serve you.",
};

export default function CustomerBookingConfirmation({
  firstName,
  orderNumber,
  pickupDate,
  windowLabel,
  bags,
  rush,
  rushReturn,
  estimatedTotal,
  statusUrl,
  ttlMinutes,
  state,
}: CustomerBookingConfirmationProps) {
  return (
    <EmailLayout preview={`We got your pickup request, order ${orderNumber}`} heading="We got your pickup request">
      <P>Hi {firstName},</P>
      <P>Thanks for booking with Porch Pickup Laundry. Here are the details we have:</P>
      <Details
        rows={[
          ["Order", orderNumber],
          ["Pickup day", pickupDate],
          ["Pickup window", windowLabel],
          ["Bags", bags],
          ["Rush service", rush ? "Yes (+25 percent)" : "No"],
          ...(rush && rushReturn ? [["Estimated return", rushReturn] as [string, string]] : []),
          ["Estimated total", estimatedTotal],
        ]}
      />
      <Callout>
        <P>{NEXT_STEP[state]}</P>
      </Callout>
      <CTA href={statusUrl}>Check your order status</CTA>
      <Muted>
        This status link works once and expires in {ttlMinutes} minutes. After that, open any of our order emails and ask
        for a fresh link.
      </Muted>
      <Muted>The final total is set when your Runner counts the bags at pickup.</Muted>
      <Muted>Need to change something? Reply to this email or write to us at {CONTACT_EMAIL}.</Muted>
    </EmailLayout>
  );
}

CustomerBookingConfirmation.PreviewProps = {
  firstName: "Alex",
  orderNumber: "A1B2C3D4",
  pickupDate: "Fri, Dec 18, 2026",
  windowLabel: "AM (8am to 12pm)",
  bags: "3 bags",
  rush: false,
  rushReturn: null,
  estimatedTotal: "$105.00",
  statusUrl: "https://app.porchpickuplaundry.com/auth/verify?token=example",
  ttlMinutes: 30,
  state: "pending",
} satisfies CustomerBookingConfirmationProps;
