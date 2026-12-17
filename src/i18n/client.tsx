"use client";

import { createContext, useContext, useMemo } from "react";
import type { Locale } from "./config";
import { translator, type Namespace } from "./translate";

const LocaleContext = createContext<Locale>("en");

/** Gives client components the request's language (set once in the root layout). */
export function I18nProvider({ locale, children }: { locale: Locale; children: React.ReactNode }) {
  return <LocaleContext.Provider value={locale}>{children}</LocaleContext.Provider>;
}

export function useLocale(): Locale {
  return useContext(LocaleContext);
}

/** A translator for one namespace in the current language. */
export function useT<N extends Namespace>(ns: N) {
  const locale = useLocale();
  return useMemo(() => translator(locale, ns), [locale, ns]);
}
