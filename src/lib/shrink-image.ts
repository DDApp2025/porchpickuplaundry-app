// Runs in the browser. Phone cameras make photos of 3 to 8 MB, and the app's host refuses any form post over
// 4.5 MB in all, so four untouched phone photos could never be sent. Each chosen photo is redrawn at most
// 1600 pixels on its long side and saved as a JPEG (about 0.2 to 0.5 MB), which is plenty to read a license or
// an insurance card. PDFs and small images are left alone. If anything goes wrong the original file is kept.

/** Photos at or under this size are sent as they are. */
export const SHRINK_OVER_BYTES = 400 * 1024;
const MAX_SIDE = 1600;
const QUALITY = 0.72;

/** All the files of one form together must stay under this, with room for the other fields. */
export const MAX_FORM_UPLOAD_BYTES = 4 * 1024 * 1024;

export async function shrinkImage(file: File): Promise<File> {
  if (!file.type.startsWith("image/") || file.size <= SHRINK_OVER_BYTES) return file;
  if (typeof document === "undefined" || typeof createImageBitmap !== "function") return file;
  try {
    const bitmap = await createImageBitmap(file);
    const scale = Math.min(1, MAX_SIDE / Math.max(bitmap.width, bitmap.height));
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.round(bitmap.width * scale));
    canvas.height = Math.max(1, Math.round(bitmap.height * scale));
    const ctx = canvas.getContext("2d");
    if (!ctx) return file;
    ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    bitmap.close?.();
    const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/jpeg", QUALITY));
    if (!blob || blob.size === 0 || blob.size >= file.size) return file;
    const base = file.name.replace(/\.[^.]*$/, "") || "photo";
    return new File([blob], `${base}.jpg`, { type: "image/jpeg", lastModified: Date.now() });
  } catch {
    return file;
  }
}

/** Replaces the chosen file of a file input with a smaller copy when it is a large photo. */
export async function shrinkInputFile(input: HTMLInputElement): Promise<void> {
  const file = input.files?.[0];
  if (!file) return;
  const smaller = await shrinkImage(file);
  if (smaller === file) return;
  try {
    const dt = new DataTransfer();
    dt.items.add(smaller);
    input.files = dt.files;
  } catch {
    // Older browsers cannot replace the file: the original is sent.
  }
}

/** The size of every file chosen in a form, added up. */
export function totalUploadBytes(form: HTMLFormElement): number {
  let total = 0;
  for (const input of Array.from(form.querySelectorAll<HTMLInputElement>('input[type="file"]'))) {
    for (const f of Array.from(input.files ?? [])) total += f.size;
  }
  return total;
}
