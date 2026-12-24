import { createHash, randomBytes, scrypt, timingSafeEqual, type ScryptOptions } from "node:crypto";
import type { NextFunction, Request, Response } from "express";
import { one, run, type Db } from "./db.ts";
import { AppError } from "./errors.ts";
import type { Currency } from "../../shared/money.ts";

const SESSION_DAYS = 14;
const COST = { N: 2 ** 15, r: 8, p: 3, maxmem: 64 * 1024 * 1024 };

const derive = (password: string, salt: Buffer, length: number, options: ScryptOptions) =>
  new Promise<Buffer>((resolve, reject) =>
    scrypt(password.normalize("NFKC"), salt, length, options, (e, key) => (e ? reject(e) : resolve(key))),
  );

/** The cost settings are stored with the hash, so they can be raised later. */
export async function hashPassword(password: string): Promise<string> {
  const salt = randomBytes(16);
  const key = await derive(password, salt, 32, COST);
  return ["scrypt", COST.N, COST.r, COST.p, salt.toString("base64"), key.toString("base64")].join("$");
}

export async function verifyPassword(password: string, stored: string): Promise<boolean> {
  const [, n, r, p, salt, hash] = stored.split("$");
  const expected = Buffer.from(hash!, "base64");
  const options = { N: Number(n), r: Number(r), p: Number(p), maxmem: COST.maxmem };
  return timingSafeEqual(expected, await derive(password, Buffer.from(salt!, "base64"), expected.length, options));
}

/** Compared against when the email is unknown, so both answers take as long. */
const decoy = hashPassword(randomBytes(16).toString("hex"));

export interface User {
  id: number;
  email: string;
  display_name: string;
  locale: "en" | "ur";
  currency: Currency;
  password_hash: string;
}

export async function checkLogin(db: Db, email: string, password: string): Promise<User> {
  const user = one<User>(db, "SELECT * FROM users WHERE email = ?", email);
  const ok = await verifyPassword(password, user?.password_hash ?? (await decoy));
  if (!user || !ok) throw new AppError(401, "wrong_login");
  return user;
}

/** Only a hash of the token is stored. A stolen database holds no usable session. */
const sha256 = (token: string) => createHash("sha256").update(token).digest("hex");

export function startSession(db: Db, res: Response, userId: number, secure: boolean) {
  const token = randomBytes(32).toString("base64url");
  const maxAge = SESSION_DAYS * 86_400_000;
  run(db, "DELETE FROM sessions WHERE expires_at < ?", Date.now());
  run(db, "INSERT INTO sessions VALUES (?, ?, ?)", sha256(token), userId, Date.now() + maxAge);
  res.cookie("sid", token, { httpOnly: true, sameSite: "strict", secure, path: "/", maxAge });
}

const readToken = (req: Request) => /(?:^|;\s*)sid=([\w-]{43})(?:;|$)/.exec(req.headers.cookie ?? "")?.[1];

export function endSession(db: Db, req: Request, res: Response) {
  const token = readToken(req);
  if (token) run(db, "DELETE FROM sessions WHERE token_hash = ?", sha256(token));
  res.clearCookie("sid", { path: "/" });
}

export function requireUser(db: Db) {
  return (req: Request, res: Response, next: NextFunction) => {
    const token = readToken(req);
    const user = token
      ? one<User>(
          db,
          "SELECT u.* FROM sessions s JOIN users u ON u.id = s.user_id WHERE s.token_hash = ? AND s.expires_at > ?",
          sha256(token),
          Date.now(),
        )
      : undefined;
    if (!user) throw new AppError(401, "not_logged_in");
    res.locals.user = user;
    next();
  };
}

export const currentUser = (res: Response) => res.locals.user as User;

/**
 * Counts attempts per key in memory. Enough for one server process. With
 * several processes the counter would have to move into a shared store.
 */
export function rateLimit(max: number, windowMs: number, key: (req: Request) => string) {
  const hits = new Map<string, { count: number; resetAt: number }>();
  return (req: Request, res: Response, next: NextFunction) => {
    const now = Date.now();
    if (hits.size > 10_000) for (const [k, v] of hits) if (v.resetAt <= now) hits.delete(k);
    const k = key(req);
    let entry = hits.get(k);
    if (!entry || entry.resetAt <= now) hits.set(k, (entry = { count: 0, resetAt: now + windowMs }));
    if (++entry.count > max) {
      res.setHeader("Retry-After", Math.ceil((entry.resetAt - now) / 1000));
      throw new AppError(429, "too_many_attempts");
    }
    next();
  };
}
