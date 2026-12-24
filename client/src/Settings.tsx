import { useState } from "react";
import { CURRENCIES, type Currency } from "../../shared/money.ts";
import { api, type User } from "./api.ts";
import { ErrorText, Field, PageTitle, useAction, useSettings, type Locale } from "./ui.tsx";

export function SettingsPage({ user, onUser }: { user: User; onUser: (u: User | null) => void }) {
  const { t } = useSettings();
  const [name, setName] = useState(user.displayName);
  const [saved, setSaved] = useState(false);
  const [password, setPassword] = useState("");
  const profile = useAction();
  const removal = useAction();
  const update = (change: Partial<Pick<User, "displayName" | "locale" | "currency">>) =>
    profile.run(async () => (setSaved(false), onUser(await api<User>("PATCH", "/me", change)), setSaved(true)));
  const leave = () => ((location.hash = "#/goals"), onUser(null));

  return (
    <>
      <PageTitle>{t.settings.title}</PageTitle>
      <form className="page narrow" onSubmit={(e) => (e.preventDefault(), void update({ displayName: name }))}>
        <Field label={t.settings.language}>
          <select value={user.locale} onChange={(e) => void update({ locale: e.target.value as Locale })}>
            <option value="en" lang="en">English</option>
            <option value="ur" lang="ur">اردو</option>
          </select>
        </Field>
        <Field label={t.settings.currency}>
          <select value={user.currency} onChange={(e) => void update({ currency: e.target.value as Currency })}>
            {CURRENCIES.map((c) => <option key={c}>{c}</option>)}
          </select>
        </Field>
        <Field label={t.settings.name}><input required maxLength={60} value={name} onChange={(e) => setName(e.target.value)} /></Field>
        <ErrorText code={profile.error} />
        <div className="actions">
          <button className="primary" disabled={profile.busy}>{t.save}</button>
          <span role="status">{saved && t.settings.saved}</span>
        </div>
      </form>
      <h2>{t.settings.privacyTitle}</h2>
      <p className="prose">{t.settings.privacy}</p>
      <h2>{t.settings.dataTitle}</h2>
      <div className="actions">
        <a className="button quiet" href="/api/me/export" download>{t.settings.export}</a>
        <button className="quiet" onClick={() => void profile.run(async () => (await api("POST", "/auth/logout"), leave()))}>{t.settings.logout}</button>
      </div>
      <details className="danger">
        <summary>{t.settings.deleteTitle}</summary>
        <form className="narrow" onSubmit={removal.submit(async () => (await api("DELETE", "/me", { password }), leave()))}>
          <p>{t.settings.deleteText}</p>
          <Field label={t.settings.deleteConfirm}>
            <input required type="password" dir="ltr" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} />
          </Field>
          <ErrorText code={removal.error} />
          <button className="primary" disabled={removal.busy}>{t.settings.deleteYes}</button>
        </form>
      </details>
    </>
  );
}
