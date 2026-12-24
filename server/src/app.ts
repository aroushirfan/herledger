import express, { type Express } from "express";
import { existsSync } from "node:fs";
import { join } from "node:path";
import { checkLogin, currentUser, endSession, hashPassword, rateLimit, requireUser, startSession, verifyPassword, type User } from "./auth.ts";
import { all, one, run, type Db } from "./db.ts";
import { committeeRoutes } from "./committees.ts";
import { AppError, errorHandler, notFound } from "./errors.ts";
import { goalRoutes } from "./goals.ts";
import * as v from "./validation.ts";

export interface AppOptions {
  /** Send the session cookie over HTTPS only. */
  secureCookies?: boolean;
  /** Folder with the built client, when this server should also serve it. */
  clientDir?: string;
  authAttempts?: number;
}

const publicUser = (u: User) => ({
  email: u.email,
  displayName: u.display_name,
  locale: u.locale,
  currency: u.currency,
});

export function createApp(db: Db, options: AppOptions = {}): Express {
  const { secureCookies = false, clientDir, authAttempts = 10 } = options;
  const app = express();
  app.disable("x-powered-by");

  app.use((req, res, next) => {
    res.set({
      "Content-Security-Policy":
        "default-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; frame-ancestors 'none'; base-uri 'none'; form-action 'self'",
      "X-Content-Type-Options": "nosniff",
      "Referrer-Policy": "no-referrer",
    });
    if (req.path.startsWith("/api")) res.set("Cache-Control", "no-store");
    next();
  });

  // Browsers send Origin with every write. Together with the SameSite=Strict
  // cookie this stops another website from acting as the logged-in user.
  app.use("/api", (req, _res, next) => {
    const origin = req.headers.origin;
    const sameSite = !origin || (URL.canParse(origin) && new URL(origin).host === req.headers.host);
    if (req.method !== "GET" && !sameSite)
      throw new AppError(403, "wrong_origin");
    next();
  });
  app.use("/api", express.json({ limit: "20kb" }));

  app.get("/api/health", (_req, res) => void res.json({ ok: true }));

  const authLimit = rateLimit(authAttempts, 15 * 60_000, (req) => req.ip ?? "unknown");

  app.post("/api/auth/register", authLimit, async (req, res) => {
    const body = v.register.parse(req.body);
    const hash = await hashPassword(body.password);
    const added = run(
      db,
      "INSERT INTO users (email, display_name, password_hash, locale, currency) VALUES (?, ?, ?, ?, ?) ON CONFLICT (email) DO NOTHING",
      body.email, body.displayName, hash, body.locale, body.currency,
    );
    if (added.changes === 0) throw new AppError(409, "email_taken");
    startSession(db, res, added.id, secureCookies);
    res.status(201).json(publicUser(one<User>(db, "SELECT * FROM users WHERE id = ?", added.id)!));
  });

  app.post("/api/auth/login", authLimit, async (req, res) => {
    const body = v.login.parse(req.body);
    const user = await checkLogin(db, body.email, body.password);
    startSession(db, res, user.id, secureCookies);
    res.json(publicUser(user));
  });

  app.post("/api/auth/logout", (req, res) => {
    endSession(db, req, res);
    res.status(204).end();
  });

  // Everything below needs a session.
  app.use("/api", requireUser(db));

  app.get("/api/me", (_req, res) => void res.json(publicUser(currentUser(res))));

  app.patch("/api/me", (req, res) => {
    const body = v.profile.parse(req.body);
    const u = currentUser(res);
    run(
      db,
      "UPDATE users SET display_name = ?, locale = ?, currency = ? WHERE id = ?",
      body.displayName ?? u.display_name, body.locale ?? u.locale, body.currency ?? u.currency, u.id,
    );
    res.json(publicUser(one<User>(db, "SELECT * FROM users WHERE id = ?", u.id)!));
  });

  app.delete("/api/me", authLimit, async (req, res) => {
    const { password } = v.passwordOnly.parse(req.body);
    const u = currentUser(res);
    if (!(await verifyPassword(password, u.password_hash))) throw new AppError(403, "wrong_password");
    run(db, "DELETE FROM users WHERE id = ?", u.id); // everything else cascades
    res.clearCookie("sid", { path: "/" });
    res.status(204).end();
  });

  /** Her data is hers: everything we hold about her, in one readable file. */
  app.get("/api/me/export", (_req, res) => {
    const u = currentUser(res);
    const mine = (table: string) =>
      all(db, `SELECT t.* FROM ${table} t JOIN committees c ON c.id = t.committee_id WHERE c.user_id = ?`, u.id);
    res.attachment("herledger-export.json").json({
      note: "Amounts ending in _minor are in hundredths: 150000 means 1500.00",
      account: publicUser(u),
      goals: all(db, "SELECT * FROM goals WHERE user_id = ?", u.id),
      entries: all(db, "SELECT e.* FROM entries e JOIN goals g ON g.id = e.goal_id WHERE g.user_id = ?", u.id),
      committees: all(db, "SELECT * FROM committees WHERE user_id = ?", u.id),
      members: mine("members"),
      payments: mine("payments"),
      payouts: mine("payouts"),
    });
  });

  app.use("/api", goalRoutes(db));
  app.use("/api", committeeRoutes(db));

  app.use("/api", () => {
    throw notFound();
  });

  if (clientDir && existsSync(clientDir)) {
    app.use(express.static(clientDir, { index: "index.html" }));
    app.get(/.*/, (_req, res) => res.sendFile(join(clientDir, "index.html")));
  }
  app.use(errorHandler);
  return app;
}
