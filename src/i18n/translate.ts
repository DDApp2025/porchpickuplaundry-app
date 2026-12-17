// Looks up translated text. Pure, client and server safe, covered by translate.test.ts.

import { DEFAULT_LOCALE, type Locale } from "./config";
import { MESSAGES } from "./messages";
import type { Messages } from "./messages/en";

export type Namespace = keyof Messages;
export type Vars = Record<string, string | number>;
export type Translator<N extends Namespace> = (key: keyof Messages[N] & string, vars?: Vars) => string;

/** Shown instead of text that is missing from every translation file. Tests make sure no page shows it. */
export const MISSING_PREFIX = "[missing:";

/** Replaces {name} placeholders with values. */
export function fill(text: string, vars?: Vars): string {
  if (!vars) return text;
  return text.replace(/\{(\w+)\}/g, (match, name: string) => (name in vars ? String(vars[name]) : match));
}

/** A translator for one namespace. Falls back to English, then to a visible [missing: ...] marker. */
export function translator<N extends Namespace>(locale: Locale, ns: N): Translator<N> {
  const dict = MESSAGES[locale]?.[ns] as Record<string, string> | undefined;
  const fallback = MESSAGES[DEFAULT_LOCALE][ns] as Record<string, string>;
  return (key, vars) => {
    const text = dict?.[key] ?? fallback[key];
    return text === undefined ? `${MISSING_PREFIX} ${String(ns)}.${key}]` : fill(text, vars);
  };
}
