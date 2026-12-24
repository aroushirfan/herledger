import { test } from "node:test";
import assert from "node:assert/strict";
import { drawLots, dueDate } from "../src/committee.ts";
import { startServer, utcToday } from "./helpers.ts";

const s = await startServer();
const today = utcToday();
type Client = Awaited<ReturnType<typeof s.user>>;
interface View {
  id: number; currentRound: number; finished: boolean; potMinor: number;
  members: { id: number; name: string; turn: number; positionMinor: number; paidInMinor: number; receivedMinor: number }[];
  rounds: { round: number; receiverId: number; late: boolean; collectedMinor: number; paidOutOn: string | null }[];
}

async function create(c: Client, extra = {}): Promise<View> {
  const r = await c.call("POST", "/api/committees", {
    name: "Family", contributionMinor: 500_000, currency: "PKR", frequency: "monthly", startDate: today,
    members: [{ name: "Amna", isSelf: true }, { name: "Bushra" }, { name: "Sadia" }], ...extra,
  });
  assert.equal(r.status, 201, JSON.stringify(r.body));
  return r.body;
}
const pay = (c: Client, id: number, round: number, member: number, paid = true) =>
  c.call("PUT", `/api/committees/${id}/rounds/${round}/payments/${member}`, { paid, paidOn: today });
const payout = (c: Client, id: number, round: number) =>
  c.call("POST", `/api/committees/${id}/rounds/${round}/payout`, { paidOn: today });

test("a whole committee: everyone ends with exactly what she paid in", async () => {
  const c = await s.user("full");
  let view = await create(c);
  assert.equal(view.potMinor, 1_500_000);
  for (let round = 1; round <= 3; round++) {
    for (const m of view.members) await pay(c, view.id, round, m.id);
    const r = await payout(c, view.id, round);
    assert.equal(r.status, 201);
    view = r.body;
    assert.equal(view.members.reduce((sum, m) => sum + m.positionMinor, 0), 0, "money neither appears nor disappears");
  }
  assert.ok(view.finished);
  for (const m of view.members) assert.deepEqual([m.paidInMinor, m.receivedMinor], [1_500_000, 1_500_000]);
});

test("after round one the first receiver owes and the others are owed", async () => {
  const c = await s.user("positions");
  const view = await create(c);
  for (const m of view.members) await pay(c, view.id, 1, m.id);
  const after: View = (await payout(c, view.id, 1)).body;
  assert.deepEqual(after.members.map((m) => m.positionMinor), [-1_000_000, 500_000, 500_000]);
});

test("the pot is only handed over when everyone has paid, and in order", async () => {
  const c = await s.user("order");
  const view = await create(c);
  await pay(c, view.id, 1, view.members[0]!.id);
  assert.equal((await payout(c, view.id, 1)).body.error, "pot_not_full");
  assert.equal((await payout(c, view.id, 2)).body.error, "wrong_round");
  assert.equal((await payout(c, view.id, 4)).status, 404);
});

test("ticking a payment twice counts once, and it can be unticked", async () => {
  const c = await s.user("tick");
  const view = await create(c);
  const amna = view.members[0]!.id;
  await pay(c, view.id, 1, amna);
  assert.equal((await pay(c, view.id, 1, amna)).body.rounds[0].collectedMinor, 500_000);
  assert.equal((await pay(c, view.id, 1, amna, false)).body.rounds[0].collectedMinor, 0);
});

test("a finished round is closed until its payout is taken back", async () => {
  const c = await s.user("closed");
  const view = await create(c);
  for (const m of view.members) await pay(c, view.id, 1, m.id);
  await payout(c, view.id, 1);
  const first = view.members[0]!.id;
  assert.equal((await pay(c, view.id, 1, first, false)).body.error, "round_closed");
  assert.equal((await c.call("DELETE", `/api/committees/${view.id}/rounds/1/payout`)).body.currentRound, 1);
  assert.equal((await pay(c, view.id, 1, first, false)).status, 200);
});

test("members can trade turns, but not once a pot is handed over", async () => {
  const c = await s.user("swap");
  const view = await create(c);
  const [a, b, d] = view.members.map((m) => m.id) as [number, number, number];
  const swap = (memberA: number, memberB: number) => c.call("POST", `/api/committees/${view.id}/swap`, { memberA, memberB });
  assert.deepEqual((await swap(a, d)).body.members.map((m: { name: string }) => m.name), ["Sadia", "Bushra", "Amna"]);
  for (const m of view.members) await pay(c, view.id, 1, m.id);
  await payout(c, view.id, 1);
  assert.equal((await swap(d, a)).body.error, "round_closed");
  assert.equal((await swap(a, b)).status, 200);
  assert.equal((await swap(a, a)).status, 404);
});

test("rounds that are past their date and not full are late", async () => {
  const c = await s.user("late");
  const view = await create(c, { startDate: "2026-01-31", frequency: "weekly" });
  assert.deepEqual(view.rounds.map((r) => r.late), [true, true, true]);
  assert.equal(dueDate({ frequency: "monthly", start_date: "2026-01-31" }, 2), "2026-02-28");
});

test("drawing lots keeps everyone and gives each order the same chance", () => {
  const counts = new Map<string, number>();
  for (let i = 0; i < 6000; i++) {
    const key = drawLots(["a", "b", "c"]).join("");
    counts.set(key, (counts.get(key) ?? 0) + 1);
  }
  assert.equal(counts.size, 6);
  for (const n of counts.values()) assert.ok(n > 800 && n < 1200, String(n)); // 1000 expected, 6 sigma is 173
});

test("nobody can see or change another person's committee", async () => {
  const owner = await s.user("c-owner");
  const other = await s.user("c-other");
  const mine = await create(owner);
  const theirs = await create(other);
  assert.equal((await other.call("GET", `/api/committees/${mine.id}`)).status, 404);
  assert.equal((await pay(other, mine.id, 1, mine.members[0]!.id)).status, 404);
  assert.equal((await pay(other, theirs.id, 1, mine.members[0]!.id)).status, 404, "a member of another committee");
  assert.equal((await other.call("DELETE", `/api/committees/${mine.id}`)).status, 404);
});

test("the export holds her data and nobody else's", async () => {
  const c = await s.user("export");
  await create(c, { name: "Only mine" });
  const { body, headers } = await c.call("GET", "/api/me/export");
  assert.match(headers.get("content-disposition")!, /herledger-export\.json/);
  assert.equal(body.committees.length, 1);
  assert.equal(body.members.length, 3);
  assert.ok(!JSON.stringify(body).includes("password_hash"));
});

test("two members with the same name, or two selves, are refused", async () => {
  const c = await s.user("dupes");
  const bad = [[{ name: "Ali" }, { name: "ali" }], [{ name: "A", isSelf: true }, { name: "B", isSelf: true }], [{ name: "Alone" }]];
  for (const members of bad)
    assert.equal((await c.call("POST", "/api/committees", { name: "x", contributionMinor: 1, currency: "PKR", frequency: "weekly", startDate: today, members })).status, 400);
});
