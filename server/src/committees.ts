import { Router } from "express";
import { currentUser } from "./auth.ts";
import { currentRound, drawLots, overview, type Committee, type Member, type Payment, type Payout } from "./committee.ts";
import { all, one, run, transaction, type Db } from "./db.ts";
import { AppError, notFound } from "./errors.ts";
import * as v from "./validation.ts";

export function committeeRoutes(db: Db): Router {
  const r = Router();

  function load(userId: number, rawId: unknown) {
    const committee = one<Committee>(db, "SELECT * FROM committees WHERE id = ? AND user_id = ?", v.id.parse(rawId), userId);
    if (!committee) throw notFound();
    return {
      committee,
      members: all<Member>(db, "SELECT * FROM members WHERE committee_id = ?", committee.id),
      payments: all<Payment>(db, "SELECT * FROM payments WHERE committee_id = ?", committee.id),
      payouts: all<Payout>(db, "SELECT * FROM payouts WHERE committee_id = ? ORDER BY round", committee.id),
    };
  }
  const show = (userId: number, id: unknown, today: unknown) => {
    const { committee, members, payments, payouts } = load(userId, id);
    return overview(committee, members, payments, payouts, v.today.parse(today ?? new Date().toISOString().slice(0, 10)));
  };
  const readRound = (raw: unknown, members: Member[]) => {
    const round = v.id.parse(raw);
    if (round > members.length) throw notFound();
    return round;
  };

  r.get("/committees", (req, res) => {
    const userId = currentUser(res).id;
    const ids = all<{ id: number }>(db, "SELECT id FROM committees WHERE user_id = ? ORDER BY id", userId);
    res.json(ids.map(({ id }) => show(userId, id, req.query.today)));
  });

  r.post("/committees", (req, res) => {
    const b = v.newCommittee.parse(req.body);
    const userId = currentUser(res).id;
    const members = b.drawLots ? drawLots(b.members) : b.members;
    const id = transaction(db, () => {
      const c = run(
        db,
        "INSERT INTO committees (user_id, name, currency, contribution_minor, frequency, start_date) VALUES (?, ?, ?, ?, ?, ?)",
        userId, b.name, b.currency, b.contributionMinor, b.frequency, b.startDate,
      );
      members.forEach((m, i) =>
        run(db, "INSERT INTO members (committee_id, name, is_self, turn) VALUES (?, ?, ?, ?)", c.id, m.name, Number(m.isSelf), i + 1),
      );
      return c.id;
    });
    res.status(201).json(show(userId, id, req.query.today));
  });

  r.get("/committees/:id", (req, res) => void res.json(show(currentUser(res).id, req.params.id, req.query.today)));

  r.delete("/committees/:id", (req, res) => {
    const { committee } = load(currentUser(res).id, req.params.id);
    run(db, "DELETE FROM committees WHERE id = ?", committee.id);
    res.status(204).end();
  });

  // PUT with the wanted state, so sending it twice changes nothing.
  r.put("/committees/:id/rounds/:round/payments/:memberId", (req, res) => {
    const b = v.payment.parse(req.body);
    const userId = currentUser(res).id;
    transaction(db, () => {
      const { committee, members, payouts } = load(userId, req.params.id);
      const round = readRound(req.params.round, members);
      const member = members.find((m) => m.id === v.id.parse(req.params.memberId));
      if (!member) throw notFound();
      if (round < currentRound(payouts)) throw new AppError(409, "round_closed");
      if (b.paid)
        run(db, "INSERT INTO payments VALUES (?, ?, ?, ?) ON CONFLICT DO NOTHING", committee.id, round, member.id, b.paidOn);
      else run(db, "DELETE FROM payments WHERE committee_id = ? AND round = ? AND member_id = ?", committee.id, round, member.id);
    });
    res.json(show(userId, req.params.id, req.query.today));
  });

  r.post("/committees/:id/rounds/:round/payout", (req, res) => {
    const { paidOn } = v.payout.parse(req.body);
    const userId = currentUser(res).id;
    transaction(db, () => {
      const { committee, members, payments, payouts } = load(userId, req.params.id);
      const round = readRound(req.params.round, members);
      if (round !== currentRound(payouts)) throw new AppError(409, "wrong_round");
      if (payments.filter((p) => p.round === round).length < members.length) throw new AppError(409, "pot_not_full");
      run(db, "INSERT INTO payouts VALUES (?, ?, ?, ?)", committee.id, round, members.find((m) => m.turn === round)!.id, paidOn);
    });
    res.status(201).json(show(userId, req.params.id, req.query.today));
  });

  /** For a mistake. Only the last payout, so the rounds stay in order. */
  r.delete("/committees/:id/rounds/:round/payout", (req, res) => {
    const userId = currentUser(res).id;
    transaction(db, () => {
      const { committee, members, payouts } = load(userId, req.params.id);
      const round = readRound(req.params.round, members);
      if (round !== payouts.length) throw new AppError(409, "wrong_round");
      run(db, "DELETE FROM payouts WHERE committee_id = ? AND round = ?", committee.id, round);
    });
    res.json(show(userId, req.params.id, req.query.today));
  });

  /** Two members trade places. Real committees do this when someone needs money sooner. */
  r.post("/committees/:id/swap", (req, res) => {
    const b = v.swap.parse(req.body);
    const userId = currentUser(res).id;
    transaction(db, () => {
      const { members, payouts } = load(userId, req.params.id);
      const [x, y] = [b.memberA, b.memberB].map((id) => members.find((m) => m.id === id));
      if (!x || !y || x === y) throw notFound();
      if (Math.min(x.turn, y.turn) < currentRound(payouts)) throw new AppError(409, "round_closed");
      run(db, "UPDATE members SET turn = ? WHERE id = ?", y.turn, x.id);
      run(db, "UPDATE members SET turn = ? WHERE id = ?", x.turn, y.id);
    });
    res.json(show(userId, req.params.id, req.query.today));
  });

  return r;
}
