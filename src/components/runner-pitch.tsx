import Link from "next/link";
import type { ReactNode } from "react";

// Runner recruiting copy (LAUNCH_PLAN.md Part A item 1), used on / (full) and /apply (short).
// Every number is computed from settings by runnerPitchNumbers() so the page always matches real pricing.
// Runners are independent contractors: this copy avoids "job", "employee", "hire" and "shift schedule".

export type RunnerPitchNumbers = {
  /** Runner's share of each order, in percent (100 minus the platform fee percent). */
  runnerPct: number;
  /** Runner's pay on a standard order of the minimum number of bags, formatted like $60.20. */
  standardPay: string;
  /** Bags in a standard order (the minimum). */
  standardBags: number;
  /** Rush surcharge, in percent. */
  rushPct: number;
};

function Icon({ children }: { children: ReactNode }) {
  return (
    <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-gold-light text-gold" aria-hidden="true">
      <svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
        {children}
      </svg>
    </span>
  );
}

const ICONS = {
  clock: (
    <>
      <circle cx="12" cy="12" r="9" />
      <path d="M12 7v5l3 2" />
    </>
  ),
  home: (
    <>
      <path d="M3 11l9-7 9 7" />
      <path d="M5 10v10h14V10" />
      <path d="M10 20v-6h4v6" />
    </>
  ),
  pin: (
    <>
      <path d="M12 21s-7-6.2-7-11a7 7 0 0 1 14 0c0 4.8-7 11-7 11z" />
      <circle cx="12" cy="10" r="2.5" />
    </>
  ),
  tag: (
    <>
      <path d="M3 12V4h8l10 10-8 8L3 12z" />
      <circle cx="7.5" cy="8.5" r="1.5" />
    </>
  ),
  bank: (
    <>
      <path d="M3 10l9-6 9 6" />
      <path d="M5 10v8M9.5 10v8M14.5 10v8M19 10v8" />
      <path d="M3 20h18" />
    </>
  ),
  up: (
    <>
      <path d="M4 17l6-6 4 4 6-7" />
      <path d="M15 8h5v5" />
    </>
  ),
};

export function benefits(n: RunnerPitchNumbers) {
  return [
    { icon: ICONS.clock, title: "Work when you want.", body: "No shifts and no minimum hours. Accept only the orders that fit your day." },
    { icon: ICONS.home, title: "Earn from home.", body: "The washing and folding happen at your place, around your life." },
    { icon: ICONS.pin, title: "Stay close to home.", body: "You choose the neighborhoods you serve, so the drives are short." },
    { icon: ICONS.tag, title: "Know your pay up front.", body: "You see what an order pays before you accept it." },
    { icon: ICONS.bank, title: "Paid straight to your bank.", body: "Stripe sends your earnings after the order is delivered and paid." },
    { icon: ICONS.up, title: "Earn more on bigger orders.", body: `Rush orders pay ${n.rushPct}% more. Comforters and blankets pay extra.` },
  ];
}

export const STEPS = ["Apply in about 10 minutes.", "We review your application within 2 business days.", "Start accepting orders near you."];

export const NEEDS = ["A car and car insurance", "A driver's license", "A washer and dryer at home", "A smartphone"];

/** Full-width navy advertisement: label, headline, line, Apply now, small line, and the three stats. */
export function RunnerHero({ n, applyHref, compact = false }: { n: RunnerPitchNumbers; applyHref: string; compact?: boolean }) {
  const stats = [
    { number: n.standardPay, label: `Your pay on a standard ${n.standardBags}-bag order` },
    { number: `${n.runnerPct}%`, label: "Of every order goes to you" },
    { number: "$0", label: "To join. No fees and no quotas." },
  ];
  return (
    <section className="bg-navy text-cream border-b-4 border-gold" data-testid="runner-hero">
      <div className={`mx-auto max-w-5xl px-4 text-center ${compact ? "py-8 sm:py-10" : "py-12 sm:py-16"}`}>
        <p className="text-gold uppercase tracking-[0.25em] text-xs font-semibold mb-3">BECOME A RUNNER</p>
        <h1 className={`font-display text-cream mb-4 ${compact ? "text-3xl sm:text-4xl" : "text-4xl sm:text-6xl"}`}>Get paid to do laundry from home.</h1>
        <p className="mx-auto max-w-2xl text-cream/90 text-base sm:text-lg mb-7">
          Pick up laundry from your neighbors, wash and fold it with your own washer and dryer, and bring it back. You keep {n.runnerPct}% of every order.
        </p>
        <a href={applyHref} className="btn btn-gold btn-lg">
          Apply now
        </a>
        <p className="mt-3 text-sm text-cream/80">Takes about 10 minutes. No cost to join.</p>
        <dl className="mt-10 grid grid-cols-1 gap-6 sm:grid-cols-3">
          {stats.map((s) => (
            <div key={s.label} className="rounded-xl bg-navy-mid/60 px-4 py-5">
              <dt className="sr-only">{s.label}</dt>
              <dd className="font-display text-4xl sm:text-5xl text-gold" data-testid="runner-stat">
                {s.number}
              </dd>
              <dd className="mt-1 text-sm text-cream/90">{s.label}</dd>
            </div>
          ))}
        </dl>
      </div>
    </section>
  );
}

export function BenefitCards({ n }: { n: RunnerPitchNumbers }) {
  return (
    <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
      {benefits(n).map((b) => (
        <li key={b.title} className="card flex gap-3">
          <Icon>{b.icon}</Icon>
          <div>
            <p className="font-medium text-navy">{b.title}</p>
            <p className="text-sm text-muted">{b.body}</p>
          </div>
        </li>
      ))}
    </ul>
  );
}

export function StepsList() {
  return (
    <ol className="space-y-3">
      {STEPS.map((s, i) => (
        <li key={s} className="flex items-center gap-3">
          <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-navy text-cream text-sm font-semibold">{i + 1}</span>
          <span>{s}</span>
        </li>
      ))}
    </ol>
  );
}

export function NeedsList() {
  return (
    <>
      <ul className="space-y-2">
        {NEEDS.map((x) => (
          <li key={x} className="flex gap-2">
            <span className="text-gold font-semibold" aria-hidden="true">
              &#10003;
            </span>
            {x}
          </li>
        ))}
      </ul>
      <p className="mt-3 text-sm text-muted">You use your own fragrance-free detergent and supplies.</p>
    </>
  );
}

export function RunnerSignInLink() {
  return (
    <Link href="/runner/login" className="text-navy underline">
      Runner sign in
    </Link>
  );
}
