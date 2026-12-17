"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import useSWR from "swr";
import type { AvailableOrder } from "@/app/concierge/available-data";
import { useLocale, useT } from "@/i18n/client";
import { formatDate, windowLabel } from "@/lib/format";
import { formatCents } from "@/lib/pricing";
import { rushRunnerLine } from "@/lib/rush";
import { acceptOrder } from "./actions";

const fetcher = async (url: string): Promise<{ orders: AvailableOrder[] }> => {
  const res = await fetch(url, { cache: "no-store" });
  if (!res.ok) throw new Error("Could not load orders");
  return res.json();
};

export function AvailableOrders({ initial, canAccept = true, runnerPct }: { initial: AvailableOrder[]; canAccept?: boolean; runnerPct: number }) {
  const router = useRouter();
  const t = useT("runner");
  const locale = useLocale();
  const { data, error, mutate, isValidating } = useSWR("/api/concierge/available", fetcher, {
    refreshInterval: 30_000,
    fallbackData: { orders: initial },
    revalidateOnFocus: true,
  });
  const [hidden, setHidden] = useState<Set<string>>(new Set());
  const [message, setMessage] = useState<string | null>(null);
  const [pendingId, setPendingId] = useState<string | null>(null);
  const [, startTransition] = useTransition();

  const orders = (data?.orders ?? []).filter((o) => !hidden.has(o.id));

  function accept(id: string) {
    setMessage(null);
    setPendingId(id);
    // Optimistic: take it off the list right away; put it back if the claim fails for a reason other than losing the race.
    setHidden((prev) => new Set(prev).add(id));
    startTransition(async () => {
      const result = await acceptOrder(id);
      setPendingId(null);
      if (result.ok) {
        router.push(`/concierge/order/${result.orderId}?notice=${encodeURIComponent(t("acceptedNotice"))}`);
        return;
      }
      setMessage(result.message);
      if (!result.taken && canAccept) {
        setHidden((prev) => {
          const next = new Set(prev);
          next.delete(id);
          return next;
        });
      }
      await mutate();
    });
  }

  return (
    <div>
      <div className="flex items-center justify-between mb-3 text-xs text-muted">
        <span>{t("updatesEvery")}</span>
        <button type="button" onClick={() => mutate()} className="underline" disabled={isValidating}>
          {isValidating ? t("checking") : t("refreshNow")}
        </button>
      </div>
      {message ? (
        <p className="mb-3 rounded-lg border border-gold bg-gold-light px-3 py-2 text-sm" role="alert">
          {message}
        </p>
      ) : null}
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
                <button
                  type="button"
                  className="btn btn-gold w-full mt-3"
                  onClick={() => accept(o.id)}
                  disabled={pendingId !== null}
                >
                  {pendingId === o.id ? t("accepting") : t("accept")}
                </button>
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
