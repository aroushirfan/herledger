import { addDays, daysBetween, weekStart, type IsoDate } from "../../shared/dates.ts";
import { sumMinor } from "../../shared/money.ts";

/** Pure rules for a savings ledger. No database, so every rule is easy to test. */
export interface Entry {
  id: number;
  kind: "deposit" | "withdrawal";
  amount_minor: number;
  occurred_on: IsoDate;
  note: string;
  reverses_id: number | null;
}

const signed = (e: Pick<Entry, "kind" | "amount_minor">) => (e.kind === "deposit" ? e.amount_minor : -e.amount_minor);

export const balance = (entries: Entry[]) => sumMinor(entries.map(signed));

/** The balance at the end of each day that has entries, oldest first. */
export function dailyBalances(entries: Entry[]): { date: IsoDate; minor: number }[] {
  const perDay = new Map<IsoDate, number>();
  for (const e of entries) perDay.set(e.occurred_on, (perDay.get(e.occurred_on) ?? 0) + signed(e));
  let total = 0;
  return [...perDay].sort(([a], [b]) => (a < b ? -1 : 1)).map(([date, change]) => ({ date, minor: (total += change) }));
}

/**
 * False when any day would end below zero. Checking only today's balance is not
 * enough, because an entry can be dated in the past.
 */
export const neverOverdrawn = (entries: Entry[]) => dailyBalances(entries).every((d) => d.minor >= 0);

/** Entries that still count: not an undo, and not undone. */
export function standing(entries: Entry[]): Entry[] {
  const undone = new Set(entries.map((e) => e.reverses_id));
  return entries.filter((e) => e.reverses_id === null && !undone.has(e.id));
}

/**
 * Weeks in a row with at least one deposit. A week that is still running does
 * not break the streak: she has until Sunday.
 */
export function streak(entries: Entry[], today: IsoDate): { current: number; best: number; savedThisWeek: boolean } {
  const weeks = new Set(standing(entries).filter((e) => e.kind === "deposit").map((e) => weekStart(e.occurred_on)));
  const thisWeek = weekStart(today);
  const savedThisWeek = weeks.has(thisWeek);
  let current = 0;
  for (let w = savedThisWeek ? thisWeek : addDays(thisWeek, -7); weeks.has(w); w = addDays(w, -7)) current++;
  let best = 0;
  let length = 0;
  let previous = "";
  for (const w of [...weeks].sort()) {
    length = previous && addDays(previous, 7) === w ? length + 1 : 1;
    best = Math.max(best, length);
    previous = w;
  }
  return { current, best, savedThisWeek };
}

/** What to put aside each week to arrive in time. Rounded up, so it is enough. */
export function neededPerWeek(targetMinor: number, savedMinor: number, today: IsoDate, deadline: IsoDate | null) {
  const left = targetMinor - savedMinor;
  if (!deadline || left <= 0) return null;
  const days = daysBetween(today, deadline);
  if (days <= 0) return null;
  return Math.ceil(left / Math.ceil(days / 7));
}
