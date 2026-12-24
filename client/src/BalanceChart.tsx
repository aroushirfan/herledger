import { daysBetween, localToday } from "../../shared/dates.ts";
import type { GoalDetail } from "./api.ts";
import { Money, useDate, useSettings } from "./ui.tsx";

const W = 640, H = 200, TOP = 12, BOTTOM = 6;

/**
 * A step line, because a balance stays flat until the next entry. A sloped
 * line would show money on days when it was not there.
 */
export function BalanceChart({ goal }: { goal: GoalDetail }) {
  const { t } = useSettings();
  const date = useDate();
  const points = goal.balances;
  const first = points[0]!.date;
  const last = [localToday(), points.at(-1)!.date].sort().at(-1)!;
  const span = Math.max(1, daysBetween(first, last));
  const max = Math.max(goal.targetMinor, ...points.map((p) => p.balanceMinor));
  const x = (d: string) => (daysBetween(first, d) / span) * W;
  const y = (minor: number) => TOP + (1 - minor / max) * (H - TOP - BOTTOM);

  let line = `M0 ${y(points[0]!.balanceMinor)}`;
  for (const p of points.slice(1)) line += `H${x(p.date)}V${y(p.balanceMinor)}`;
  line += `H${W}`;

  return (
    <figure className="page chart">
      <figcaption>{t.goal.chart}<span className="muted"><i className="dash" /> {t.goal.target} <Money minor={goal.targetMinor} currency={goal.currency} /></span></figcaption>
      {/* The same numbers are in the ledger list below, so this is decoration for screen readers. */}
      <svg viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" aria-hidden="true">
        <path className="area" d={`${line}V${H - BOTTOM}H0Z`} />
        <path className="target" d={`M0 ${y(goal.targetMinor)}H${W}`} />
        <path className="line" d={line} />
      </svg>
      <div className="axis" dir="ltr"><bdi>{date(first)}</bdi><bdi>{date(last)}</bdi></div>
    </figure>
  );
}
