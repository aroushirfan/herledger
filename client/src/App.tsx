import { useEffect, useMemo, useState } from "react";
import { api, setOnLoggedOut, type User } from "./api.ts";
import { AuthPage } from "./AuthPage.tsx";
import { CommitteeForm, CommitteeList, CommitteePage } from "./Committees.tsx";
import { en } from "./en.ts";
import { GoalForm, GoalList, GoalPage } from "./Goals.tsx";
import { SettingsPage } from "./Settings.tsx";
import { SettingsContext, type Locale } from "./ui.tsx";
import { ur } from "./ur.ts";

const remember = (key: string, value: string) => localStorage.setItem(`herledger.${key}`, value);
const recall = (key: string) => localStorage.getItem(`herledger.${key}`);

/** Addresses look like #/goals/3, so the server needs no page routes. */
function useRoute() {
  const read = () => location.hash.slice(2).split("/");
  const [route, setRoute] = useState(read);
  useEffect(() => {
    const update = () => (setRoute(read()), window.scrollTo(0, 0));
    addEventListener("hashchange", update);
    return () => removeEventListener("hashchange", update);
  }, []);
  return route;
}

function leaveQuickly() {
  // keepalive lets the logout finish after this page is gone.
  void fetch("/api/auth/logout", { method: "POST", keepalive: true });
  location.replace("https://www.bbc.com/weather");
}

export function App() {
  const [user, setUser] = useState<User | null | undefined>(undefined);
  const [guestLocale, setGuestLocale] = useState<Locale>(recall("locale") === "ur" ? "ur" : "en");
  const [hidden, setHidden] = useState(recall("hidden") === "1");
  const [section = "", id = ""] = useRoute();

  const locale = user?.locale ?? guestLocale;
  const t = locale === "ur" ? ur : en;
  const settings = useMemo(() => ({ t, locale, hidden }), [t, locale, hidden]);

  useEffect(() => {
    setOnLoggedOut(() => setUser(null));
    api<User>("GET", "/me").then(setUser, () => setUser(null));
  }, []);
  useEffect(() => {
    document.documentElement.lang = locale;
    document.documentElement.dir = locale === "ur" ? "rtl" : "ltr";
    remember("locale", locale);
  }, [locale]);

  if (user === undefined) return null;

  const page = !user ? null
    : section === "committees" ? (
        id === "new" ? <CommitteeForm user={user} /> : id ? <CommitteePage key={id} id={id} /> : <CommitteeList />
      )
    : section === "settings" ? <SettingsPage user={user} onUser={setUser} />
    : id === "new" ? <GoalForm user={user} />
    : id ? <GoalPage key={id} id={id} />
    : <GoalList />;

  return (
    <SettingsContext value={settings}>
      <header className="cover">
        <div className="cover-row">
          <a className="brand" href="#/goals" lang="en">HerLedger</a>
          {user ? (
            <>
              <button aria-pressed={hidden} onClick={() => (remember("hidden", hidden ? "0" : "1"), setHidden(!hidden))}>
                {hidden ? t.show : t.hide}
              </button>
              <button onClick={leaveQuickly}>{t.leave}</button>
            </>
          ) : (
            <button lang={locale === "ur" ? "en" : "ur"} onClick={() => setGuestLocale(locale === "ur" ? "en" : "ur")}>
              {locale === "ur" ? "English" : "اردو"}
            </button>
          )}
        </div>
        {user && (
          <nav aria-label={t.nav.main}>
            {(["goals", "committees", "settings"] as const).map((name) => (
              <a key={name} href={`#/${name}`} aria-current={(section || "goals") === name ? "page" : undefined}>{t.nav[name]}</a>
            ))}
          </nav>
        )}
      </header>
      <main>{page ?? <AuthPage onUser={setUser} />}</main>
    </SettingsContext>
  );
}
