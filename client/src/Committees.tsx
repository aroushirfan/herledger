import { useState } from "react";
import { localToday } from "../../shared/dates.ts";
import { formatMoney, parseAmount } from "../../shared/money.ts";
import { api, type Committee, type User } from "./api.ts";
import { AmountField, ErrorText, Field, LoadState, Money, PageTitle, useAction, useDate, useLoad, useSettings } from "./ui.tsx";

/** A committee is a circle, so it is drawn as one: turns run clockwise from the top. */
function Circle({ committee, children }: { committee: Committee; children?: React.ReactNode }) {
  const n = committee.members.length;
  const round = committee.rounds[committee.currentRound - 1]!;
  const size = n > 16 ? 9 : n > 10 ? 11 : 14;
  return (
    <div className="circle">
      <svg viewBox="-100 -100 200 200" aria-hidden="true">
        <circle className="thread" r="80" />
        {committee.members.map((m, i) => {
          const angle = (i / n) * 2 * Math.PI - Math.PI / 2;
          const state = committee.finished || round.paidMemberIds.includes(m.id) ? "paid" : "open";
          const receiving = !committee.finished && m.id === round.receiverId;
          return (
            <g key={m.id} transform={`translate(${80 * Math.cos(angle)} ${80 * Math.sin(angle)})`} className={state}>
              {receiving && <circle className="receiver" r={size + 4} />}
              <circle className="bead" r={size} />
              <text dy="0.36em" fontSize={size}>{m.turn}</text>
            </g>
          );
        })}
      </svg>
      <div className="circle-middle">{children}</div>
    </div>
  );
}

export function CommitteeList() {
  const { t } = useSettings();
  const { data, error, load } = useLoad<Committee[]>("/committees");
  if (!data) return <LoadState error={error} retry={load} />;
  return (
    <>
      <div className="title-row">
        <PageTitle>{t.committees.title}</PageTitle>
        <a className="button primary" href="#/committees/new">{t.committees.new}</a>
      </div>
      {data.length === 0 ? <div className="empty"><h2>{t.committees.empty}</h2><p>{t.committees.emptyText}</p></div> : (
        <ul className="page rows">
          {data.map((c) => {
            const self = c.members.find((m) => m.isSelf);
            const round = c.rounds[c.currentRound - 1]!;
            return (
              <li key={c.id}>
                <a className="row committee-row" href={`#/committees/${c.id}`}>
                  <Circle committee={c} />
                  <span className="row-title">{c.name}</span>
                  <span>{c.finished ? t.committees.finished : t.committees.round(c.currentRound, c.members.length)}, <Money minor={c.potMinor} currency={c.currency} /></span>
                  <span className="muted">
                    {!c.finished && t.committees.paidCount(round.paidMemberIds.length, c.members.length)}
                    {round.late && !c.finished && <strong className="late"> {t.committee.late}</strong>}
                    {self && !c.finished && <><br />{t.committees.yourTurn(self.turn)}</>}
                  </span>
                </a>
              </li>
            );
          })}
        </ul>
      )}
    </>
  );
}

export function CommitteeForm({ user }: { user: User }) {
  const { t } = useSettings();
  const [name, setName] = useState("");
  const [contribution, setContribution] = useState("");
  const [frequency, setFrequency] = useState<Committee["frequency"]>("monthly");
  const [startDate, setStart] = useState(localToday);
  const [members, setMembers] = useState([{ key: 0, name: user.displayName, isSelf: true }, ...[1, 2, 3].map((key) => ({ key, name: "", isSelf: false }))]);
  const [lots, setLots] = useState(false);
  const [tried, setTried] = useState(false);
  const { busy, error, submit } = useAction();
  const contributionMinor = parseAmount(contribution);

  const send = submit(async () => {
    setTried(true);
    if (!contributionMinor) return;
    const made = await api<Committee>("POST", "/committees", {
      name, contributionMinor, currency: user.currency, frequency, startDate, drawLots: lots,
      members: members.map((m) => ({ name: m.name, isSelf: m.isSelf })),
    });
    location.replace(`#/committees/${made.id}`);
  });

  return (
    <>
      <a className="back" href="#/committees">{t.back}</a>
      <PageTitle>{t.committeeForm.title}</PageTitle>
      <form className="page narrow" onSubmit={send}>
        <Field label={t.committeeForm.name}>
          <input required maxLength={80} placeholder={t.committeeForm.namePlaceholder} value={name} onChange={(e) => setName(e.target.value)} />
        </Field>
        <AmountField label={t.committeeForm.contribution} value={contribution} onChange={setContribution} currency={user.currency} showError={tried} />
        <Field label={t.committeeForm.frequency}>
          <select value={frequency} onChange={(e) => setFrequency(e.target.value as Committee["frequency"])}>
            <option value="monthly">{t.committeeForm.monthly}</option>
            <option value="weekly">{t.committeeForm.weekly}</option>
          </select>
        </Field>
        <Field label={t.committeeForm.start}><input required type="date" value={startDate} onChange={(e) => setStart(e.target.value)} /></Field>
        <fieldset>
          <legend>{t.committeeForm.members}</legend>
          <small>{t.committeeForm.privacy}</small>
          <ol className="member-inputs">
            {members.map((m, i) => (
              <li key={m.key}>
                <input required maxLength={40} value={m.name} aria-label={m.isSelf ? t.committeeForm.you : t.committeeForm.member(i + 1)}
                  onChange={(e) => setMembers(members.map((x) => (x === m ? { ...m, name: e.target.value } : x)))} />
                {m.isSelf ? <small>{t.committeeForm.you}</small> : members.length > 2 && (
                  <button type="button" className="link" onClick={() => setMembers(members.filter((x) => x !== m))}>{t.committeeForm.remove}</button>
                )}
              </li>
            ))}
          </ol>
          {members.length < 30 && (
            <button type="button" className="quiet" onClick={() => setMembers([...members, { key: Math.max(...members.map((m) => m.key)) + 1, name: "", isSelf: false }])}>{t.committeeForm.addMember}</button>
          )}
          <label className="check"><input type="checkbox" checked={lots} onChange={(e) => setLots(e.target.checked)} /> {t.committeeForm.lots}</label>
        </fieldset>
        {contributionMinor && <p>{t.committeeForm.pot}: <strong><Money minor={contributionMinor * members.length} currency={user.currency} /></strong></p>}
        <ErrorText code={error} />
        <button className="primary" disabled={busy}>{t.committeeForm.create}</button>
      </form>
    </>
  );
}

export function CommitteePage({ id }: { id: string }) {
  const { t, locale } = useSettings();
  const date = useDate();
  const { data: c, setData, error: loadError, load } = useLoad<Committee>(`/committees/${id}`);
  const [copied, setCopied] = useState(false);
  const [swap, setSwap] = useState<[string, string]>(["", ""]);
  const { busy, error, run } = useAction();
  if (!c) return <><a className="back" href="#/committees">{t.back}</a><LoadState error={loadError} retry={load} /></>;

  const base = `/committees/${c.id}`;
  const act = (method: "POST" | "PUT" | "DELETE", path: string, body?: unknown) =>
    run(async () => (setCopied(false), setData(await api<Committee>(method, base + path, body))));
  const round = c.rounds[c.currentRound - 1]!;
  const receiver = c.members.find((m) => m.id === round.receiverId)!;
  const missing = c.members.filter((m) => !round.paidMemberIds.includes(m.id));
  const tradable = c.finished ? [] : c.members.filter((m) => m.turn >= c.currentRound);

  const copy = () => run(async () => {
    await navigator.clipboard.writeText(t.committee.message({
      name: c.name, round: round.round, receiver: receiver.name, due: date(round.dueOn),
      amount: formatMoney(c.contributionMinor, c.currency, locale),
      missing: missing.map((m) => m.name).join(locale === "ur" ? "، " : ", ") || t.committee.messageAll,
    }));
    setCopied(true);
  });

  return (
    <>
      <a className="back" href="#/committees">{t.back}</a>
      <PageTitle>{c.name}</PageTitle>
      <div className="committee-top">
        <Circle committee={c}>
          <small>{t.committee.pot}</small>
          <strong><Money minor={c.potMinor} currency={c.currency} /></strong>
        </Circle>
        <section className="page">
          {c.finished ? <p><strong>{t.committees.finished}.</strong> {t.committee.done}</p> : (
            <>
              <h2>{t.committees.round(c.currentRound, c.members.length)}</h2>
              <p className="receiver-line">{receiver.isSelf ? <strong>{t.committee.youReceive}</strong> : <><strong><bdi>{receiver.name}</bdi></strong> {t.committee.receives}</>}</p>
              <p className="muted">{t.committee.due} {date(round.dueOn)}{round.late && <strong className="late"> {t.committee.late}</strong>}<br />
                {t.committee.collected} <Money minor={round.collectedMinor} currency={c.currency} /></p>
              <fieldset disabled={busy}>
                <legend>{t.committee.whoPaid}</legend>
                <ul className="ticks">
                  {c.members.map((m) => {
                    const paid = round.paidMemberIds.includes(m.id);
                    return (
                      <li key={m.id}><label className="check">
                        <input type="checkbox" checked={paid} onChange={() => act("PUT", `/rounds/${round.round}/payments/${m.id}`, { paid: !paid, paidOn: localToday() })} />
                        <bdi>{m.name}</bdi>
                      </label></li>
                    );
                  })}
                </ul>
              </fieldset>
              <div className="actions">
                <button className="primary" disabled={busy || missing.length > 0} onClick={() => act("POST", `/rounds/${round.round}/payout`, { paidOn: localToday() })}>
                  {missing.length ? t.committee.waiting(missing.length) : t.committee.handOver}
                </button>
                <button className="quiet" onClick={copy}>{t.committee.copy}</button>
              </div>
              <p role="status" className="muted">{copied && t.committee.copied}</p>
            </>
          )}
          <ErrorText code={error} />
        </section>
      </div>

      <h2>{t.committee.allTurns}</h2>
      <div className="page scroll" tabIndex={0} role="region" aria-label={t.committee.allTurns}>
        <table>
          <thead><tr><th>{t.committee.turn}</th><th>{t.committee.member}</th><th>{t.committee.date}</th><th>{t.committee.paidIn}</th><th>{t.committee.position}</th></tr></thead>
          <tbody>
            {c.members.map((m, i) => (
              <tr key={m.id} aria-current={!c.finished && m.id === receiver.id ? "step" : undefined}>
                <td>{m.turn}</td>
                <th scope="row"><bdi>{m.name}</bdi>{m.isSelf && <small> ({t.committeeForm.you})</small>}</th>
                <td>{date(c.rounds[i]!.dueOn)}{c.rounds[i]!.paidOutOn && <small className="good"> {t.committee.received}</small>}</td>
                <td><Money minor={m.paidInMinor} currency={c.currency} /></td>
                <td className={m.positionMinor < 0 ? "out" : m.positionMinor > 0 ? "in" : undefined}><Money sign minor={m.positionMinor} currency={c.currency} /></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="prose muted">{t.committee.positionHelp}</p>

      {tradable.length > 1 && (
        <details>
          <summary>{t.committee.trade}</summary>
          <p>{t.committee.tradeHelp}</p>
          <form className="actions" onSubmit={(e) => (e.preventDefault(), void act("POST", "/swap", { memberA: Number(swap[0]), memberB: Number(swap[1]) }))}>
            {([0, 1] as const).map((n) => (
              <span key={n} className="actions">{n === 1 && t.committee.tradeWith}
                <select required aria-label={`${t.committee.member} ${n + 1}`} value={swap[n]} onChange={(e) => setSwap(n === 0 ? [e.target.value, swap[1]] : [swap[0], e.target.value])}>
                  <option value="" />
                  {tradable.map((m) => <option key={m.id} value={m.id} disabled={String(m.id) === swap[1 - n]}>{m.turn}. {m.name}</option>)}
                </select>
              </span>
            ))}
            <button className="quiet" disabled={busy}>{t.committee.trade}</button>
          </form>
        </details>
      )}
      {c.rounds.some((r) => r.paidOutOn) && (
        <button className="link" disabled={busy} onClick={() => act("DELETE", `/rounds/${c.rounds.filter((r) => r.paidOutOn).length}/payout`)}>{t.committee.takeBack}</button>
      )}
      <details className="danger">
        <summary>{t.committee.remove}</summary>
        <p>{t.committee.removeSure}</p>
        <button className="primary" disabled={busy} onClick={() => run(async () => (await api("DELETE", base), location.replace("#/committees")))}>{t.committee.removeYes}</button>
      </details>
    </>
  );
}
