import "server-only";
import type { Locale } from "@/i18n/config";
import { createClient } from "@/lib/supabase/server";
import { createServiceClient } from "@/lib/supabase/service";

// Saving each person's language (LAUNCH_PLAN.md item 13) so their emails are sent in it.
// These writes never throw: a language that cannot be saved must not break an application, a booking
// or the switch (for example before the database has the language columns).

/** Saves the language on a Linen Concierge. */
export async function saveRunnerLanguage(runnerId: string, locale: Locale) {
  const { error } = await createServiceClient().from("runners").update({ language: locale }).eq("id", runnerId);
  if (error) console.error("[language] could not save the Linen Concierge's language", error.message);
}

/** Saves the language on an order. */
export async function saveOrderLanguage(orderId: string, locale: Locale) {
  const { error } = await createServiceClient().from("orders").update({ language: locale }).eq("id", orderId);
  if (error) console.error("[language] could not save the order's language", error.message);
}

/** Called by the language switch: updates the signed-in Linen Concierge, or the signed-in customer's unfinished orders. */
export async function saveLanguageForSignedInUser(locale: Locale) {
  try {
    const supabase = await createClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();
    if (!user) return;
    const service = createServiceClient();
    const { data: runner } = await service.from("runners").select("id").eq("profile_id", user.id).maybeSingle();
    if (runner) {
      await saveRunnerLanguage(runner.id, locale);
      return;
    }
    if (!user.email) return;
    const { error } = await service
      .from("orders")
      .update({ language: locale })
      .ilike("email", user.email)
      .not("status", "in", "(completed,canceled,no_show)");
    if (error) console.error("[language] could not save the customer's language", error.message);
  } catch (e) {
    console.error("[language] could not save the language", e);
  }
}
