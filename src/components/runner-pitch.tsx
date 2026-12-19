import Link from "next/link";
import type { ReactNode } from "react";
import { getT } from "@/i18n/server";
import type { Translator } from "@/i18n/translate";

// Linen Concierge recruiting copy (LAUNCH_PLAN.md Part A item 1), used on / (full) and /apply (short). The text is in
// src/i18n/messages (namespace pitch), in English and Spanish.
// Every number is computed from settings by runnerPitchNumbers() so the page always matches real pricing.
// Linen Concierges are independent contractors: this copy avoids "job", "employee", "hire" and "shift schedule".

export type RunnerPitchNumbers = {
  /** Linen Concierge's share of each order, in percent (100 minus the platform fee percent). */
  runnerPct: number;
  /** Linen Concierge's pay on a standard order of the minimum number of bags, formatted like $32.38. */
  standardPay: string;
  /** Bags in a standard order (the minimum). */
  standardBags: number;
  /** Linen Concierge's pay for one bag at the regular price, formatted like $16.19. */
  perBagPay: string;
  /** Rush surcharge, in percent (100: Rush pays double). */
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
  heart: <path d="M12 20s-7-4.4-9.2-8.6C1.4 8.6 3.2 5 6.6 5c2 0 3.4 1.1 4.4 2.6h2C14 6.1 15.4 5 17.4 5c3.4 0 5.2 3.6 3.8 6.4C19 15.6 12 20 12 20z" />,
};

export function benefits(n: RunnerPitchNumbers, t: Translator<"pitch">) {
  return [
    { icon: ICONS.clock, title: t("benefit1Title"), body: t("benefit1Body") },
    { icon: ICONS.home, title: t("benefit2Title"), body: t("benefit2Body") },
    { icon: ICONS.pin, title: t("benefit3Title"), body: t("benefit3Body") },
    { icon: ICONS.tag, title: t("benefit4Title"), body: t("benefit4Body") },
    { icon: ICONS.bank, title: t("benefit5Title"), body: t("benefit5Body") },
    { icon: ICONS.up, title: t("benefit6Title"), body: n.rushPct === 100 ? t("benefit6BodyDouble") : t("benefit6Body", { rushPct: n.rushPct }) },
    // Tips: the Linen Concierge keeps 100% (Robert, 2026-12-17; LAUNCH_PLAN.md section 12).
    { icon: ICONS.heart, title: t("benefit7Title"), body: t("benefit7Body") },
  ];
}

const STEP_KEYS = ["step1", "step2", "step3"] as const;
const NEED_KEYS = ["need1", "need2", "need3", "need4", "need5"] as const;

/** Full-width navy advertisement: label, headline, line, Apply now, small line, and the three stats. */
export async function RunnerHero({ n, applyHref, compact = false }: { n: RunnerPitchNumbers; applyHref: string; compact?: boolean }) {
  const t = await getT("pitch");
  const stats = [
    { number: n.standardPay, label: t("statPay", { bags: n.standardBags, perBag: n.perBagPay }) },
    { number: `${n.runnerPct}%`, label: t("statPct") },
    { number: "$0", label: t("statJoin") },
  ];
  return (
    <section className="bg-navy text-cream border-b-4 border-gold" data-testid="runner-hero">
      <div className={`mx-auto max-w-5xl px-4 text-center ${compact ? "py-8 sm:py-10" : "py-12 sm:py-16"}`}>
        <p className="text-gold uppercase tracking-[0.25em] text-xs font-semibold mb-3">{t("label")}</p>
        <h1 className={`font-display text-cream mb-4 ${compact ? "text-3xl sm:text-4xl" : "text-4xl sm:text-6xl"}`}>{t("headline")}</h1>
        <p className="mx-auto max-w-2xl text-cream/90 text-base sm:text-lg mb-7">
          {t("line", { pct: n.runnerPct })}
        </p>
        <a href={applyHref} className="btn btn-gold btn-lg">
          {t("applyNow")}
        </a>
        <p className="mt-3 text-sm text-cream/80">{t("smallLine")}</p>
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
        <p className="mt-5 text-xs text-cream/80" data-testid="bag-definition">
          {(await getT("common"))("bagDefConcierge")}
        </p>
      </div>
    </section>
  );
}

export async function BenefitCards({ n }: { n: RunnerPitchNumbers }) {
  const t = await getT("pitch");
  return (
    <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
      {benefits(n, t).map((b) => (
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

export async function StepsList() {
  const t = await getT("pitch");
  return (
    <ol className="space-y-3">
      {STEP_KEYS.map((k, i) => (
        <li key={k} className="flex items-center gap-3">
          <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-navy text-cream text-sm font-semibold">{i + 1}</span>
          <span>{t(k)}</span>
        </li>
      ))}
    </ol>
  );
}

export async function NeedsList() {
  const t = await getT("pitch");
  return (
    <>
      <ul className="space-y-2">
        {NEED_KEYS.map((k) => (
          <li key={k} className="flex gap-2">
            <span className="text-gold font-semibold" aria-hidden="true">
              &#10003;
            </span>
            {t(k)}
          </li>
        ))}
      </ul>
      <p className="mt-3 text-sm text-muted">{t("detergent")}</p>
    </>
  );
}

export async function RunnerSignInLink() {
  const t = await getT("pitch");
  return (
    <Link href="/concierge/login" className="text-navy underline">
      {t("runnerSignIn")}
    </Link>
  );
}
