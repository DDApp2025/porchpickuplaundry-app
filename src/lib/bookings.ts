import "server-only";
import { createElement } from "react";
import { z } from "zod";
import { createLoginLink, LINK_TTL_MINUTES } from "@/lib/auth/links";
import { sendEmail } from "@/lib/email/send";
import { env } from "@/lib/env";
import { formatDate, windowLabel } from "@/lib/format";
import { firstNameOf } from "@/lib/order-notifications";
import { logOrderEvent, orderNumber, pricingFor, type OrderRow } from "@/lib/orders";
import { formatCents, parseBags, parseRush } from "@/lib/pricing";
import { alertAdminsNewBooking } from "@/lib/admin-alerts";
import { runnerSharePct } from "@/lib/runner-pitch";
import { CONTACT_EMAIL } from "@/lib/contact";
import { rushBookingProblem, rushReturnLabel } from "@/lib/rush";
import { areaForZip, normalizeZip } from "@/lib/service-areas";
import { countReadyRunners } from "@/lib/runners";
import { getSettings } from "@/lib/settings";
import { createServiceClient } from "@/lib/supabase/service";
import AdminOutOfArea from "@/emails/admin-out-of-area";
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

const bookingSchema = z.object({
  name: z.string().trim().min(1, { error: "Please enter your name." }).max(120, { error: "Name is too long." }),
  phone: z
    .string()
    .trim()
    .refine((v) => v.replace(/\D/g, "").length >= 10, { error: "Please enter a valid 10-digit phone number." }),
  email: z
    .string()
    .trim()
    .toLowerCase()
    .email({ error: "Please enter a valid email address." })
    .optional(),
  street: z.string().trim().min(1, { error: "Please enter your street address." }).max(200),
  city: z.string().trim().min(1, { error: "Please enter your city." }).max(80),
  state: z.string().trim().toUpperCase().regex(/^[A-Z]{2}$/, { error: "Please use the 2 letter state, like NV." }),
  zip: z.string().trim().refine((v) => normalizeZip(v) !== null, { error: "Please enter a 5 digit ZIP code." }),
  pickup_date: z
    .string()
    .trim()
    .regex(/^\d{4}-\d{2}-\d{2}$/, { error: "Please choose a pickup date." }),
  window: z.string().refine((v) => parseWindow(v) !== null, { error: "Please choose a pickup window." }),
  bags: z.string().refine((v) => parseBags(v) !== null, { error: "Please choose the number of bags." }),
  details: z.string().trim().max(2000, { error: "Order details are too long." }).optional(),
  rush: z.boolean(),
});

export type BookingFieldError = { field: string; message: string };

export type BookingResult =
  | { ok: true; spam?: false; order: OrderRow }
  | { ok: true; spam: true }
  | { ok: false; errors: BookingFieldError[] };

/**
 * Reads the same fields the porchpickuplaundry.com pickup form submits (plus an optional email).
 * Rush is a checkbox named "rush" with value "yes": a missing field means no rush.
 */
export function readBookingFields(input: Record<string, unknown>) {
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
    honeypot: pick("_gotcha") ?? "",
  };
}

/**
 * Creates an order from a booking. Status:
 *   pending_out_of_area  if the ZIP is not in settings.service_area_zips (admin is emailed)
 *   waiting_for_runners  if fewer than the launch threshold of Runners are approved and set up with Stripe
 *   pending              otherwise (approved Runners serving that ZIP are emailed)
 */
export async function createBooking(raw: ReturnType<typeof readBookingFields>): Promise<BookingResult> {
  // Spam bots fill the hidden honeypot field. Pretend success and store nothing.
  if (raw.honeypot) return { ok: true, spam: true };

  const parsed = bookingSchema.safeParse(raw);
  const errors: BookingFieldError[] = parsed.success
    ? []
    : parsed.error.issues.map((i) => ({ field: String(i.path[0] ?? "form"), message: i.message }));

  if (parsed.success && parsed.data.pickup_date < todayInVegas()) {
    errors.push({ field: "pickup_date", message: "Please choose today or a future date." });
  }
  // Rush means same day: morning window only, booked by 8 PM the evening before (src/lib/rush.ts).
  if (parsed.success && parsed.data.rush) {
    const problem = rushBookingProblem({ window: parseWindow(parsed.data.window)!, pickupDate: parsed.data.pickup_date }, new Date());
    if (problem) errors.push({ field: "rush", message: problem });
  }
  if (!parsed.success || errors.length) return { ok: false, errors };

  const input = parsed.data;
  const zip = normalizeZip(input.zip)!;
  const bags = parseBags(input.bags)!;
  const win = parseWindow(input.window)!;

  const supabase = createServiceClient();
  const settings = await getSettings();

  const inArea = settings.service_area_zips.includes(zip);
  const launched = (await countReadyRunners()) >= settings.launch_runner_threshold;
  const status = !inArea ? "pending_out_of_area" : !launched ? "waiting_for_runners" : "pending";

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
      order_details: input.details ?? null,
      status,
      per_bag_cents: settings.per_bag_cents,
      delivery_fee_cents: price.deliveryFeeCents,
      rush: input.rush,
      rush_fee_cents: price.rushFeeCents,
      total_cents: price.totalCents,
      platform_fee_cents: price.platformFeeCents,
      runner_payout_cents: price.runnerPayoutCents,
      source: "marketing_site",
    })
    .select("*")
    .single();

  if (error || !order) {
    console.error("[bookings] insert failed", error?.message);
    return { ok: false, errors: [{ field: "form", message: `We could not save your request. Please try again, or email us at ${CONTACT_EMAIL}.` }] };
  }

  await logOrderEvent({ orderId: order.id, eventType: "status_change", to: status, note: `Booked from ${order.source}` });
  await sendBookingEmails(order, settings.admin_emails);
  return { ok: true, order };
}

async function sendBookingEmails(order: OrderRow, adminEmails: string[]) {
  const pickupDate = formatDate(order.pickup_date);
  const win = windowLabel(order.window);

  if (order.email) {
    const link = await createLoginLink({ email: order.email, purpose: "customer", redirectTo: `/order/${order.id}` });
    await sendEmail({
      to: order.email,
      subject: `Pickup request received (order ${orderNumber(order.id)})`,
      template: "customer-booking-confirmation",
      relatedOrderId: order.id,
      react: createElement(CustomerBookingConfirmation, {
        firstName: firstNameOf(order.name),
        orderNumber: orderNumber(order.id),
        pickupDate,
        windowLabel: win,
        bags: order.estimated_bags === 1 ? "Under 2 bags" : `${order.estimated_bags} bags`,
        rush: order.rush,
        rushReturn: order.rush ? rushReturnLabel(order.pickup_date, new Date()) : null,
        estimatedTotal: formatCents(order.total_cents),
        statusUrl: link.url,
        ttlMinutes: LINK_TTL_MINUTES.customer,
        state: order.status as "pending" | "waiting_for_runners" | "pending_out_of_area",
      }),
    });
  }

  // Every booking alerts the admins. One outside the service area gets the out-of-area email instead,
  // which asks the admin to act, so admins get one email per booking either way.
  if (order.status !== "pending_out_of_area") await alertAdminsNewBooking(order, adminEmails);

  if (order.status === "pending_out_of_area") {
    for (const admin of adminEmails) {
      await sendEmail({
        to: admin,
        subject: `Booking outside the service area: ZIP ${order.zip}`,
        template: "admin-out-of-area",
        relatedOrderId: order.id,
        react: createElement(AdminOutOfArea, {
          orderNumber: orderNumber(order.id),
          customerName: order.name,
          street: order.street,
          city: order.city,
          zip: order.zip,
          pickupDate,
          adminOrderUrl: `${env.appUrl}/admin/orders/${order.id}`,
        }),
      });
    }
  }

  if (order.status === "pending") await notifyRunnersOfNewOrder(order);
}

/**
 * Emails approved Runners who serve the order's ZIP that a new order is available (first accept wins).
 * Only Runners who finished Stripe payout setup, since only they can accept.
 */
export async function notifyRunnersOfNewOrder(order: OrderRow) {
  const supabase = createServiceClient();
  const settings = await getSettings();
  const { data: runners } = await supabase
    .from("runners")
    .select("id, name, email")
    .eq("status", "approved")
    .eq("stripe_ready", true)
    .contains("service_zips", [order.zip]);
  for (const r of runners ?? []) {
    await sendEmail({
      to: r.email,
      subject: `New pickup available in ${areaForZip(order.zip)}`,
      template: "runner-order-available",
      relatedOrderId: order.id,
      relatedRunnerId: r.id,
      react: createElement(RunnerOrderAvailable, {
        firstName: firstNameOf(r.name),
        area: areaForZip(order.zip),
        zip: order.zip,
        pickupDate: formatDate(order.pickup_date),
        windowLabel: windowLabel(order.window),
        bags: order.estimated_bags,
        rush: order.rush,
        rushReturn: order.rush ? rushReturnLabel(order.pickup_date, new Date()) : null,
        runnerPct: runnerSharePct(settings),
        payoutFormatted: formatCents(order.runner_payout_cents),
        portalUrl: `${env.appUrl}/runner`,
      }),
    });
  }
}
