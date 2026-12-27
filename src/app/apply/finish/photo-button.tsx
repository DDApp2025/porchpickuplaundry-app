"use client";

import { useEffect, useRef, useState } from "react";
import { useT } from "@/i18n/client";
import { shrinkInputFile } from "@/lib/shrink-image";
import { Err } from "../apply-form";
import type { ApplyState } from "../schema";

/**
 * One big "Take a picture of ..." button for step 2 of the Linen Concierge application.
 *
 * A tap opens the phone camera straight away. A small link under it opens the phone's photo list instead, for
 * someone who already has the picture. Both use the same hidden file box (the one the form sends), so the
 * server sees exactly what it saw before. After a picture is in, the button turns green and shows it.
 */
export function PhotoButton({ state, name, number, label }: { state: ApplyState; name: string; number: number; label: string }) {
  const t = useT("apply");
  const inputRef = useRef<HTMLInputElement>(null);
  const [fileName, setFileName] = useState<string | null>(null);
  const [preview, setPreview] = useState<string | null>(null);
  const invalid = Boolean(state.fieldErrors?.[name]);

  const sync = () => {
    const file = inputRef.current?.files?.[0] ?? null;
    setFileName(file ? file.name : null);
    setPreview((old) => {
      if (old) URL.revokeObjectURL(old);
      return file && file.type.startsWith("image/") ? URL.createObjectURL(file) : null;
    });
  };

  // After the server answers, the browser may have emptied the file box: show what is really in it.
  useEffect(sync, [state]);

  const open = (camera: boolean) => {
    const input = inputRef.current;
    if (!input) return;
    if (camera) {
      input.setAttribute("capture", "environment");
      input.setAttribute("accept", "image/jpeg,image/png");
    } else {
      input.removeAttribute("capture");
      input.setAttribute("accept", "image/jpeg,image/png,application/pdf");
    }
    input.click();
  };

  const done = fileName !== null;

  return (
    <div data-testid={`photo-${name}`} data-done={done ? "1" : undefined}>
      <input
        ref={inputRef}
        className="sr-only"
        tabIndex={-1}
        name={name}
        type="file"
        accept="image/jpeg,image/png,application/pdf"
        // The visible button below is what people and screen readers use; this box only holds the file.
        aria-hidden="true"
        onChange={async (e) => {
          // Large phone photos are made smaller in the browser before sending (src/lib/shrink-image.ts).
          await shrinkInputFile(e.currentTarget);
          sync();
        }}
      />
      <button
        type="button"
        onClick={() => open(true)}
        className={`flex w-full items-center gap-4 rounded-2xl border-2 px-4 py-4 text-left text-lg font-semibold ${
          done ? "border-green-700 bg-green-50 text-green-900" : invalid ? "border-red-700 bg-red-50 text-navy" : "border-navy bg-white text-navy"
        }`}
      >
        {preview ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={preview} alt="" className="h-14 w-14 flex-none rounded-lg object-cover" />
        ) : (
          <span
            className={`flex h-14 w-14 flex-none items-center justify-center rounded-full text-2xl ${done ? "bg-green-700 text-white" : "bg-navy text-white"}`}
            aria-hidden="true"
          >
            {done ? "\u2713" : number}
          </span>
        )}
        <span className="flex-1">
          <span className="block">{label}</span>
          {done ? <span className="block text-sm font-normal">{t("photoDone")}</span> : null}
        </span>
        {done && preview ? (
          <span className="flex h-8 w-8 flex-none items-center justify-center rounded-full bg-green-700 text-white" aria-hidden="true">
            {"\u2713"}
          </span>
        ) : null}
      </button>
      <button type="button" onClick={() => open(false)} className="mt-1 px-1 text-sm text-navy underline">
        {t("photoPick")}
      </button>
      <Err state={state} name={name} />
    </div>
  );
}
