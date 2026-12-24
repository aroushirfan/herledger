import { useRef, useState } from "react";
import { localToday } from "../../shared/dates.ts";
import { parseAmount } from "../../shared/money.ts";
import { api, type Goal, type GoalDetail, type GoalEntry, type Summary, type User } from "./api.ts";
import { BalanceChart } from "./BalanceChart.tsx";
import { AmountField, ErrorText, Field, LoadState, Money, PageTitle, useAction, useDate, useLoad, useSettings } from "./ui.tsx";

function Progress({ goal }: { goal: Goal }) {
  return (
    <div className="progress" role="progressbar" aria-valuenow={goal.percent} aria-valuemin={0} aria-valuemax={100} aria-label={goal.name}>
      <i style={{ inlineSize: `${goal.percent}%` }} />
    </div>
  );
}

function Pace({ goal }: { goal: Goal }) {
  const { t } = useSettings();
  if (goal.savedMinor >= goal.targetMinor) return <strong className="good">{t.goals.done}</strong>;
  if (goal.neededPerWeekMinor !== null) return <><Money minor={goal.neededPerWeekMinor} currency={goal.currency} /> {t.goals.perWeek}</>;
  if (goal.deadline) return <>{t.goals.overdue}</>;
  return <><Money minor={goal.targetMinor - goal.savedMinor} currency={goal.currency} /> {t.goal.left}</>;
}

function GoalRow({ goal }: { goal: Goal }) {
  const { t } = useSettings();
  return (
    <li>
      <a className="row" href={`#/goals/${goal.id}`}>
        <span className="row-title">{goal.name}</span>
        <span><Money minor={goal.savedMinor} currency={goal.currency} /> <span className="muted">{t.goals.of} <Money minor={goal.targetMinor} currency={goal.currency} /></span></span>
        <Progress goal={goal} />
        <span className="muted"><Pace goal={goal} /></span>
        <span className="percent" dir="ltr">{goal.percent}%</span>
      </a>
    </li>
  );
}

export function GoalList() {
  const { t } = useSettings();
  const goals = useLoad<Goal[]>("/goals");
  const summary = useLoad<Summary>("/summary");
  if (!goals.data || !summary.data)
    return <LoadState error={goals.error || summary.error} retry={() => (goals.load(), summary.load())} />;
  const { totals, streak } = summary.data;
  const active = goals.data.filter((g) => !g.archived);
  const archived = goals.data.filter((g) => g.archived);
  return (
    <>
      <div className="title-row">
        <PageTitle>{t.goals.title}</PageTitle>
        <a className="button primary" href="#/goals/new">{t.goals.new}</a>
      </div>
      {goals.data.length === 0 ? (
        <div className="empty"><h2>{t.goals.empty}</h2><p>{t.goals.emptyText}</p></div>
      ) : (
        <>
          <section className="summary">
            <div>
              <span className="muted">{t.goals.total}</span>
              {totals.map((x) => <strong key={x.currency} className="big"><Money minor={x.savedMinor} currency={x.currency} /></strong>)}
            </div>
            <div>
              <strong>{streak.current ? t.goals.streak(streak.current) : t.goals.noStreak}</strong>
              {streak.current > 0 && !streak.savedThisWeek && <span className="muted">{t.goals.streakOpen}</span>}
              {streak.best > streak.current && <span className="muted">{t.goals.best(streak.best)}</span>}
            </div>
          </section>
          <ul className="page rows">{active.map((g) => <GoalRow key={g.id} goal={g} />)}</ul>
          {archived.length > 0 && (
            <details><summary>{t.goals.archived} ({archived.length})</summary>
              <ul className="page rows">{archived.map((g) => <GoalRow key={g.id} goal={g} />)}</ul>
            </details>
          )}
        </>
      )}
    </>
  );
}

export function GoalForm({ user }: { user: User }) {
  const { t } = useSettings();
  const [name, setName] = useState("");
  const [target, setTarget] = useState("");
  const [deadline, setDeadline] = useState("");
  const [tried, setTried] = useState(false);
  const { busy, error, submit } = useAction();
  const send = submit(async () => {
    setTried(true);
    const targetMinor = parseAmount(target);
    if (!targetMinor) return;
    const goal = await api<GoalDetail>("POST", "/goals", { name, targetMinor, currency: user.currency, deadline: deadline || null });
    location.replace(`#/goals/${goal.id}`);
  });
  return (
    <>
      <a className="back" href="#/goals">{t.back}</a>
      <PageTitle>{t.goalForm.title}</PageTitle>
      <form className="page narrow" onSubmit={send}>
        <Field label={t.goalForm.name}>
          <input required maxLength={80} placeholder={t.goalForm.namePlaceholder} value={name} onChange={(e) => setName(e.target.value)} />
        </Field>
        <AmountField label={t.goalForm.target} value={target} onChange={setTarget} currency={user.currency} showError={tried} />
        <Field label={t.goalForm.deadline}>
          <input type="date" min={localToday()} value={deadline} onChange={(e) => setDeadline(e.target.value)} />
        </Field>
        <ErrorText code={error} />
        <button className="primary" disabled={busy}>{t.goalForm.create}</button>
      </form>
    </>
  );
}

function EntryForm({ goal, onSaved }: { goal: GoalDetail; onSaved: (g: GoalDetail) => void }) {
  const { t } = useSettings();
  const [kind, setKind] = useState<GoalEntry["kind"]>("deposit");
  const [amount, setAmount] = useState("");
  const [occurredOn, setDate] = useState(localToday);
  const [note, setNote] = useState("");
  const [tried, setTried] = useState(false);
  // Stays the same until the server has answered, so a retry cannot save twice.
  const requestId = useRef(crypto.randomUUID());
  const { busy, error, submit } = useAction();
  const send = submit(async () => {
    setTried(true);
    const amountMinor = parseAmount(amount);
    if (!amountMinor) return;
    onSaved(await api("POST", `/goals/${goal.id}/entries`, { kind, amountMinor, occurredOn, note, requestId: requestId.current }));
    requestId.current = crypto.randomUUID();
    setAmount("");
    setNote("");
    setTried(false);
  });
  return (
    <form className="page entry-form" onSubmit={send}>
      <div className="switch" role="group">
        {(["deposit", "withdrawal"] as const).map((k) => (
          <button key={k} type="button" aria-pressed={kind === k} onClick={() => setKind(k)}>{k === "deposit" ? t.goal.add : t.goal.takeOut}</button>
        ))}
      </div>
      <AmountField label={t.goal.amount} value={amount} onChange={setAmount} currency={goal.currency} showError={tried} />
      <Field label={t.goal.date}><input type="date" required max={localToday()} value={occurredOn} onChange={(e) => setDate(e.target.value)} /></Field>
      <Field label={t.goal.note}><input maxLength={200} value={note} onChange={(e) => setNote(e.target.value)} /></Field>
      <ErrorText code={error} />
      <button className="primary" disabled={busy}>{kind === "deposit" ? t.goal.add : t.goal.takeOut}</button>
    </form>
  );
}

export function GoalPage({ id }: { id: string }) {
  const { t } = useSettings();
  const date = useDate();
  const { data: goal, setData, error: loadError, load } = useLoad<GoalDetail>(`/goals/${id}`);
  const { busy, error, run } = useAction();
  if (!goal) return <><a className="back" href="#/goals">{t.back}</a><LoadState error={loadError} retry={load} /></>;

  const undo = (e: GoalEntry) =>
    run(async () => setData(await api("POST", `/goals/${goal.id}/entries/${e.id}/reverse`, { requestId: crypto.randomUUID() })));
  const archive = () => run(async () => setData(await api("PATCH", `/goals/${goal.id}`, { archived: !goal.archived })));

  return (
    <>
      <a className="back" href="#/goals">{t.back}</a>
      <PageTitle>{goal.name}</PageTitle>
      <section className="goal-head">
        <p><strong className="big"><Money minor={goal.savedMinor} currency={goal.currency} /></strong>{" "}
          <span className="muted">{t.goals.of} <Money minor={goal.targetMinor} currency={goal.currency} />{goal.deadline && <>, {t.goals.by} {date(goal.deadline)}</>}</span></p>
        <Progress goal={goal} />
        <p className="muted"><Pace goal={goal} /></p>
      </section>
      {!goal.archived && <EntryForm goal={goal} onSaved={setData} />}
      {goal.balances.length > 1 && <BalanceChart goal={goal} />}
      <h2>{t.goal.history}</h2>
      <ErrorText code={error} />
      {goal.entries.length === 0 ? <p className="empty">{t.goal.noEntries}</p> : (
        <ol className="page ledger">
          {goal.entries.map((e) => (
            <li key={e.id} className={e.reversed || e.reversesId ? "struck" : undefined}>
              <time dateTime={e.occurredOn}>{date(e.occurredOn)}</time>
              <span className="note">{e.reversesId ? t.goal.undoOf : e.note || (e.kind === "deposit" ? t.goal.deposit : t.goal.withdrawal)}</span>
              <span className={e.kind === "deposit" ? "in" : "out"}><Money sign minor={e.kind === "deposit" ? e.amountMinor : -e.amountMinor} currency={goal.currency} /></span>
              <span className="act">
                {e.reversed ? <small>{t.goal.undone}</small> : !e.reversesId && !goal.archived && (
                  <button className="link" disabled={busy} onClick={() => undo(e)}>{t.goal.undo}</button>
                )}
              </span>
            </li>
          ))}
        </ol>
      )}
      <button className="link" disabled={busy} onClick={archive}>{goal.archived ? t.goal.bringBack : t.goal.putAway}</button>
    </>
  );
}
