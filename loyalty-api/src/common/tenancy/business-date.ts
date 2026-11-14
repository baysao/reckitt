/**
 * Business dates (api.md section 1): business dates are YYYY-MM-DD in
 * Asia/Ho_Chi_Minh. Vietnam has no daylight saving, so a fixed +07:00
 * offset is the whole rule; no tz database is needed.
 */
export const VIETNAM_OFFSET_MINUTES = 7 * 60;

/** The calendar day of the instant in Asia/Ho_Chi_Minh as YYYY-MM-DD. */
export function vietnamDayString(date: Date): string {
  const shifted = new Date(date.getTime() + VIETNAM_OFFSET_MINUTES * 60 * 1000);
  return shifted.toISOString().slice(0, 10);
}

/** [00:00, next 00:00) of the calendar day of the instant in Asia/Ho_Chi_Minh. */
export function vietnamDayBounds(date: Date): { start: Date; end: Date } {
  const shifted = new Date(date.getTime() + VIETNAM_OFFSET_MINUTES * 60 * 1000);
  const utcMidnight = Date.UTC(shifted.getUTCFullYear(), shifted.getUTCMonth(), shifted.getUTCDate());
  const start = new Date(utcMidnight - VIETNAM_OFFSET_MINUTES * 60 * 1000);
  return { start, end: new Date(start.getTime() + 24 * 60 * 60 * 1000) };
}
