// Distance between a Linen Concierge's home and a pickup, from ZIP code center points (src/lib/zip-centers.ts).
// No map service: straight-line ("as the crow flies") miles between the two ZIP centers.

import { ZIP_CENTERS } from "@/lib/zip-centers";
import { normalizeZip } from "@/lib/service-areas";

/** The distances a Linen Concierge can choose, in miles. */
export const TRAVEL_MILES_CHOICES = [3, 5, 10, 15] as const;
export type TravelMiles = (typeof TRAVEL_MILES_CHOICES)[number];
export const DEFAULT_TRAVEL_MILES: TravelMiles = 10;

/** Parses a form value into one of the allowed distances, or null. */
export function parseTravelMiles(value: unknown): TravelMiles | null {
  if (typeof value !== "string" && typeof value !== "number") return null;
  const n = Number(String(value).trim());
  return (TRAVEL_MILES_CHOICES as readonly number[]).includes(n) ? (n as TravelMiles) : null;
}

const EARTH_RADIUS_MILES = 3958.7613;
const toRad = (deg: number) => (deg * Math.PI) / 180;

/** Great-circle distance in miles between two [latitude, longitude] points (haversine). */
export function haversineMiles(a: readonly [number, number], b: readonly [number, number]): number {
  const [lat1, lng1] = a;
  const [lat2, lng2] = b;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) ** 2;
  return 2 * EARTH_RADIUS_MILES * Math.asin(Math.min(1, Math.sqrt(h)));
}

/** The center point of a ZIP, or null when it is not in the table. */
export function zipCenter(zip: string | null | undefined): readonly [number, number] | null {
  const z = normalizeZip(zip);
  return z ? (ZIP_CENTERS[z] ?? null) : null;
}

/** Miles between two ZIPs, rounded to one decimal; null when either ZIP has no center point. */
export function milesBetweenZips(fromZip: string | null | undefined, toZip: string | null | undefined): number | null {
  const a = zipCenter(fromZip);
  const b = zipCenter(toZip);
  if (!a || !b) return null;
  return Math.round(haversineMiles(a, b) * 10) / 10;
}

/** True when a pickup is within the chosen distance. An unknown distance is never "within". */
export function isWithin(miles: number | null, travelMiles: number): boolean {
  return miles !== null && miles <= travelMiles;
}

/** The ZIP of a home address stored as runners.home_address ({ zip }). */
export function homeZipOf(homeAddress: unknown): string | null {
  if (!homeAddress || typeof homeAddress !== "object") return null;
  return normalizeZip((homeAddress as { zip?: unknown }).zip as string | undefined);
}

/**
 * Splits pickups into those within the distance (nearest first) and those outside it (nearest first, unknown
 * distances last). Within each group the original order breaks ties, so callers keep their own ordering rules
 * (for example Rush first, then pickup date) for pickups at the same distance.
 */
export function splitByDistance<T extends { miles: number | null }>(items: T[], travelMiles: number): { within: T[]; outside: T[] } {
  const indexed = items.map((item, i) => ({ item, i }));
  const byMiles = (a: { item: T; i: number }, b: { item: T; i: number }) => {
    const am = a.item.miles ?? Number.POSITIVE_INFINITY;
    const bm = b.item.miles ?? Number.POSITIVE_INFINITY;
    return am === bm ? a.i - b.i : am - bm;
  };
  const within = indexed.filter((x) => isWithin(x.item.miles, travelMiles)).sort(byMiles).map((x) => x.item);
  const outside = indexed.filter((x) => !isWithin(x.item.miles, travelMiles)).sort(byMiles).map((x) => x.item);
  return { within, outside };
}

/** The Linen Concierges to alert about an order in this ZIP: those whose distance covers it, else everyone given. */
export function runnersToAlert<R extends { travel_miles: number; home_address: unknown }>(runners: R[], zip: string): R[] {
  const within = runners.filter((r) => isWithin(milesBetweenZips(homeZipOf(r.home_address), zip), r.travel_miles));
  return within.length ? within : runners;
}
