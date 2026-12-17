import "server-only";

/**
 * Result of an admin form action, shown in the page's message banner after the page reloads.
 * `href` names another view to load instead of the current one (for example another payout week).
 * `id` makes every result distinct, so the same message twice still shows.
 */
export type ActionResult = { ok: boolean; message: string; href?: string; id: number };

/**
 * Thrown to finish an action with a message, keeping the old "this call never returns" control flow.
 *
 * Why admin actions work this way (blank-page fix, 2026-12-16, see RUNLOG): in production builds a
 * React transition that applies a server action's refreshed page sometimes never finishes. With
 * redirect() that left the page blank; with revalidatePath() it left the button stuck on "Saving...".
 * So actions neither redirect nor revalidate: they only return a message, and <ActionForm> loads the
 * page again with a normal browser navigation, which always renders fresh data.
 */
class ActionOutcome extends Error {
  constructor(readonly result: Omit<ActionResult, "id">) {
    super(result.message);
  }
}

export function succeed(message: string, href?: string): never {
  throw new ActionOutcome({ ok: true, message, href });
}

export function fail(message: string, href?: string): never {
  throw new ActionOutcome({ ok: false, message, href });
}

/**
 * Runs an action body that ends by calling succeed() or fail() and returns the message.
 * Any other error (including the redirect to the sign-in page when the session has ended) is
 * passed on; <ActionForm> answers it by reloading the page.
 */
export async function runAction(body: () => Promise<void>): Promise<ActionResult> {
  try {
    await body();
    throw new ActionOutcome({ ok: true, message: "Saved." });
  } catch (e) {
    if (!(e instanceof ActionOutcome)) throw e;
    return { ...e.result, id: Date.now() + Math.random() };
  }
}
