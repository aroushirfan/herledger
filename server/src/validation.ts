import { z } from "zod";
import { CURRENCIES, MAX_AMOUNT_MINOR } from "../../shared/money.ts";
import { addDays, daysBetween, isIsoDate } from "../../shared/dates.ts";

// Unknown fields are refused, so a typo or a probe never passes silently.
const text = (max: number) => z.string().trim().min(1).max(max);
export const id = z.coerce.number().int().positive().max(Number.MAX_SAFE_INTEGER);
export const amount = z.number().int().positive().max(MAX_AMOUNT_MINOR);
export const currency = z.enum(CURRENCIES);
export const locale = z.enum(["en", "ur"]);
export const date = z.string().refine(isIsoDate);

const utcToday = () => new Date().toISOString().slice(0, 10);
/** The user's own "today" can be one day ahead of the server, never more. */
export const pastDate = date.refine((d) => d <= addDays(utcToday(), 1) && d >= "2000-01-01");
export const today = date.refine((d) => Math.abs(daysBetween(utcToday(), d)) <= 1);

const email = z.string().trim().toLowerCase().max(254).pipe(z.email());
export const login = z.strictObject({ email, password: z.string().min(1).max(200) });
export const register = z.strictObject({
  email,
  password: z.string().min(10).max(200),
  displayName: text(60),
  locale: locale.default("en"),
  currency: currency.default("PKR"),
});
export const profile = z.strictObject({
  displayName: text(60).optional(),
  locale: locale.optional(),
  currency: currency.optional(),
});
export const passwordOnly = z.strictObject({ password: z.string().min(1).max(200) });
export const newGoal = z.strictObject({
  name: text(80),
  targetMinor: amount,
  currency,
  deadline: date.nullable().default(null),
});
export const goalChange = z.strictObject({
  name: text(80).optional(),
  targetMinor: amount.optional(),
  deadline: date.nullable().optional(),
  archived: z.boolean().optional(),
});
export const newEntry = z.strictObject({
  kind: z.enum(["deposit", "withdrawal"]),
  amountMinor: amount,
  occurredOn: pastDate,
  note: z.string().trim().max(200).default(""),
  requestId: z.uuid(),
});
export const reversal = z.strictObject({ requestId: z.uuid() });
export const newCommittee = z.strictObject({
  name: text(80),
  contributionMinor: amount,
  currency,
  frequency: z.enum(["weekly", "monthly"]),
  startDate: date,
  members: z
    .array(z.strictObject({ name: text(40), isSelf: z.boolean().default(false) }))
    .min(2)
    .max(30)
    .refine((m) => m.filter((x) => x.isSelf).length <= 1)
    .refine((m) => new Set(m.map((x) => x.name.toLowerCase())).size === m.length),
  drawLots: z.boolean().default(false),
});
export const payment = z.strictObject({ paid: z.boolean(), paidOn: pastDate });
export const payout = z.strictObject({ paidOn: pastDate });
export const swap = z.strictObject({ memberA: id, memberB: id });
