import type { AddressInfo } from "node:net";
import { after } from "node:test";
import { createApp, type AppOptions } from "../src/app.ts";
import { openDb } from "../src/db.ts";

/** A real server on a free port with an empty in-memory database. */
export async function startServer(options: AppOptions = {}) {
  const db = openDb(":memory:");
  const server = createApp(db, { authAttempts: 1000, ...options }).listen(0, "127.0.0.1");
  await new Promise((r) => server.once("listening", r));
  after(() => void (server.closeAllConnections(), server.close(), db.close()));
  const url = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;

  /** One browser with its own cookie. */
  function client() {
    let cookie = "";
    const call = async (method: string, path: string, body?: unknown, headers: Record<string, string> = {}) => {
      const res = await fetch(url + path, {
        method,
        headers: { ...(body === undefined ? {} : { "Content-Type": "application/json" }), cookie, ...headers },
        body: body === undefined ? undefined : typeof body === "string" ? body : JSON.stringify(body),
      });
      const set = res.headers.get("set-cookie");
      if (set) cookie = set.split(";")[0]!;
      const text = await res.text();
      return { status: res.status, body: text ? JSON.parse(text) : null, setCookie: set, headers: res.headers };
    };
    return { call, get cookie() { return cookie; }, set cookie(c) { cookie = c; } };
  }

  async function user(name = "amna") {
    const c = client();
    const r = await c.call("POST", "/api/auth/register", { email: `${name}@example.com`, password: "correct horse", displayName: name });
    if (r.status !== 201) throw new Error(JSON.stringify(r.body));
    return c;
  }
  return { db, url, client, user };
}

export const uuid = () => crypto.randomUUID();
export const utcToday = () => new Date().toISOString().slice(0, 10);
