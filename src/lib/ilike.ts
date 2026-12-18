/** An exact, case-insensitive pattern for ilike: %, _ and \ in the value (for example an email) match literally. */
export function ilikeExact(value: string): string {
  return value.replace(/[\\%_]/g, (c) => `\\${c}`);
}
