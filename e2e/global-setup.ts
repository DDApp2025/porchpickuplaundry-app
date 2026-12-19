import { config as loadEnv } from "dotenv";
import { service, stripeReadyColumns } from "./helpers";

// Booking takes payment only when enough Linen Concierges are ready (settings.launch_runner_threshold, src/lib/launch.ts).
// The tests book from the start, so before they run booking is opened: the threshold is set to 1 and one ready
// Linen Concierge is kept, living far from the test ZIPs (Laughlin, 89029) so the tests' own Linen Concierges are the
// ones emailed about their orders. The tests that check the waitlist close booking themselves (a high threshold) and
// put it back (e2e/s21-launch-waitlist.spec.ts).
export const GATE_RUNNER_EMAIL = "e2e-gate-runner@example.com";
export const OPEN_THRESHOLD = 1;

export default async function globalSetup() {
  loadEnv({ path: ".env.local" });
  const db = service();
  await db.from("settings").upsert({ key: "launch_runner_threshold", value: OPEN_THRESHOLD });
  const { data: existing } = await db.from("runners").select("id").eq("email", GATE_RUNNER_EMAIL).maybeSingle();
  if (!existing) {
    const { error } = await db.from("runners").insert({
      name: "Gate Linen Concierge",
      email: GATE_RUNNER_EMAIL,
      phone: "7025550199",
      home_address: { street: "1 Far Away Rd", city: "Laughlin", state: "NV", zip: "89029" },
      service_zips: ["89029"],
      travel_miles: 3,
      status: "approved",
      approved_at: new Date().toISOString(),
      ...stripeReadyColumns("gate"),
    });
    if (error) throw new Error(`gate Linen Concierge: ${error.message}`);
  } else {
    await db.from("runners").update({ status: "approved" }).eq("id", existing.id);
  }
  await db.from("settings").upsert({ key: "launch_ready", value: true });
}
