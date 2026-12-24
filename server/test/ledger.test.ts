import { test } from "node:test";
import assert from "node:assert/strict";
import { addDays } from "../../shared/dates.ts";
import { balance, neededPerWeek, neverOverdrawn, streak, type Entry } from "../src/ledger.ts";

let nextId = 1;
const entry = (occurred_on: string, amount: number, reverses_id: number | null = null): Entry => ({
  id: nextId++, kind: amount > 0 ? "deposit" : "withdrawal", amount_minor: Math.abs(amount), occurred_on, note: "", reverses_id,
});

test("a withdrawal dated before the money came in is caught", () => {
  const entries = [entry("2026-12-10", 500), entry("2026-12-01", -100)];
  assert.equal(balance(entries), 400); // today looks fine
  assert.equal(neverOverdrawn(entries), false); // 1 December does not
});

test("a deposit and a withdrawal on the same day may come in any order", () => {
  assert.ok(neverOverdrawn([entry("2026-12-01", -100), entry("2026-12-01", 100)]));
});

test("a streak survives until the week is over", () => {
  const monday = "2026-12-21";
  const past = [7, 14, 21].map((n) => entry(addDays(monday, -n), 100));
  assert.deepEqual(streak(past, "2026-12-27"), { current: 3, best: 3, savedThisWeek: false });
  assert.equal(streak(past, "2026-12-28").current, 0);
  assert.deepEqual(streak([...past, entry("2026-12-24", 1)], "2026-12-24"), { current: 4, best: 4, savedThisWeek: true });
});

test("the best streak is remembered, and an undone deposit does not count", () => {
  const entries = ["2026-10-05", "2026-10-12", "2026-10-19", "2026-12-14"].map((d) => entry(d, 100));
  assert.deepEqual(streak(entries, "2026-12-24"), { current: 1, best: 3, savedThisWeek: false });
  const last = entries.at(-1)!;
  assert.equal(streak([...entries, entry(last.occurred_on, -100, last.id)], "2026-12-24").current, 0);
});

test("the weekly amount is always enough", () => {
  const perWeek = neededPerWeek(100_000, 0, "2026-12-24", "2027-01-14")!; // 3 weeks
  assert.equal(perWeek, 33_334);
  assert.ok(perWeek * 3 >= 100_000);
  assert.equal(neededPerWeek(100, 0, "2026-12-24", "2026-12-25"), 100);
  assert.equal(neededPerWeek(100, 100, "2026-12-24", "2027-01-14"), null);
  assert.equal(neededPerWeek(100, 0, "2026-12-24", "2026-12-24"), null);
  assert.equal(neededPerWeek(100, 0, "2026-12-24", null), null);
});
