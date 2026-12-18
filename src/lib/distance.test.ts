import { describe, expect, it } from "vitest";
import { haversineMiles, homeZipOf, isWithin, milesBetweenZips, parseTravelMiles, runnersToAlert, splitByDistance, zipCenter } from "./distance";

describe("haversineMiles", () => {
  it("is zero for the same point", () => {
    expect(haversineMiles([36.17, -115.14], [36.17, -115.14])).toBe(0);
  });
  it("matches a known distance: one degree of latitude is about 69.1 miles", () => {
    expect(haversineMiles([36, -115], [37, -115])).toBeCloseTo(69.09, 1);
  });
  it("uses [latitude, longitude] in that order (not swapped)", () => {
    // One degree of longitude at 36 degrees north is shorter than one of latitude (about 55.9 miles).
    expect(haversineMiles([36, -115], [36, -114])).toBeCloseTo(55.9, 0);
  });
  it("is symmetric", () => {
    const a = [36.08017, -115.29702] as const;
    const b = [36.17255, -115.12223] as const;
    expect(haversineMiles(a, b)).toBeCloseTo(haversineMiles(b, a), 10);
  });
});

describe("ZIP distances", () => {
  it("knows Las Vegas ZIP centers", () => {
    expect(zipCenter("89101")).toEqual([36.17255, -115.12223]);
    expect(zipCenter("89148-1234")).toEqual([36.08017, -115.29702]);
  });
  it("rounds to one decimal", () => {
    const m = milesBetweenZips("89101", "89148")!;
    expect(m).toBe(Math.round(m * 10) / 10);
    expect(m).toBeGreaterThan(10);
    expect(m).toBeLessThan(15);
  });
  it("is 0 for the same ZIP and null when a ZIP is unknown", () => {
    expect(milesBetweenZips("89101", "89101")).toBe(0);
    expect(milesBetweenZips("89101", "89158")).toBeNull();
    expect(milesBetweenZips(null, "89101")).toBeNull();
    expect(milesBetweenZips("abc", "89101")).toBeNull();
  });
  it("reads the home ZIP from the stored address", () => {
    expect(homeZipOf({ zip: "89101" })).toBe("89101");
    expect(homeZipOf({ zip: "89101-0001" })).toBe("89101");
    expect(homeZipOf({})).toBeNull();
    expect(homeZipOf(null)).toBeNull();
  });
});

describe("travel choices", () => {
  it("accepts only 3, 5, 10 and 15", () => {
    expect(parseTravelMiles("3")).toBe(3);
    expect(parseTravelMiles(15)).toBe(15);
    expect(parseTravelMiles("7")).toBeNull();
    expect(parseTravelMiles("")).toBeNull();
    expect(parseTravelMiles(null)).toBeNull();
  });
  it("counts the exact distance as within, and unknown as never within", () => {
    expect(isWithin(5, 5)).toBe(true);
    expect(isWithin(5.1, 5)).toBe(false);
    expect(isWithin(null, 15)).toBe(false);
  });
});

describe("splitByDistance", () => {
  const items = [
    { id: "a", miles: 4 },
    { id: "b", miles: null },
    { id: "c", miles: 1.5 },
    { id: "d", miles: 12 },
    { id: "e", miles: 1.5 },
    { id: "f", miles: 6 },
  ];
  it("puts pickups within the distance first, nearest first, keeping the original order on ties", () => {
    const { within, outside } = splitByDistance(items, 5);
    expect(within.map((x) => x.id)).toEqual(["c", "e", "a"]);
    expect(outside.map((x) => x.id)).toEqual(["f", "d", "b"]);
  });
  it("never drops a pickup", () => {
    const { within, outside } = splitByDistance(items, 3);
    expect(within.length + outside.length).toBe(items.length);
  });
});

describe("runnersToAlert", () => {
  const home = { id: "home", travel_miles: 10, home_address: { zip: "89101" } };
  const far = { id: "far", travel_miles: 3, home_address: { zip: "89148" } };
  const unknown = { id: "unknown", travel_miles: 15, home_address: {} };
  it("alerts only those whose distance covers the pickup", () => {
    expect(runnersToAlert([home, far, unknown], "89104").map((r) => r.id)).toEqual(["home"]);
  });
  it("alerts everyone when nobody's distance covers it", () => {
    expect(runnersToAlert([home, far, unknown], "89158").map((r) => r.id)).toEqual(["home", "far", "unknown"]);
  });
});
