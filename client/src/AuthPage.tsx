import { useState } from "react";
import { CURRENCIES, type Currency } from "../../shared/money.ts";
import { api, type User } from "./api.ts";
import { ErrorText, Field, PageTitle, useAction, useSettings } from "./ui.tsx";

export function AuthPage({ onUser }: { onUser: (u: User) => void }) {
  const { t, locale } = useSettings();
  const [mode, setMode] = useState<"login" | "register">("login");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [displayName, setName] = useState("");
  const [currency, setCurrency] = useState<Currency>("PKR");
  const { busy, error, submit } = useAction();
  const isNew = mode === "register";

  const send = submit(async () => {
    onUser(
      isNew
        ? await api<User>("POST", "/auth/register", { email, password, displayName, locale, currency })
        : await api<User>("POST", "/auth/login", { email, password }),
    );
  });

  return (
    <div className="welcome">
      <section>
        <PageTitle>{t.auth.headline}</PageTitle>
        <p>{t.auth.intro}</p>
        <p className="muted">{t.auth.honest}</p>
      </section>
      <form className="page" onSubmit={send}>
        {isNew && (
          <Field label={t.auth.name}>
            <input required maxLength={60} autoComplete="given-name" value={displayName} onChange={(e) => setName(e.target.value)} />
          </Field>
        )}
        <Field label={t.auth.email}>
          <input required type="email" dir="ltr" autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} />
        </Field>
        <Field label={t.auth.password} hint={isNew ? t.auth.passwordHint : undefined}>
          <input required type="password" dir="ltr" minLength={isNew ? 10 : undefined} autoComplete={isNew ? "new-password" : "current-password"}
            value={password} onChange={(e) => setPassword(e.target.value)} />
        </Field>
        {isNew && (
          <Field label={t.auth.currency}>
            <select value={currency} onChange={(e) => setCurrency(e.target.value as Currency)}>
              {CURRENCIES.map((c) => <option key={c}>{c}</option>)}
            </select>
          </Field>
        )}
        <ErrorText code={error} />
        <button className="primary" disabled={busy}>{isNew ? t.auth.register : t.auth.login}</button>
        <button type="button" className="link" onClick={() => setMode(isNew ? "login" : "register")}>
          {isNew ? t.auth.toLogin : t.auth.toRegister}
        </button>
      </form>
    </div>
  );
}
