/**
 * Fills the database with one demo account. Everything goes through the real
 * API, so the demo data follows the same rules as a real user's.
 *   npm run seed                 local file data/herledger.db
 *   DB_PATH=other.db npm run seed
 */
import type { AddressInfo } from "node:net";
import { resolve } from "node:path";
import { createApp } from "../server/src/app.ts";
import { openDb } from "../server/src/db.ts";
import { addDays, addMonths, localToday } from "../shared/dates.ts";

const demo = { email: "demo@herledger.test", password: "demo savings book", displayName: "Amna", currency: "PKR", locale: "en" };
const db = openDb(process.env.DB_PATH ?? resolve(import.meta.dirname, "../data/herledger.db"));
db.prepare("DELETE FROM users WHERE email = ?").run(demo.email);

const server = createApp(db).listen(0, "127.0.0.1");
await new Promise((r) => server.once("listening", r));
const base = `http://127.0.0.1:${(server.address() as AddressInfo).port}/api`;
let cookie = "";
async function call(method: string, path: string, body: unknown) {
  const res = await fetch(base + path, { method, headers: { "Content-Type": "application/json", cookie }, body: JSON.stringify(body) });
  cookie ||= res.headers.get("set-cookie")?.split(";")[0] ?? "";
  const data = await res.json();
  if (!res.ok) throw new Error(`${method} ${path}: ${JSON.stringify(data)}`);
  return data;
}

const today = localToday();
await call("POST", "/auth/register", demo);

async function goal(name: string, target: number, deadline: string | null, lines: [weeksAgo: number, rupees: number, note: string][]) {
  const g = await call("POST", "/goals", { name, targetMinor: target * 100, currency: "PKR", deadline });
  for (const [weeksAgo, rupees, note] of lines)
    await call("POST", `/goals/${g.id}/entries`, {
      kind: rupees > 0 ? "deposit" : "withdrawal", amountMinor: Math.abs(rupees) * 100,
      occurredOn: addDays(today, -7 * weeksAgo), note, requestId: crypto.randomUUID(),
    });
  return g;
}
const laptop = await goal("Laptop for my course", 120_000, addDays(today, 7 * 16), [
  [14, 6000, "Tutoring"], [13, 4000, "Tutoring"], [12, 5500, ""], [11, 3000, "Eid money"], [9, 8000, "Sewing order"],
  [8, 4000, "Tutoring"], [7, 4500, ""], [6, -7000, "Medicine for Ammi"], [5, 6000, "Tutoring"], [4, 6500, "Two sewing orders"],
  [3, 5000, ""], [2, 7000, "Tutoring"], [1, 5000, "Tutoring"], [0, 4500, "Sewing order"],
]);
const slip = await call("POST", `/goals/${laptop.id}/entries`, { kind: "deposit", amountMinor: 4_500_000, occurredOn: today, note: "Typed a zero too many", requestId: crypto.randomUUID() });
await call("POST", `/goals/${laptop.id}/entries/${slip.entries[0].id}/reverse`, { requestId: crypto.randomUUID() });
await goal("Emergency money", 50_000, null, [[10, 10_000, "From my committee"], [5, 8000, ""], [2, 13_000, ""]]);

const committee = await call("POST", "/committees", {
  name: "Mohalla committee", contributionMinor: 500_000, currency: "PKR", frequency: "monthly", startDate: addMonths(addDays(today, 6), -3),
  members: ["Bushra", "Farah", "Sadia", "Amna", "Nida", "Rabia", "Zainab", "Hina"].map((name) => ({ name, isSelf: name === "Amna" })),
});
const ids: number[] = committee.members.map((m: { id: number }) => m.id);
for (let round = 1; round <= 4; round++) {
  const paidOn = [addMonths(committee.startDate, round - 1), today].sort()[0]!;
  for (const id of round < 4 ? ids : [ids[0], ids[2], ids[3], ids[4], ids[6]])
    await call("PUT", `/committees/${committee.id}/rounds/${round}/payments/${id}`, { paid: true, paidOn });
  if (round < 4) await call("POST", `/committees/${committee.id}/rounds/${round}/payout`, { paidOn });
}
server.close();
server.closeAllConnections();
db.close();
console.log(`Demo account ready: ${demo.email} / ${demo.password}`);
