"use client";

import { useRouter } from "next/navigation";
import { useTransition } from "react";
import { LOCALES, localeName } from "@/i18n/config";
import { useLocale, useT } from "@/i18n/client";
import { setLanguage } from "@/i18n/actions";

/** English | Español, in the top bar of every public page. Remembers the choice and reloads the page text. */
export function LanguageSwitch() {
  const current = useLocale();
  const t = useT("common");
  const router = useRouter();
  const [pending, startTransition] = useTransition();

  function choose(locale: string) {
    if (locale === current || pending) return;
    startTransition(async () => {
      await setLanguage(locale);
      document.documentElement.lang = locale;
      router.refresh();
    });
  }

  return (
    <div className="flex items-center rounded-full border border-cream/40 text-sm shrink-0" role="group" aria-label={t("languageLabel")} data-testid="language-switch">
      {LOCALES.map((l, i) => (
        <span key={l} className="flex items-center">
          {i > 0 ? <span className="text-cream/50" aria-hidden="true">|</span> : null}
          <button
            type="button"
            lang={l}
            onClick={() => choose(l)}
            aria-pressed={l === current}
            className={`px-3 py-1.5 min-h-[36px] rounded-full ${l === current ? "font-semibold text-gold" : "text-cream/90 hover:text-cream"}`}
          >
            {localeName(l)}
          </button>
        </span>
      ))}
    </div>
  );
}
