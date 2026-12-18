"use client";

import useSWR from "swr";
import type { AvailableOrder } from "@/app/concierge/available-data";
import { useLocale, useT } from "@/i18n/client";
import { formatDate, windowLabel } from "@/lib/format";
import { formatCents } from "@/lib/pricing";
import { rushRunnerLine } from "@/lib/rush";
import { PostForm } from "@/components/action-form";
import { SubmitButton } from "@/components/submit-button";

const fetcher = async (url: string): Promise<{ orders: AvailableOrder[] }> => {
  const res = await fetch(url, { cache: "no-store" });
  if (!res.ok) throw new Error("Could not load orders");
  return res.json();
};

export function AvailableOrders({ initial, canAccept = true, runnerPct }: { initial: AvailableOrder[]; canAccept?: boolean; runnerPct: number }) {
  const t = useT("runner");
  const locale = useLocale();
  const { data, error, mutate, isValidating } = useSWR("/api/concierge/available", fetcher, {
    refreshInterval: 30_000,
    fallbackData: { orders: initial },
    revalidateOnFocus: true,
  });
  const orders = data?.orders ?? [];

  return (
    <div>
      <div className="flex items-center justify-between mb-3 text-xs text-muted">
        <span>{t("updatesEvery")}</span>
        <button type="button" onClick={() => mutate()} className="underline" disabled={isValidating}>
          {isValidating ? t("checking") : t("refreshNow")}
        </button>
      </div>
      {error ? (
        <p className="mb-3 text-sm text-red-800" role="alert">
          {t("refreshError")}
        </p>
      ) : null}
      {!orders.length ? (
        <div className="card text-muted" data-testid="no-available-orders">
          {t("noOpen")}
        </div>
      ) : (
        <ul className="space-y-3">
          {orders.map((o) => (
            <li key={o.id} className="card" data-testid={`available-order-${o.id}`}>
              <div className="flex items-start justify-between gap-3">
                <div>
                  <p className="font-medium text-navy">
                    {o.area} <span className="text-muted font-normal">{o.zip}</span>
                    {o.rush ? (
                      <span className="ml-2 rounded-full bg-gold px-2 py-0.5 text-[0.65rem] font-semibold tracking-[0.12em] text-white align-middle" data-testid="rush-badge">
                        {t("rushBadge")}
                      </span>
                    ) : null}
                  </p>
                  <p className="text-sm">{formatDate(o.pickup_date, locale)}</p>
                  <p className="text-sm text-muted">{windowLabel(o.window, locale)}</p>
                  <p className="text-sm text-muted">
                    {t(o.estimated_bags === 1 ? "aboutBagsOne" : "aboutBagsOther", { n: o.estimated_bags })}
                  </p>
                </div>
                <div className="text-right">
                  <p className="text-xs text-muted">{t("youEarnAbout")}</p>
                  <p className="text-xl font-semibold text-navy">{formatCents(o.runner_payout_cents)}</p>
                  {o.rush ? <p className="text-xs text-muted">{t("includesRushFee")}</p> : null}
                </div>
              </div>
              {o.rush ? (
                <p className="mt-3 rounded-lg border border-gold bg-gold-light px-3 py-2 text-sm font-semibold text-navy" data-testid="rush-deadline">
                  {rushRunnerLine(o.pickup_date, new Date(), locale)}
                  <span className="block font-normal text-muted">{t("rushAcceptOnly")}</span>
                </p>
              ) : null}
              {canAccept ? (
                // A plain form post, like every other Linen Concierge button (see /concierge/act): it works before
                // the page's script has loaded, and the server answers with the order page (or this list with
                // the reason). Accepting with a client-side server action lost clicks made before hydration.
                <PostForm endpoint="/concierge/act" action="accept">
                  <input type="hidden" name="order_id" value={o.id} />
                  <SubmitButton className="btn btn-gold w-full mt-3" pendingLabel={t("accepting")}>
                    {t("accept")}
                  </SubmitButton>
                </PostForm>
              ) : (
                // Item 17: no Accept until the bank account is added; this goes straight to the secure form.
                <a className="btn btn-outline w-full mt-3" href="/concierge/profile/stripe/start" data-testid="accept-needs-bank">
                  {t("acceptNeedsStripe")}
                </a>
              )}
            </li>
          ))}
        </ul>
      )}
      <p className="mt-4 text-xs text-muted">{t("availableHelp", { pct: runnerPct })}</p>
    </div>
  );
}
