"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import useSWR from "swr";
import type { AvailableOrder } from "@/app/runner/available-data";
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
  const { data, error, mutate, isValidating } = useSWR("/api/runner/available", fetcher, {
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
        router.push(`/runner/order/${result.orderId}?notice=${encodeURIComponent("Accepted. This order is yours.")}`);
        return;
      }
      setMessage(result.message);
      if (result.message !== "Another Runner just took this one." && canAccept) {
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
        <span>Updates every 30 seconds.</span>
        <button type="button" onClick={() => mutate()} className="underline" disabled={isValidating}>
          {isValidating ? "Checking..." : "Refresh now"}
        </button>
      </div>
      {message ? (
        <p className="mb-3 rounded-lg border border-gold bg-gold-light px-3 py-2 text-sm" role="alert">
          {message}
        </p>
      ) : null}
      {error ? (
        <p className="mb-3 text-sm text-red-800" role="alert">
          We could not refresh the list. We will try again shortly.
        </p>
      ) : null}
      {!orders.length ? (
        <div className="card text-muted" data-testid="no-available-orders">
          No open pickups in your area right now. New ones show up here automatically.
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
                        RUSH
                      </span>
                    ) : null}
                  </p>
                  <p className="text-sm">{formatDate(o.pickup_date)}</p>
                  <p className="text-sm text-muted">{windowLabel(o.window)}</p>
                  <p className="text-sm text-muted">
                    About {o.estimated_bags} bag{o.estimated_bags === 1 ? "" : "s"}
                  </p>
                </div>
                <div className="text-right">
                  <p className="text-xs text-muted">You earn about</p>
                  <p className="text-xl font-semibold text-navy">{formatCents(o.runner_payout_cents)}</p>
                  {o.rush ? <p className="text-xs text-muted">includes the 25 percent rush fee</p> : null}
                </div>
              </div>
              {o.rush ? (
                <p className="mt-3 rounded-lg border border-gold bg-gold-light px-3 py-2 text-sm font-semibold text-navy" data-testid="rush-deadline">
                  {rushRunnerLine(o.pickup_date, new Date())}
                  <span className="block font-normal text-muted">Only accept if you can pick up this morning window and bring it back by 8 PM.</span>
                </p>
              ) : null}
              {canAccept ? (
                <button
                  type="button"
                  className="btn btn-gold w-full mt-3"
                  onClick={() => accept(o.id)}
                  disabled={pendingId !== null}
                >
                  {pendingId === o.id ? "Accepting..." : "Accept"}
                </button>
              ) : (
                <button type="button" className="btn btn-outline w-full mt-3" disabled title="Set up payouts with Stripe first">
                  Accept (set up Stripe payouts first)
                </button>
              )}
            </li>
          ))}
        </ul>
      )}
      <p className="mt-4 text-xs text-muted">
        The customer&apos;s name, phone and address show after you accept. Final pay is set at pickup by the bag count and any specialty items
        (comforters, dog beds, large blankets) you add. Rush orders are marked RUSH: they are picked up in the morning window and must be back the same day by 8 PM. The customer paid 25
        percent extra, and your {runnerPct} percent includes it.
      </p>
    </div>
  );
}
