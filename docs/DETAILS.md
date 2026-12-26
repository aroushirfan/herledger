# HerLedger, details for developers

The simple version is in the [README](../README.md).

A private savings book for women, with a tracker for the family committee (kameti, BC, ROSCA). In English and Urdu.

![The committee page: a circle of eight turns, who has paid this round, and where everyone stands](committee.png)

Many women in South Asia save small amounts out of sight, and save together in committees: everyone pays the same sum each month, and each month one person takes the whole pot. The record is often a notebook or a group chat. HerLedger is that notebook, with the arithmetic done.

It only keeps the record. **It never holds or moves money.**

| Savings goal | Urdu on a phone |
|---|---|
| ![Goal page with a balance chart and a ruled ledger](goal.png) | ![The savings page in Urdu, right to left](goals-urdu-phone.png) |

## What it does

- **Goals** with an optional date. It works out how much to put aside each week to get there.
- **A ledger that is never edited.** Undo adds a second line that cancels the first, so the history stays honest.
- **Streaks** for weeks in a row with a deposit. The current week does not count against you until it is over.
- **Committees** with turn order or a random draw, who has paid, whose turn it is, trading turns, and each member's position: who is ahead and who still owes.
- **A reminder to paste** into the group chat, naming who still has to pay.
- **English and Urdu**, with a full right-to-left layout.
- **For a phone that others can see:** hide every amount, or leave quickly (logs out and opens a weather page).
- **Your data is yours:** download everything as JSON, or delete the account and all of its records.

## Run it

You need Node 24 or newer. There is no database to install.

```
npm install
npm run build
npm run seed     # optional demo account, prints the login
npm start        # http://127.0.0.1:4310
```

For development, run `npm run dev:api` and `npm run dev:web` in two terminals and open http://127.0.0.1:4311.

| Setting | Default | Meaning |
|---|---|---|
| `PORT`, `HOST` | `4310`, `127.0.0.1` | Where the server listens |
| `DB_PATH` | `data/herledger.db` | The database file |
| `SECURE_COOKIES` | off | Set it to `true` when serving over HTTPS |

## Tests

```
npm run check       # types, unit and API tests, build
npm run test:e2e    # five browser tests on a throwaway database (needs a build, and once: npx playwright install chromium)
```

## How it is built

React 19 and Vite, Express 5, SQLite through Node's own `node:sqlite` module (still marked as not final by Node), TypeScript everywhere. Node runs the TypeScript directly, so the server has no build step.

```
shared/   money and dates, used by both sides
server/   ledger.ts and committee.ts hold the rules with no database in them;
          goals.ts and committees.ts connect them to the API
client/   the screens, en.ts and ur.ts hold every text
e2e/      browser tests
```

Decisions worth knowing:

- **Money is whole paisa or cents.** 0.1 + 0.2 is not 0.3 in floating point. "1.500" is refused, because it means 1500 to some people and 1.5 to others.
- **No day may end below zero.** Checking only today's balance would let a withdrawal dated last month slip through.
- **Pressing save twice saves once.** Each entry carries an id made in the browser, and the database accepts it only once per goal.
- **Passwords** are hashed with scrypt. The session token sits in an HttpOnly, SameSite=Strict cookie, and the database holds only its hash.
- **Every query is tied to the logged-in user.** Someone else's goal gives the same 404 as one that does not exist.

## Known limits

- The database file is **not encrypted**. Whoever runs the server can read it.
- "Leave quickly" cannot clear the browser history. The app says so.
- Signing up with a used email says that it is taken, so a stranger could learn that an account exists.
- There is no password reset, because there is no email sending. The login limit is kept in memory, so it works for one server process.
- A committee is kept by one person. Members do not have their own logins.
- The Urdu was written with AI help and still needs a careful read by a native speaker.
- It has not been tried by real users yet, and it is not deployed. There is no Dockerfile, because I could not test one.

Started in December 2026 and built with Claude Code.
