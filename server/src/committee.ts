import { randomInt } from "node:crypto";
import { addDays, addMonths, type IsoDate } from "../../shared/dates.ts";

/**
 * A committee (kameti, BC, ROSCA): every member pays the same amount each
 * round, and each round one member takes the whole pot. With n members there
 * are n rounds, so in the end everybody has paid in exactly what she got out.
 */
export interface Committee {
  id: number;
  name: string;
  currency: string;
  contribution_minor: number;
  frequency: "weekly" | "monthly";
  start_date: IsoDate;
}
export interface Member { id: number; name: string; is_self: number; turn: number }
export interface Payment { round: number; member_id: number; paid_on: IsoDate }
export interface Payout { round: number; member_id: number; paid_on: IsoDate }

export const dueDate = (c: Pick<Committee, "frequency" | "start_date">, round: number): IsoDate =>
  c.frequency === "weekly" ? addDays(c.start_date, 7 * (round - 1)) : addMonths(c.start_date, round - 1);

/** The first round whose pot has not been handed over. One past the end when finished. */
export const currentRound = (payouts: Payout[]) => payouts.length + 1;

export function overview(c: Committee, members: Member[], payments: Payment[], payouts: Payout[], today: IsoDate) {
  const inTurnOrder = [...members].sort((a, b) => a.turn - b.turn);
  const current = currentRound(payouts);
  const potMinor = c.contribution_minor * members.length;

  const rounds = inTurnOrder.map((receiver) => {
    const round = receiver.turn;
    const paid = payments.filter((p) => p.round === round);
    const dueOn = dueDate(c, round);
    return {
      round,
      dueOn,
      receiverId: receiver.id,
      paidMemberIds: paid.map((p) => p.member_id),
      collectedMinor: paid.length * c.contribution_minor,
      late: dueOn < today && paid.length < members.length,
      paidOutOn: payouts.find((p) => p.round === round)?.paid_on ?? null,
    };
  });

  return {
    id: c.id,
    name: c.name,
    currency: c.currency,
    contributionMinor: c.contribution_minor,
    frequency: c.frequency,
    startDate: c.start_date,
    potMinor,
    finished: current > members.length,
    currentRound: Math.min(current, members.length),
    rounds,
    members: inTurnOrder.map((m) => {
      const paidInMinor = payments.filter((p) => p.member_id === m.id).length * c.contribution_minor;
      const receivedMinor = payouts.some((p) => p.member_id === m.id) ? potMinor : 0;
      return {
        id: m.id,
        name: m.name,
        isSelf: m.is_self === 1,
        turn: m.turn,
        paidInMinor,
        receivedMinor,
        // Below zero: she holds money from the others and still has to pay it
        // back. Above zero: the others hold hers. All positions add up to the
        // money that is collected but not handed over yet.
        positionMinor: paidInMinor - receivedMinor,
      };
    }),
  };
}

/** Fisher-Yates with the crypto generator: every order is equally likely. */
export function drawLots<T>(items: T[], random: (max: number) => number = randomInt): T[] {
  const out = [...items];
  for (let i = out.length - 1; i > 0; i--) {
    const j = random(i + 1);
    [out[i], out[j]] = [out[j]!, out[i]!];
  }
  return out;
}
