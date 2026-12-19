import "server-only";
import { payUrl } from "@/lib/checkout";
import { createElement } from "react";
import { z } from "zod";
import { sendEmail } from "@/lib/email/send";
import { env } from "@/lib/env";
import { formatDate, windowLabel } from "@/lib/format";
import { firstNameOf, orderUrl } from "@/lib/order-notifications";
import { logOrderEvent, orderNumber, pricingFor, type OrderRow } from "@/lib/orders";
import { formatCents, orderRunnerPct, orderRushPct, parseBags, parseRush } from "@/lib/pricing";
import { alertAdminsNewBooking } from "@/lib/admin-alerts";
import { CONTACT_EMAIL } from "@/lib/contact";
import { rushBookingProblem, rushProblemText, rushReturnLabel } from "@/lib/rush";
import { toLocale, type Locale } from "@/i18n/config";
import { translator, type Translator } from "@/i18n/translate";
import { saveOrderLanguage } from "@/lib/language";
import { areaForZip, normalizeZip } from "@/lib/service-areas";
import { bookingOpenNow } from "@/lib/launch";
import { ADMIN_TEST_CHANNEL, channelFrom } from "@/lib/channel";
import { bookingChargeCents, openCardCheckout, unpaidBalanceFor } from "@/lib/payments";
import { getSettings } from "@/lib/settings";
import { createServiceClient } from "@/lib/supabase/service";
import { runnersToAlert } from "@/lib/distance";
import { claimNotice } from "@/lib/throttle";
import AdminOutOfArea from "@/emails/admin-out-of-area";
import CustomerBalanceBeforeBooking from "@/emails/customer-balance-before-booking";
import CustomerBookingConfirmation from "@/emails/customer-booking-confirmation";
import RunnerOrderAvailable from "@/emails/runner-order-available";

/** Today's date in Las Vegas as YYYY-MM-DD. */
export function todayInVegas(now = new Date()): string {
  return now.toLocaleDateString("en-CA", { timeZone: "America/Los_Angeles" });
}

/** Accepts "am", "pm", or the marketing site labels "AM (8am to 12pm)" / "PM (12pm to 8pm)". */
export function parseWindow(value: unknown): "am" | "pm" | null {
  const v = String(value ?? "").trim().toLowerCase();
  if (v.startsWith("am")) return "am";
  if (v.startsWith("pm")) return "pm";
  return null;
}

/** The booking form's checks, with messages in the customer's language. */
function bookingSchema(t: Translator<"booking">) {
  return z.object({
    name: z.string().trim().min(1, { error: t("name") }).max(120, { error: t("nameLong") }),
    phone: z
      .string()
      .trim()
      .refine((v) => v.replace(/\D/g, "").length >= 10, { error: t("phone") }),
    email: z.string().trim().toLowerCase().email({ error: t("email") }).optional(),
    street: z.string().trim().min(1, { error: t("street") }).max(200),
    city: z.string().trim().min(1, { error: t("city") }).max(80),
    state: z.string().trim().toUpperCase().regex(/^[A-Z]{2}$/, { error: t("state") }),
    zip: z.string().trim().refine((v) => normalizeZip(v) !== null, { error: t("zip") }),
    pickup_date: z
      .string()
      .trim()
      .regex(/^\d{4}-\d{2}-\d{2}$/, { error: t("date") }),
    window: z.string().refine((v) => parseWindow(v) !== null, { error: t("window") }),
    bags: z.string().refine((v) => parseBags(v) !== null, { error: t("bags") }),
    details: z.string().trim().max(2000, { error: t("detailsLong") }).optional(),
    rush: z.boolean(),
  });
}

export type BookingFieldError = { field: string; message: string };

export type BookingResult =
  /** checkoutUrl: Stripe Checkout for the 2-bag minimum; the booking is confirmed once that payment succeeds. */
  | { ok: true; spam?: false; order: OrderRow; checkoutUrl: string }
  | { ok: true; spam: true }
  /** Form problems (one message per field). */
  | { ok: false; errors: BookingFieldError[]; outOfArea?: undefined; blocked?: undefined; notOpen?: undefined }
  /** The ZIP is outside the service area: nothing was created or charged; the waitlist is offered. */
  | { ok: false; outOfArea: true; zip: string; message: string; errors?: undefined; blocked?: undefined; notOpen?: undefined }
  /**
   * Booking is not open yet (fewer Linen Concierges ready than settings.launch_runner_threshold): nothing was
   * created or charged; the waitlist is offered (src/lib/launch.ts).
   */
  | { ok: false; notOpen: true; zip: string; message: string; errors?: undefined; blocked?: undefined; outOfArea?: undefined }
  /**
   * The email has an unpaid balance on an earlier order: no new booking until it is paid. The answer says nothing
   * about that order (anyone can type an email); the Pay link is emailed to that address instead.
   */
  | { ok: false; blocked: true; message: string; errors: BookingFieldError[]; outOfArea?: undefined; notOpen?: undefined };

/**
 * An admin's test booking (Robert, rule 8): booked through the normal path while the waitlist shows, marked as a
 * test in its details and source. Never reachable from the public form (only /admin/test-booking passes it).
 */
export type AdminTestBooking = { adminEmail: string };

/**
 * Reads the same fields the porchpickuplaundry.com pickup form submits (plus an optional email).
 * Rush is a checkbox named "rush" with value "yes": a missing field means no rush.
 * language is "en" or "es" (the language the visitor chose on the site); anything else means English.
 * channel: the visit's advertising tag (the site's "src" field, else the app's visit cookie, else "direct";
 * src/lib/channel.ts).
 */
export function readBookingFields(input: Record<string, unknown>, cookieChannel?: string) {
  const pick = (k: string) => {
    const v = input[k];
    return v === undefined || v === null ? undefined : String(v);
  };
  return {
    name: pick("name"),
    phone: pick("phone"),
    email: pick("email") || undefined,
    street: pick("street"),
    city: pick("city"),
    state: pick("state") ?? "NV",
    zip: pick("zip"),
    pickup_date: pick("pickup_date"),
    window: pick("window"),
    bags: pick("bags"),
    details: pick("details") || undefined,
    rush: parseRush(input["rush"]),
    language: toLocale(input["language"]),
    channel: channelFrom(input["src"], cookieChannel),
    honeypot: pick("_gotcha") ?? "",
  };
}

/**
 * Refuses a ZIP outside settings.service_area_zips (no order, no charge; the admins are emailed), any booking while
 * booking is not open yet (too few Linen Concierges ready: no order, no charge, the waitlist is offered), and a
 * customer with an unpaid balance on an earlier order. Otherwise creates an order from the booking and opens Stripe
 * Checkout for the charge at booking (the 2-bag minimum, plus Rush; the card is saved). The order waits in
 * awaiting_payment, unseen by Linen Concierges and with no emails sent, until that payment succeeds; then
 * confirmPaidBooking makes it pending (approved Linen Concierges near it are emailed).
 * A booking that is never paid is canceled by the cron after 24 hours.
 * `adminTest`: an admin's test booking, allowed while booking is not open (see AdminTestBooking).
 */
export async function createBooking(raw: ReturnType<typeof readBookingFields>, adminTest?: AdminTestBooking): Promise<BookingResult> {
  // Spam bots fill the hidden honeypot field. Pretend success and store nothing.
  if (raw.honeypot) return { ok: true, spam: true };

  const t = translator(raw.language, "booking");
  const parsed = bookingSchema(t).safeParse(raw);
  const errors: BookingFieldError[] = parsed.success
    ? []
    : parsed.error.issues.map((i) => ({ field: String(i.path[0] ?? "form"), message: i.message }));

  if (parsed.success && parsed.data.pickup_date < todayInVegas()) {
    errors.push({ field: "pickup_date", message: t("pastDate") });
  }
  // Rush means same day: morning window only, booked by 8 PM the evening before (src/lib/rush.ts).
  if (parsed.success && parsed.data.rush) {
    const problem = rushBookingProblem({ window: parseWindow(parsed.data.window)!, pickupDate: parsed.data.pickup_date }, new Date());
    if (problem) errors.push({ field: "rush", message: rushProblemText(problem, raw.language) });
  }
  if (!parsed.success || errors.length) return { ok: false, errors };

  const input = parsed.data;
  const zip = normalizeZip(input.zip)!;
  const bags = parseBags(input.bags)!;
  const win = parseWindow(input.window)!;

  const supabase = createServiceClient();
  const settings = await getSettings();

  // Outside the service area: checked before anything is created or charged. The admins hear about each
  // attempt (where demand is), and the customer is offered the waitlist.
  if (!settings.service_area_zips.includes(zip)) {
    // At most one admin email a day per person (email, else phone) and ZIP.
    const who = input.email ?? input.phone.replace(/\D/g, "");
    if (await claimNotice("out_of_area", `${who}:${zip}`, 24 * 3600_000)) await alertAdminsOutOfArea(settings.admin_emails, { ...input, zip });
    return { ok: false, outOfArea: true, zip, message: t("outOfArea") };
  }

  // Booking not open yet: nothing is created or charged; the waitlist is offered instead. Counted live, so a
  // booking is never charged while too few Linen Concierges can take it.
  if (!adminTest && !(await bookingOpenNow()).open) {
    return { ok: false, notOpen: true, zip, message: t("notOpen") };
  }

  // A customer with an unpaid balance on an earlier order cannot book again until it is paid.
  if (input.email) {
    const unpaid = await unpaidBalanceFor(input.email);
    if (unpaid) {
      // The Pay link goes to that address (at most once an hour), never into the answer.
      if (await claimNotice("balance_before_booking", input.email, 3600_000)) await emailBalanceBeforeBooking(unpaid.order, unpaid.dueCents);
      const message = t("blockedUnpaid");
      return { ok: false, blocked: true, message, errors: [{ field: "form", message }] };
    }
  }

  const status = "awaiting_payment" as const;
  const price = pricingFor(settings, bags, { rush: input.rush });

  // Find or create the customer record (guests allowed: profile_id stays null until they sign in).
  let customerId: string | null = null;
  if (input.email) {
    const { data: existing } = await supabase.from("customers").select("id, addresses").ilike("email", input.email).maybeSingle();
    const address = { street: input.street, city: input.city, state: input.state, zip };
    if (existing) {
      customerId = existing.id;
      const list = Array.isArray(existing.addresses) ? (existing.addresses as Record<string, string>[]) : [];
      const known = list.some((a) => a.street === address.street && a.zip === address.zip);
      await supabase
        .from("customers")
        .update({ name: input.name, phone: input.phone, addresses: known ? list : [address, ...list].slice(0, 5) })
        .eq("id", existing.id);
    } else {
      const { data: profile } = await supabase.from("profiles").select("id").ilike("email", input.email).maybeSingle();
      const { data: created } = await supabase
        .from("customers")
        .insert({ name: input.name, email: input.email, phone: input.phone, addresses: [address], profile_id: profile?.id ?? null })
        .select("id")
        .single();
      customerId = created?.id ?? null;
    }
  }

  const { data: order, error } = await supabase
    .from("orders")
    .insert({
      customer_id: customerId,
      name: input.name,
      phone: input.phone,
      email: input.email ?? null,
      street: input.street,
      city: input.city,
      state: input.state,
      zip,
      pickup_date: input.pickup_date,
      window: win,
      estimated_bags: bags,
      order_details: adminTest ? `TEST BOOKING by admin ${adminTest.adminEmail}.${input.details ? ` ${input.details}` : ""}` : (input.details ?? null),
      status,
      per_bag_cents: settings.per_bag_cents,
      // The order keeps the percents it was booked at, like its price per bag.
      rush_pct: settings.rush_pct,
      platform_fee_pct: settings.platform_fee_pct,
      delivery_fee_cents: price.deliveryFeeCents,
      rush: input.rush,
      rush_fee_cents: price.rushFeeCents,
      total_cents: price.totalCents,
      platform_fee_cents: price.platformFeeCents,
      runner_payout_cents: price.runnerPayoutCents,
      source: adminTest ? "admin_test" : "marketing_site",
      // Stored before the Stripe payment page, so the tag survives it (it is also in the Checkout metadata).
      channel: adminTest ? ADMIN_TEST_CHANNEL : raw.channel,
    })
    .select("*")
    .single();

  if (error || !order) {
    console.error("[bookings] insert failed", error?.message);
    return { ok: false, errors: [{ field: "form", message: t("saveFailed", { email: CONTACT_EMAIL }) }] };
  }

  // Saved separately so a booking still works if the language cannot be stored.
  await saveOrderLanguage(order.id, raw.language);
  order.language = raw.language;

  await logOrderEvent({ orderId: order.id, eventType: "status_change", to: status, note: `Booked from ${order.source}, waiting for the card payment` });

  // The charge at booking: the 2-bag minimum at the booked price, plus Rush.
  try {
    const checkout = await openCardCheckout(order, "booking", bookingChargeCents(settings, order.rush, order), raw.language);
    if (checkout.kind !== "redirect") throw new Error("A new booking cannot be paid already");
    return { ok: true, order, checkoutUrl: checkout.url };
  } catch (e) {
    console.error(`[bookings] could not open Checkout for order ${order.id}:`, e instanceof Error ? e.message : e);
    // Nothing could be paid: close the booking now (no reminder, no 24 hour wait); the customer simply tries again.
    const { data: closed } = await supabase
      .from("orders")
      .update({ status: "canceled", canceled_at: new Date().toISOString(), canceled_reason: "Payment page could not be opened", total_cents: 0, platform_fee_cents: 0, runner_payout_cents: 0, rush_fee_cents: 0 })
      .eq("id", order.id)
      .eq("status", "awaiting_payment")
      .select("id")
      .maybeSingle();
    if (closed) await logOrderEvent({ orderId: order.id, eventType: "status_change", from: "awaiting_payment", to: "canceled", note: "Payment page could not be opened" });
    return { ok: false, errors: [{ field: "form", message: t("paymentFailed", { email: CONTACT_EMAIL }) }] };
  }
}

/** The Pay link for an earlier order's unpaid balance, to that order's email (a booking with it was refused). */
async function emailBalanceBeforeBooking(order: OrderRow, dueCents: number) {
  if (!order.email) return;
  const locale = toLocale(order.language);
  const t = translator(locale, "email");
  await sendEmail({
    to: order.email,
    subject: t("subjBalanceBeforeBooking", { order: orderNumber(order.id) }),
    template: "customer-balance-before-booking",
    relatedOrderId: order.id,
    react: createElement(CustomerBalanceBeforeBooking, {
      firstName: firstNameOf(order.name, t("there")),
      orderNumber: orderNumber(order.id),
      orderUrl: orderUrl(order.id),
      payUrl: payUrl(order.id),
      amountFormatted: formatCents(dueCents),
      locale,
    }),
  });
}

/** Emails every admin about a booking attempt outside the service area (no order was created). */
async function alertAdminsOutOfArea(adminEmails: string[], b: { name: string; email?: string; phone: string; street: string; city: string; zip: string; pickup_date: string }) {
  for (const admin of adminEmails) {
    await sendEmail({
      to: admin,
      subject: `Booking attempt outside the service area: ZIP ${b.zip}`,
      template: "admin-out-of-area",
      react: createElement(AdminOutOfArea, {
        customerName: b.name,
        email: b.email ?? null,
        phone: b.phone,
        street: b.street,
        city: b.city,
        zip: b.zip,
        pickupDate: formatDate(b.pickup_date, "en"),
      }),
    });
  }
}

/**
 * The booking payment succeeded: the order leaves awaiting_payment (once: the update is conditional) for pending,
 * open to Linen Concierges, and the booking emails go out. (The ZIP and whether booking is open were checked before
 * the payment, so a paid booking is never held back: it is offered to Linen Concierges at once, and the rules for
 * an order nobody accepts take over from there, src/lib/unaccepted.ts.)
 */
export async function confirmPaidBooking(orderId: string): Promise<OrderRow | null> {
  const supabase = createServiceClient();
  const { data: order } = await supabase.from("orders").select("*").eq("id", orderId).maybeSingle();
  if (!order || order.status !== "awaiting_payment") return null;
  const settings = await getSettings();
  const status = "pending" as const;
  const { data: confirmed } = await supabase
    .from("orders")
    .update({ status })
    .eq("id", orderId)
    .eq("status", "awaiting_payment")
    .select("*")
    .maybeSingle();
  if (!confirmed) return null;
  await logOrderEvent({ orderId, eventType: "status_change", from: "awaiting_payment", to: status, note: "Booking paid" });
  await sendBookingEmails(confirmed, settings.admin_emails, bookingChargeCents(settings, confirmed.rush, confirmed));
  return confirmed;
}

async function sendBookingEmails(order: OrderRow, adminEmails: string[], paidCents: number) {
  const locale: Locale = toLocale(order.language);
  const t = translator(locale, "booking");
  const pickupDate = formatDate(order.pickup_date, locale);
  const win = windowLabel(order.window, locale);

  if (order.email) {
    await sendEmail({
      to: order.email,
      subject: t("confirmationSubject", { number: orderNumber(order.id) }),
      template: "customer-booking-confirmation",
      relatedOrderId: order.id,
      react: createElement(CustomerBookingConfirmation, {
        firstName: firstNameOf(order.name),
        orderNumber: orderNumber(order.id),
        pickupDate,
        windowLabel: win,
        bags: order.estimated_bags === 1 ? t("bagsOne") : t("bagsN", { n: order.estimated_bags }),
        rush: order.rush,
        rushPct: orderRushPct(order),
        rushReturn: order.rush ? rushReturnLabel(order.pickup_date, new Date(), locale) : null,
        estimatedTotal: formatCents(order.total_cents),
        paidToday: formatCents(paidCents),
        // The order page with the customer's own access (c): opens the customer view on any device, any time.
        statusUrl: orderUrl(order.id),
        state: order.status as "pending" | "waiting_for_runners" | "pending_out_of_area",
        locale,
      }),
    });
  }

  // Every booking alerts the admins.
  await alertAdminsNewBooking(order, adminEmails);

  if (order.status === "pending") await notifyRunnersOfNewOrder(order);
}

/**
 * Emails approved Linen Concierges whose travel distance covers the order that a new order is available (first
 * accept wins): straight-line miles from the ZIP of their home address to the order's ZIP. Only Linen Concierges
 * who finished Stripe payout setup, since only they can accept. If nobody's distance covers it (or the distance
 * is unknown), every ready Linen Concierge is emailed, so no order goes unseen.
 */
export async function notifyRunnersOfNewOrder(order: OrderRow, opts: { excludeRunnerId?: string | null } = {}): Promise<number> {
  const supabase = createServiceClient();
  const settings = await getSettings();
  const { data: ready } = await supabase
    .from("runners")
    .select("id, name, email, language, travel_miles, home_address")
    .eq("status", "approved")
    .eq("stripe_ready", true);
  // A Linen Concierge who just gave the order back is not emailed about it again.
  const runners = runnersToAlert((ready ?? []).filter((r) => r.id !== opts.excludeRunnerId), order.zip);
  for (const r of runners) {
    // Each Linen Concierge gets the email in their own language.
    const locale: Locale = toLocale(r.language);
    await sendEmail({
      to: r.email,
      subject: translator(locale, "booking")("runnerSubject", { area: areaForZip(order.zip) }),
      template: "runner-order-available",
      relatedOrderId: order.id,
      relatedRunnerId: r.id,
      react: createElement(RunnerOrderAvailable, {
        firstName: firstNameOf(r.name),
        area: areaForZip(order.zip),
        zip: order.zip,
        pickupDate: formatDate(order.pickup_date, locale),
        windowLabel: windowLabel(order.window, locale),
        bags: order.estimated_bags,
        rush: order.rush,
        rushReturn: order.rush ? rushReturnLabel(order.pickup_date, new Date(), locale) : null,
        runnerPct: orderRunnerPct(order, settings),
        payoutFormatted: formatCents(order.runner_payout_cents),
        portalUrl: `${env.appUrl}/concierge?lang=${locale}`,
        locale,
      }),
    });
  }
  return runners.length;
}
