import type { Currency } from "../../shared/money.ts";
import { localToday } from "../../shared/dates.ts";

export interface User { email: string; displayName: string; locale: "en" | "ur"; currency: Currency }
export interface Goal {
  id: number; name: string; currency: Currency; targetMinor: number; deadline: string | null;
  archived: boolean; savedMinor: number; percent: number; neededPerWeekMinor: number | null;
}
export interface GoalEntry {
  id: number; kind: "deposit" | "withdrawal"; amountMinor: number; occurredOn: string;
  note: string; reversesId: number | null; reversed: boolean;
}
export interface GoalDetail extends Goal {
  entries: GoalEntry[];
  balances: { date: string; balanceMinor: number }[];
}
export interface Summary {
  totals: { currency: Currency; savedMinor: number }[];
  streak: { current: number; best: number; savedThisWeek: boolean };
}
export interface Round {
  round: number; dueOn: string; receiverId: number; paidMemberIds: number[];
  collectedMinor: number; late: boolean; paidOutOn: string | null;
}
export interface Member {
  id: number; name: string; isSelf: boolean; turn: number;
  paidInMinor: number; receivedMinor: number; positionMinor: number;
}
export interface Committee {
  id: number; name: string; currency: Currency; contributionMinor: number; frequency: "weekly" | "monthly";
  startDate: string; potMinor: number; finished: boolean; currentRound: number; rounds: Round[]; members: Member[];
}

export class ApiError extends Error {
  readonly code: string;
  constructor(code: string) {
    super(code);
    this.code = code;
  }
}

/** Called when the server says the session has ended. */
let onLoggedOut = () => {};
export const setOnLoggedOut = (fn: () => void) => void (onLoggedOut = fn);

export async function api<T>(method: "GET" | "POST" | "PUT" | "PATCH" | "DELETE", path: string, body?: unknown): Promise<T> {
  // The server needs the user's own "today" for streaks and late rounds.
  const url = `/api${path}${method === "GET" || path.includes("/committees") || path.includes("/goals") ? `?today=${localToday()}` : ""}`;
  let res: Response;
  try {
    res = await fetch(url, {
      method,
      headers: body === undefined ? undefined : { "Content-Type": "application/json" },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
  } catch {
    throw new ApiError("offline");
  }
  if (res.status === 204) return undefined as T;
  const data = await res.json().catch(() => ({ error: "server_error" }));
  if (res.ok) return data as T;
  if (data.error === "not_logged_in") onLoggedOut();
  throw new ApiError(data.error ?? "server_error");
}
