"use client";

import { useEffect, useState } from "react";
import { usePathname } from "next/navigation";
import { FLASH_COOKIE, type FlashMessage } from "@/lib/flash";

/**
 * Shows the last admin action's message. The admin layout reads it from the cookie on the server, so it
 * is in the page from the first byte; this component then deletes the cookie (so a reload does not show
 * it again) and hides the message when the admin moves to another page.
 */
export function FlashBanner({ initial }: { initial: FlashMessage | null }) {
  const pathname = usePathname();
  const [shownOn] = useState(pathname);
  const flash = pathname === shownOn ? initial : null;

  useEffect(() => {
    if (initial) document.cookie = `${FLASH_COOKIE}=; Max-Age=0; Path=/admin; SameSite=Lax`;
  }, [initial]);

  if (!flash) return null;
  return (
    <div
      className={
        flash.ok
          ? "mb-5 rounded-lg border border-green-300 bg-green-50 px-4 py-3 text-sm text-green-900"
          : "mb-5 rounded-lg border border-red-300 bg-red-50 px-4 py-3 text-sm text-red-900"
      }
      role={flash.ok ? "status" : "alert"}
    >
      {flash.message}
    </div>
  );
}
