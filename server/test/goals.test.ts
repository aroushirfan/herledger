import { test } from "node:test";
import assert from "node:assert/strict";
import { addDays } from "../../shared/dates.ts";
import { startServer, utcToday, uuid } from "./helpers.ts";

const s = await startServer();
const today = utcToday();
type Client = Awaited<ReturnType<typeof s.user>>;

async function newGoal(c: Client, extra = {}) {
  const r = await c.call("POST", "/api/goals", { name: "Laptop", targetMinor: 100_000, currency: "PKR", ...extra });
  assert.equal(r.status, 201, JSON.stringify(r.body));
  return r.body.id as number;
}
const add = (c: Client, goal: number, kind: string, amountMinor: unknown, extra = {}) =>
  c.call("POST", `/api/goals/${goal}/entries`, { kind, amountMinor, occurredOn: today, requestId: uuid(), ...extra });

test("saving, taking out and progress", async () => {
  const c = await s.user("saver");
  const g = await newGoal(c);
  await add(c, g, "deposit", 60_050);
  const r = await add(c, g, "withdrawal", 10_000, { note: "bus" });
  assert.equal(r.body.savedMinor, 50_050);
  assert.equal(r.body.percent, 50);
  assert.equal(r.body.entries.length, 2);
  const over = await add(c, g, "withdrawal", 50_051);
  assert.deepEqual([over.status, over.body.error], [409, "not_enough_saved"]);
});

test("99.999% is not shown as done", async () => {
  const c = await s.user("almost");
  const g = await newGoal(c, { targetMinor: 1_000_000 });
  assert.equal((await add(c, g, "deposit", 999_999)).body.percent, 99);
});

test("a double tap saves once", async () => {
  const c = await s.user("doubletap");
  const g = await newGoal(c);
  const requestId = uuid();
  const both = await Promise.all([add(c, g, "deposit", 500, { requestId }), add(c, g, "deposit", 500, { requestId })]);
  assert.deepEqual(both.map((r) => r.status).sort(), [200, 201]);
  assert.equal((await c.call("GET", `/api/goals/${g}`)).body.savedMinor, 500);
});

test("many withdrawals at once cannot take more than there is", async () => {
  const c = await s.user("race");
  const g = await newGoal(c);
  await add(c, g, "deposit", 1000);
  const results = await Promise.all(Array.from({ length: 10 }, () => add(c, g, "withdrawal", 300)));
  assert.equal(results.filter((r) => r.status === 201).length, 3);
  assert.equal((await c.call("GET", `/api/goals/${g}`)).body.savedMinor, 100);
});

test("undo adds an entry and keeps the history", async () => {
  const c = await s.user("undo");
  const g = await newGoal(c);
  const id = (await add(c, g, "deposit", 700)).body.entries[0].id;
  const undo = (entry: number) => c.call("POST", `/api/goals/${g}/entries/${entry}/reverse`, { requestId: uuid() });
  const r = await undo(id);
  assert.equal(r.body.savedMinor, 0);
  assert.equal(r.body.entries.length, 2);
  assert.equal((await undo(id)).body.error, "already_reversed");
  assert.equal((await undo(r.body.entries.find((e: { reversesId: number }) => e.reversesId).id)).body.error, "already_reversed");
});

test("a deposit that was already spent cannot be undone", async () => {
  const c = await s.user("spent");
  const g = await newGoal(c);
  const id = (await add(c, g, "deposit", 700)).body.entries[0].id;
  await add(c, g, "withdrawal", 600);
  assert.equal((await c.call("POST", `/api/goals/${g}/entries/${id}/reverse`, { requestId: uuid() })).body.error, "not_enough_saved");
});

test("entries cannot be edited, even in the database", () => {
  assert.throws(() => s.db.exec("UPDATE entries SET amount_minor = 1"), /append only/);
});

test("nobody can see or touch another person's goal", async () => {
  const owner = await s.user("owner");
  const other = await s.user("other");
  const g = await newGoal(owner);
  const entry = (await add(owner, g, "deposit", 100)).body.entries[0].id;
  const attempts = [
    other.call("GET", `/api/goals/${g}`),
    other.call("PATCH", `/api/goals/${g}`, { name: "mine" }),
    add(other, g, "withdrawal", 100),
    other.call("POST", `/api/goals/${g}/entries/${entry}/reverse`, { requestId: uuid() }),
  ];
  for (const r of await Promise.all(attempts)) assert.equal(r.status, 404);
  assert.deepEqual((await other.call("GET", "/api/goals")).body, []);
  assert.equal((await s.client().call("GET", "/api/goals")).status, 401);
});

test("strange amounts and dates are refused", async () => {
  const c = await s.user("strange");
  const g = await newGoal(c);
  for (const bad of [0, -5, 1.5, "100", null, 1e15]) assert.equal((await add(c, g, "deposit", bad)).status, 400, String(bad));
  assert.equal((await add(c, g, "deposit", 5, { occurredOn: addDays(today, 3) })).status, 400);
  assert.equal((await add(c, g, "deposit", 5, { occurredOn: "2026-02-30" })).status, 400);
  assert.equal((await c.call("GET", "/api/goals/abc")).status, 400);
});

test("text is stored as text", async () => {
  const c = await s.user("text");
  const name = `<img src=x onerror=alert(1)>'); DROP TABLE goals;--`;
  const g = await newGoal(c, { name });
  assert.equal((await c.call("GET", `/api/goals/${g}`)).body.name, name);
});

test("the summary keeps currencies apart", async () => {
  const c = await s.user("summary");
  await add(c, await newGoal(c), "deposit", 5000);
  await add(c, await newGoal(c, { currency: "EUR" }), "deposit", 70);
  const { body } = await c.call("GET", `/api/summary?today=${today}`);
  assert.deepEqual(body.totals, [{ currency: "PKR", savedMinor: 5000 }, { currency: "EUR", savedMinor: 70 }]);
  assert.equal(body.streak.current, 1);
});

test("deleting an account with undone entries works", async () => {
  const c = await s.user("cascade");
  const g = await newGoal(c);
  const id = (await add(c, g, "deposit", 700)).body.entries[0].id;
  await c.call("POST", `/api/goals/${g}/entries/${id}/reverse`, { requestId: uuid() });
  assert.equal((await c.call("DELETE", "/api/me", { password: "correct horse" })).status, 204);
});
