// Groups service-area ZIPs into the four areas customers and Linen Concierges know by name.
// The authoritative list of served ZIPs is settings.service_area_zips; areas only make selection easier.

export const AREA_NAMES = ["Las Vegas", "Henderson", "Summerlin", "North Las Vegas"] as const;
export type AreaName = (typeof AREA_NAMES)[number];

const HENDERSON = ["89002", "89011", "89012", "89014", "89015", "89044", "89052", "89074"];
const NORTH_LAS_VEGAS = ["89030", "89031", "89032", "89081", "89084", "89085", "89086"];
// Summerlin area grouping from the playbook appendix, plus 89138 (Summerlin West).
const SUMMERLIN = ["89134", "89135", "89138", "89144", "89145", "89146", "89147", "89148", "89149", "89166"];

export function areaForZip(zip: string): AreaName {
  if (HENDERSON.includes(zip)) return "Henderson";
  if (NORTH_LAS_VEGAS.includes(zip)) return "North Las Vegas";
  if (SUMMERLIN.includes(zip)) return "Summerlin";
  return "Las Vegas";
}

/** Splits the served ZIPs into areas, keeping only ZIPs that are actually served. */
export function groupZipsByArea(servedZips: string[]): Record<AreaName, string[]> {
  const groups: Record<AreaName, string[]> = { "Las Vegas": [], Henderson: [], Summerlin: [], "North Las Vegas": [] };
  for (const zip of [...servedZips].sort()) groups[areaForZip(zip)].push(zip);
  return groups;
}

/** Normalizes a ZIP or ZIP+4 to 5 digits, or returns null. */
export function normalizeZip(value: string | null | undefined): string | null {
  const m = String(value ?? "").trim().match(/^(\d{5})(?:-\d{4})?$/);
  return m ? m[1] : null;
}
