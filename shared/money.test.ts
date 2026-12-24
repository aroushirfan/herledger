import { test } from "node:test";
import assert from "node:assert/strict";
import { formatMoney, parseAmount, sumMinor, toDecimalString } from "./money.ts";

test("reads the ways people really type an amount", () => {
  const cases: [string, number | null][] = [
    ["1500", 150_000], ["1,500", 150_000], ["1,50,000", 15_000_000], ["12.5", 1250], ["12,50", 1250],
    ["1,500.75", 150_075], [" 2 000 ", 200_000], ["۱۵۰۰", 150_000], ["۱٬۵۰۰٫۵۰", 150_050], ["0.01", 1],
  ];
  for (const [text, minor] of cases) assert.equal(parseAmount(text), minor, text);
});

test("refuses what is ambiguous, negative, zero or absurd", () => {
  for (const text of ["", "0", "0.00", "-5", "1.500", "12.345", "1e5", "abc", "1,5,0", "99999999999", "5 PKR"])
    assert.equal(parseAmount(text), null, text);
});

test("a thousand deposits of 0.10 are exactly 100.00", () => {
  const dime = parseAmount("0.10")!;
  assert.equal(toDecimalString(sumMinor(Array(1000).fill(dime))), "100.00");
  let float = 0;
  for (let i = 0; i < 1000; i++) float += 0.1;
  assert.notEqual(float, 100); // why this module exists
});

test("typing back what we print gives the same amount", () => {
  for (const minor of [1, 9, 10, 99, 100, 101, 123_456_789, 100_000_000_000])
    assert.equal(parseAmount(toDecimalString(minor)), minor);
});

test("shows decimals only when there are some", () => {
  assert.equal(formatMoney(150_000, "EUR"), "€1,500");
  assert.equal(formatMoney(150_050, "EUR"), "€1,500.50");
  assert.match(formatMoney(150_000, "PKR"), /1,500$/);
});

test("refuses a total that is no longer exact", () => {
  assert.throws(() => sumMinor([Number.MAX_SAFE_INTEGER, 1]), RangeError);
});
