/**
 * Calendar dates as YYYY-MM-DD text. A saving happens "on Friday", not at an
 * instant, so there are no time zones in the ledger. All arithmetic is in UTC,
 * where every day has 24 hours.
 */
export type IsoDate = string;
const DAY = 86_400_000;

export function isIsoDate(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const t = Date.parse(`${value}T00:00:00Z`);
  return !Number.isNaN(t) && new Date(t).toISOString().slice(0, 10) === value;
}

const toDays = (d: IsoDate) => Date.parse(`${d}T00:00:00Z`) / DAY;
const fromDays = (n: number): IsoDate => new Date(n * DAY).toISOString().slice(0, 10);

export const addDays = (d: IsoDate, n: number): IsoDate => fromDays(toDays(d) + n);
export const daysBetween = (from: IsoDate, to: IsoDate): number => toDays(to) - toDays(from);

/** Adds months and keeps the day, or uses the last day of a shorter month. */
export function addMonths(d: IsoDate, n: number): IsoDate {
  const [y, m, day] = d.split("-").map(Number) as [number, number, number];
  const lastDay = new Date(Date.UTC(y, m - 1 + n + 1, 0)).getUTCDate();
  return new Date(Date.UTC(y, m - 1 + n, Math.min(day, lastDay))).toISOString().slice(0, 10);
}

/** The Monday of the week that contains the date. */
export function weekStart(d: IsoDate): IsoDate {
  const n = toDays(d);
  return fromDays(n - ((n + 3) % 7)); // 1 Jan 1970 was a Thursday
}

/** Today in the user's own time zone. */
export function localToday(now = new Date()): IsoDate {
  const p = (n: number) => String(n).padStart(2, "0");
  return `${now.getFullYear()}-${p(now.getMonth() + 1)}-${p(now.getDate())}`;
}
