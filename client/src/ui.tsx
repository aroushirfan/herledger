import { createContext, useCallback, useContext, useEffect, useRef, useState, type FormEvent, type ReactNode } from "react";
import { formatMoney, parseAmount, type Currency } from "../../shared/money.ts";
import { api, ApiError } from "./api.ts";
import { en, type Texts } from "./en.ts";

export type Locale = "en" | "ur";
interface Settings { t: Texts; locale: Locale; hidden: boolean }
export const SettingsContext = createContext<Settings>({ t: en, locale: "en", hidden: false });
export const useSettings = () => useContext(SettingsContext);

export function useDate() {
  const { locale } = useSettings();
  return (iso: string) =>
    new Intl.DateTimeFormat(locale === "ur" ? "ur-PK" : "en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" })
      .format(new Date(`${iso}T00:00:00Z`));
}

/** Every amount on screen goes through here, so hiding them cannot miss one. */
export function Money({ minor, currency, sign }: { minor: number; currency: Currency; sign?: boolean }) {
  const { locale, hidden } = useSettings();
  if (hidden) return <bdi className="money" aria-label="hidden">••••</bdi>;
  return <bdi className="money" dir="ltr">{sign && minor > 0 ? "+" : ""}{formatMoney(minor, currency, locale)}</bdi>;
}

export function PageTitle({ children }: { children: ReactNode }) {
  const ref = useRef<HTMLHeadingElement>(null);
  // Moves screen readers and the keyboard to the new page after navigation.
  useEffect(() => ref.current?.focus({ preventScroll: true }), []);
  return <h1 ref={ref} tabIndex={-1}>{children}</h1>;
}

export function Field({ label, hint, error, children }: { label: string; hint?: ReactNode; error?: string; children: ReactNode }) {
  return (
    <label className="field">
      <span>{label}</span>
      {children}
      {error ? <small className="error" role="alert">{error}</small> : hint ? <small>{hint}</small> : null}
    </label>
  );
}

/** Shows how the typed amount was understood, before anything is saved. */
export function AmountField({ label, value, onChange, currency, showError }: {
  label: string; value: string; onChange: (v: string) => void; currency: Currency; showError: boolean;
}) {
  const { t } = useSettings();
  const minor = parseAmount(value);
  return (
    <Field label={label} hint={minor ? <>= <Money minor={minor} currency={currency} /></> : <>&nbsp;</>} error={showError && !minor ? t.goalForm.badAmount : undefined}>
      <input inputMode="decimal" autoComplete="off" dir="ltr" value={value} onChange={(e) => onChange(e.target.value)} />
    </Field>
  );
}

export function useLoad<T>(path: string) {
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState("");
  const load = useCallback(() => {
    setError("");
    api<T>("GET", path).then(setData, (e: ApiError) => setError(e.code));
  }, [path]);
  useEffect(load, [load]);
  return { data, setData, error, load };
}

/** Runs one action at a time and keeps its error, for forms and buttons. */
export function useAction() {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const run = async (fn: () => Promise<unknown>) => {
    if (busy) return;
    setBusy(true);
    setError("");
    try {
      await fn();
    } catch (e) {
      setError(e instanceof ApiError ? e.code : "server_error");
    } finally {
      setBusy(false);
    }
  };
  const submit = (fn: () => Promise<unknown>) => (e: FormEvent) => (e.preventDefault(), void run(fn));
  return { busy, error, run, submit };
}

export function ErrorText({ code }: { code: string }) {
  const { t } = useSettings();
  return code ? <p className="error" role="alert">{t.errors[code] ?? t.errors.server_error}</p> : null;
}

export function LoadState({ error, retry }: { error: string; retry: () => void }) {
  const { t } = useSettings();
  if (!error) return <p className="muted" role="status">{t.loading}</p>;
  return <div className="empty"><ErrorText code={error} /><button className="quiet" onClick={retry}>{t.tryAgain}</button></div>;
}
