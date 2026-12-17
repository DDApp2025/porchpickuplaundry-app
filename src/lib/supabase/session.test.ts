import { describe, expect, it } from "vitest";
import { SESSION_MAX_AGE_SECONDS, withSessionLifetime } from "./session";

describe("session cookie lifetime", () => {
  it("writes sign-in cookies with 30 days", () => {
    expect(withSessionLifetime({ path: "/", maxAge: 400 * 86_400 })).toEqual({ path: "/", maxAge: 30 * 86_400 });
    expect(SESSION_MAX_AGE_SECONDS).toBe(2_592_000);
  });
  it("leaves deletions and options without a lifetime alone", () => {
    expect(withSessionLifetime({ path: "/", maxAge: 0 })).toEqual({ path: "/", maxAge: 0 });
    const noLifetime: { path: string; maxAge?: number } = { path: "/" };
    expect(withSessionLifetime(noLifetime)).toEqual({ path: "/" });
    expect(withSessionLifetime(undefined)).toBeUndefined();
  });
});
