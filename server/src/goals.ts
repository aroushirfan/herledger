import { Router } from "express";
import { currentUser } from "./auth.ts";
import { all, one, run, transaction, type Db } from "./db.ts";
import { AppError, notFound } from "./errors.ts";
import { balance, dailyBalances, neededPerWeek, neverOverdrawn, standing, streak, type Entry } from "./ledger.ts";
import * as v from "./validation.ts";

interface GoalRow {
  id: number;
  name: string;
  currency: string;
  target_minor: number;
  deadline: string | null;
  archived: number;
}

/** Asking for someone else's goal gives the same 404 as one that does not exist. */
function ownGoal(db: Db, userId: number, rawId: unknown): GoalRow {
  const goal = one<GoalRow>(db, "SELECT * FROM goals WHERE id = ? AND user_id = ?", v.id.parse(rawId), userId);
  if (!goal) throw notFound();
  return goal;
}

const entriesOf = (db: Db, goalId: number) =>
  all<Entry>(db, "SELECT * FROM entries WHERE goal_id = ? ORDER BY occurred_on, id", goalId);

function describe(goal: GoalRow, entries: Entry[], today: string) {
  const savedMinor = balance(entries);
  return {
    id: goal.id,
    name: goal.name,
    currency: goal.currency,
    targetMinor: goal.target_minor,
    deadline: goal.deadline,
    archived: goal.archived === 1,
    savedMinor,
    // Rounded down, so it never says 100% before the money is really there.
    percent: Math.min(100, Math.floor((savedMinor / goal.target_minor) * 100)),
    neededPerWeekMinor: neededPerWeek(goal.target_minor, savedMinor, today, goal.deadline),
  };
}

function detail(db: Db, goal: GoalRow, today: string) {
  const entries = entriesOf(db, goal.id);
  const undone = new Set(entries.map((e) => e.reverses_id));
  return {
    ...describe(goal, entries, today),
    balances: dailyBalances(entries).map((d) => ({ date: d.date, balanceMinor: d.minor })),
    entries: entries.reverse().map((e) => ({
      id: e.id,
      kind: e.kind,
      amountMinor: e.amount_minor,
      occurredOn: e.occurred_on,
      note: e.note,
      reversesId: e.reverses_id,
      reversed: undone.has(e.id),
    })),
  };
}

export function goalRoutes(db: Db): Router {
  const r = Router();
  const readToday = (q: unknown) => v.today.parse(q ?? new Date().toISOString().slice(0, 10));

  r.get("/goals", (req, res) => {
    const today = readToday(req.query.today);
    const goals = all<GoalRow>(db, "SELECT * FROM goals WHERE user_id = ? ORDER BY archived, id", currentUser(res).id);
    res.json(goals.map((g) => describe(g, entriesOf(db, g.id), today)));
  });

  r.post("/goals", (req, res) => {
    const b = v.newGoal.parse(req.body);
    const { id } = run(
      db,
      "INSERT INTO goals (user_id, name, currency, target_minor, deadline) VALUES (?, ?, ?, ?, ?)",
      currentUser(res).id, b.name, b.currency, b.targetMinor, b.deadline,
    );
    res.status(201).json(detail(db, ownGoal(db, currentUser(res).id, id), readToday(undefined)));
  });

  r.get("/goals/:id", (req, res) => {
    res.json(detail(db, ownGoal(db, currentUser(res).id, req.params.id), readToday(req.query.today)));
  });

  r.patch("/goals/:id", (req, res) => {
    const goal = ownGoal(db, currentUser(res).id, req.params.id);
    const b = v.goalChange.parse(req.body);
    run(
      db,
      "UPDATE goals SET name = ?, target_minor = ?, deadline = ?, archived = ? WHERE id = ?",
      b.name ?? goal.name,
      b.targetMinor ?? goal.target_minor,
      b.deadline === undefined ? goal.deadline : b.deadline,
      b.archived === undefined ? goal.archived : Number(b.archived),
      goal.id,
    );
    res.json(detail(db, ownGoal(db, currentUser(res).id, goal.id), readToday(req.query.today)));
  });

  /** Adds an entry if the ledger still makes sense with it. */
  function append(goal: GoalRow, e: Omit<Entry, "id">, requestId: string) {
    return transaction(db, () => {
      // A retry after a lost connection or a double tap finds the first entry.
      if (one(db, "SELECT 1 FROM entries WHERE goal_id = ? AND request_id = ?", goal.id, requestId)) return false;
      const entries = entriesOf(db, goal.id);
      if (e.reverses_id !== null) {
        const original = entries.find((x) => x.id === e.reverses_id);
        if (!original) throw notFound();
        if (!standing(entries).includes(original)) throw new AppError(409, "already_reversed");
      }
      if (!neverOverdrawn([...entries, { ...e, id: Number.MAX_SAFE_INTEGER }])) throw new AppError(409, "not_enough_saved");
      run(
        db,
        "INSERT INTO entries (goal_id, kind, amount_minor, occurred_on, note, reverses_id, request_id) VALUES (?, ?, ?, ?, ?, ?, ?)",
        goal.id, e.kind, e.amount_minor, e.occurred_on, e.note, e.reverses_id, requestId,
      );
      return true;
    });
  }

  r.post("/goals/:id/entries", (req, res) => {
    const goal = ownGoal(db, currentUser(res).id, req.params.id);
    const b = v.newEntry.parse(req.body);
    const added = append(
      goal,
      { kind: b.kind, amount_minor: b.amountMinor, occurred_on: b.occurredOn, note: b.note, reverses_id: null },
      b.requestId,
    );
    res.status(added ? 201 : 200).json(detail(db, goal, readToday(req.query.today)));
  });

  r.post("/goals/:id/entries/:entryId/reverse", (req, res) => {
    const goal = ownGoal(db, currentUser(res).id, req.params.id);
    const { requestId } = v.reversal.parse(req.body);
    const original = one<Entry>(db, "SELECT * FROM entries WHERE id = ? AND goal_id = ?", v.id.parse(req.params.entryId), goal.id);
    if (!original) throw notFound();
    const added = append(
      goal,
      {
        kind: original.kind === "deposit" ? "withdrawal" : "deposit",
        amount_minor: original.amount_minor,
        occurred_on: original.occurred_on, // same day, so the two cancel out in the chart as well
        note: "",
        reverses_id: original.id,
      },
      requestId,
    );
    res.status(added ? 201 : 200).json(detail(db, goal, readToday(req.query.today)));
  });

  r.get("/summary", (req, res) => {
    const today = readToday(req.query.today);
    const userId = currentUser(res).id;
    const goals = all<GoalRow>(db, "SELECT * FROM goals WHERE user_id = ?", userId);
    const everything: Entry[] = [];
    const totals = new Map<string, number>();
    for (const g of goals) {
      const entries = entriesOf(db, g.id);
      everything.push(...entries);
      totals.set(g.currency, (totals.get(g.currency) ?? 0) + balance(entries));
    }
    res.json({
      // Never added together across currencies: that would need an exchange rate.
      totals: [...totals].map(([currency, savedMinor]) => ({ currency, savedMinor })),
      streak: streak(everything, today),
    });
  });
  return r;
}
