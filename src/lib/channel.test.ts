import { describe, expect, it } from "vitest";
import { channelFrom, cleanChannel, KNOWN_CHANNELS, sortChannels } from "./channel";

describe("channel tags (LAUNCH_PLAN.md section 13 B)", () => {
  it("keeps lowercase letters, digits and hyphens, at most 30 characters", () => {
    expect(cleanChannel("NextDoor-Ad")).toBe("nextdoor-ad");
    expect(cleanChannel(" FB_Groups!! 2026 ")).toBe("fbgroups2026");
    expect(cleanChannel("a".repeat(40))).toBe("a".repeat(30));
    expect(cleanChannel("!!!")).toBeNull();
    expect(cleanChannel(undefined)).toBeNull();
    expect(cleanChannel(42)).toBeNull();
  });

  it("uses the form field, else the visit cookie, else direct", () => {
    expect(channelFrom("google", "craigslist")).toBe("google");
    expect(channelFrom("", "craigslist")).toBe("craigslist");
    expect(channelFrom("***", undefined)).toBe("direct");
    expect(channelFrom(undefined, undefined)).toBe("direct");
  });

  it("lists the known tags first, then direct, then others alphabetically", () => {
    expect(sortChannels(["zeta", "alpha", "google"])).toEqual([...KNOWN_CHANNELS, "direct", "alpha", "zeta"]);
  });
});
