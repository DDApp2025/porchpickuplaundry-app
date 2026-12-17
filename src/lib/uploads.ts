// Upload checks for Linen Concierge documents: filename filtering, MIME allowlist and file signature sniffing.
// Pure functions (no I/O), covered by uploads.test.ts.

export const MAX_UPLOAD_BYTES = 10 * 1024 * 1024;

export const ALLOWED_TYPES = {
  "image/jpeg": "jpg",
  "image/png": "png",
  "application/pdf": "pdf",
} as const;

export type AllowedMime = keyof typeof ALLOWED_TYPES;

// Extensions that can carry executable or scriptable content. A filename containing any of these as an
// extension segment (for example "license.exe.jpg" or "scan.php.pdf") is rejected.
const DANGEROUS_EXTENSIONS = new Set([
  "exe", "dll", "com", "bat", "cmd", "msi", "msp", "scr", "pif", "cpl", "jar", "js", "jse", "mjs", "vbs",
  "vbe", "wsf", "wsh", "ps1", "psm1", "sh", "bash", "php", "phtml", "asp", "aspx", "jsp", "cgi", "pl", "py",
  "rb", "html", "htm", "xhtml", "svg", "hta", "lnk", "reg", "iso", "img", "dmg", "app", "apk", "docm",
  "xlsm", "pptm", "zip", "rar", "7z", "gz", "tar",
]);

const ALLOWED_EXTENSIONS = new Set(["jpg", "jpeg", "png", "pdf"]);

export type UploadCheck = { ok: true; mime: AllowedMime; ext: string } | { ok: false; message: string };

/** Checks the filename for traversal, control characters, and dangerous or double extensions. */
export function checkFilename(name: string): { ok: true; ext: string } | { ok: false; message: string } {
  const trimmed = name.trim();
  if (!trimmed || trimmed.length > 200) return { ok: false, message: "The file name is missing or too long." };
  // Control characters (including null bytes) and path separators are never valid in an upload name.
  for (const ch of trimmed) {
    const code = ch.charCodeAt(0);
    if (code < 32 || code === 127) return { ok: false, message: "The file name contains characters we cannot accept." };
  }
  if (/[\\/]|\.\./.test(trimmed)) {
    return { ok: false, message: "The file name contains characters we cannot accept." };
  }
  const parts = trimmed.toLowerCase().split(".");
  if (parts.length < 2) return { ok: false, message: "Please upload a JPG, PNG or PDF file." };
  const ext = parts[parts.length - 1];
  if (!ALLOWED_EXTENSIONS.has(ext)) return { ok: false, message: "Please upload a JPG, PNG or PDF file." };
  for (const segment of parts.slice(1, -1)) {
    if (DANGEROUS_EXTENSIONS.has(segment)) {
      return { ok: false, message: "That file name looks unsafe. Please rename the file and try again." };
    }
  }
  return { ok: true, ext: ext === "jpeg" ? "jpg" : ext };
}

/** Detects the real file type from its first bytes. */
export function sniffMime(bytes: Uint8Array): AllowedMime | null {
  if (bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) return "image/jpeg";
  if (
    bytes.length >= 8 &&
    bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4e && bytes[3] === 0x47 &&
    bytes[4] === 0x0d && bytes[5] === 0x0a && bytes[6] === 0x1a && bytes[7] === 0x0a
  ) {
    return "image/png";
  }
  if (bytes.length >= 5 && bytes[0] === 0x25 && bytes[1] === 0x50 && bytes[2] === 0x44 && bytes[3] === 0x46 && bytes[4] === 0x2d) {
    return "application/pdf";
  }
  return null;
}

/**
 * Full check for one upload: size, filename, declared MIME type on the allowlist, and the file's real
 * bytes matching an allowed type. The sniffed type is what gets stored.
 */
export function checkUpload(file: { name: string; type: string; size: number }, head: Uint8Array): UploadCheck {
  if (file.size === 0) return { ok: false, message: "The file is empty." };
  if (file.size > MAX_UPLOAD_BYTES) return { ok: false, message: "Each file must be 10 MB or smaller." };
  const name = checkFilename(file.name);
  if (!name.ok) return name;
  if (file.type && !(file.type in ALLOWED_TYPES)) return { ok: false, message: "Please upload a JPG, PNG or PDF file." };
  const sniffed = sniffMime(head);
  if (!sniffed) return { ok: false, message: "That file does not look like a real JPG, PNG or PDF." };
  return { ok: true, mime: sniffed, ext: ALLOWED_TYPES[sniffed] };
}
