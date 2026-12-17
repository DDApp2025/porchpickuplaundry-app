/** Cookie that carries the last admin action's message to the next page load (see /admin/act). */
export const FLASH_COOKIE = "ppl_admin_flash";

export type FlashMessage = { ok: boolean; message: string };

export function encodeFlash(m: FlashMessage): string {
  return encodeURIComponent(JSON.stringify({ ok: m.ok, message: m.message.slice(0, 500) }));
}

export function decodeFlash(raw: string | undefined | null): FlashMessage | null {
  if (!raw) return null;
  try {
    const v = JSON.parse(decodeURIComponent(raw)) as Partial<FlashMessage>;
    return typeof v.message === "string" ? { ok: Boolean(v.ok), message: v.message } : null;
  } catch {
    return null;
  }
}
