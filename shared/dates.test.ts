import { test } from "node:test";
import assert from "node:assert/strict";
import { addDays, addMonths, daysBetween, isIsoDate, weekStart } from "./dates.ts";

test("only real calendar dates pass", () => {
  assert.ok(isIsoDate("2028-02-29"));
  for (const d of ["2027-02-29", "2027-13-01", "2027-1-1", "today", "2027-04-31"]) assert.ok(!isIsoDate(d), d);
});

test("a committee that starts on the 31st stays at the month end", () => {
  const start = "2026-12-31";
  assert.deepEqual([0, 1, 2, 3].map((n) => addMonths(start, n)), ["2026-12-31", "2027-01-31", "2027-02-28", "2027-03-31"]);
});

test("weeks start on Monday, also across a new year", () => {
  assert.equal(weekStart("2026-12-24"), "2026-12-21");
  assert.equal(weekStart("2026-12-21"), "2026-12-21");
  assert.equal(weekStart("2027-01-03"), "2026-12-28");
});

test("day arithmetic ignores clock changes", () => {
  assert.equal(addDays("2027-03-27", 2), "2027-03-29");
  assert.equal(daysBetween("2027-03-27", "2027-03-29"), 2);
});
