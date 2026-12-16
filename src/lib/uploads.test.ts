import { describe, expect, it } from "vitest";
import { checkFilename, checkUpload, sniffMime } from "./uploads";

const JPG = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0, 0, 0, 0]);
const PNG = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
const PDF = new TextEncoder().encode("%PDF-1.7");
const EXE = new Uint8Array([0x4d, 0x5a, 0x90, 0, 3, 0, 0, 0]);

describe("checkFilename", () => {
  it("accepts normal names", () => {
    expect(checkFilename("license.jpg")).toEqual({ ok: true, ext: "jpg" });
    expect(checkFilename("My Insurance Card.JPEG")).toEqual({ ok: true, ext: "jpg" });
    expect(checkFilename("registration.2026.pdf")).toEqual({ ok: true, ext: "pdf" });
  });

  it("rejects double extensions that hide executables", () => {
    expect(checkFilename("license.exe.jpg").ok).toBe(false);
    expect(checkFilename("scan.php.pdf").ok).toBe(false);
    expect(checkFilename("photo.svg.png").ok).toBe(false);
  });

  it("rejects disallowed extensions, traversal and control characters", () => {
    expect(checkFilename("run.exe").ok).toBe(false);
    expect(checkFilename("../../etc/passwd.jpg").ok).toBe(false);
    expect(checkFilename("a\u0000.jpg").ok).toBe(false);
    expect(checkFilename("noextension").ok).toBe(false);
  });
});

describe("sniffMime", () => {
  it("detects real types from bytes", () => {
    expect(sniffMime(JPG)).toBe("image/jpeg");
    expect(sniffMime(PNG)).toBe("image/png");
    expect(sniffMime(PDF)).toBe("application/pdf");
    expect(sniffMime(EXE)).toBeNull();
  });
});

describe("checkUpload", () => {
  it("rejects a renamed executable", () => {
    const r = checkUpload({ name: "license.jpg", type: "image/jpeg", size: 1000 }, EXE);
    expect(r.ok).toBe(false);
  });

  it("rejects oversized and empty files", () => {
    expect(checkUpload({ name: "a.jpg", type: "image/jpeg", size: 11 * 1024 * 1024 }, JPG).ok).toBe(false);
    expect(checkUpload({ name: "a.jpg", type: "image/jpeg", size: 0 }, JPG).ok).toBe(false);
  });

  it("rejects MIME types outside the allowlist", () => {
    expect(checkUpload({ name: "a.jpg", type: "image/gif", size: 10 }, JPG).ok).toBe(false);
  });

  it("stores the sniffed type", () => {
    expect(checkUpload({ name: "card.png", type: "image/png", size: 10 }, PNG)).toEqual({ ok: true, mime: "image/png", ext: "png" });
  });
});
