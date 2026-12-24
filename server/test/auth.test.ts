import { test } from "node:test";
import assert from "node:assert/strict";
import { all, one } from "../src/db.ts";
import { startServer } from "./helpers.ts";

const s = await startServer();
const account = { email: "Sana@Example.com ", password: "correct horse", displayName: "Sana" };

test("register, log out, log in", async () => {
  const c = s.client();
  const reg = await c.call("POST", "/api/auth/register", account);
  assert.equal(reg.status, 201);
  assert.equal(reg.body.email, "sana@example.com");
  assert.match(reg.setCookie!, /HttpOnly/);
  assert.match(reg.setCookie!, /SameSite=Strict/);

  const old = c.cookie;
  assert.equal((await c.call("POST", "/api/auth/logout")).status, 204);
  c.cookie = old;
  assert.equal((await c.call("GET", "/api/me")).status, 401, "a logged-out token must be dead on the server too");

  assert.equal((await c.call("POST", "/api/auth/login", { email: "sana@example.com", password: "correct horse" })).status, 200);
  assert.equal((await c.call("GET", "/api/me")).body.displayName, "Sana");
});

test("neither the password nor the session token is stored", async () => {
  const c = await s.user("hashcheck");
  const dump = JSON.stringify([all(s.db, "SELECT * FROM users"), all(s.db, "SELECT * FROM sessions")]);
  assert.ok(!dump.includes("correct horse"));
  assert.ok(!dump.includes(c.cookie.slice(4)));
  assert.ok(!JSON.stringify((await c.call("GET", "/api/me")).body).includes("scrypt"));
});

test("a wrong password and an unknown email look the same", async () => {
  await s.user("real");
  const wrong = await s.client().call("POST", "/api/auth/login", { email: "real@example.com", password: "nope nope nope" });
  const unknown = await s.client().call("POST", "/api/auth/login", { email: "ghost@example.com", password: "nope nope nope" });
  assert.deepEqual([wrong.status, wrong.body], [unknown.status, unknown.body]);
  assert.equal(wrong.status, 401);
});

test("bad input is refused with the field names", async () => {
  const c = s.client();
  const r = await c.call("POST", "/api/auth/register", { email: "not-an-email", password: "short", displayName: " " });
  assert.equal(r.status, 400);
  assert.deepEqual(r.body.fields.sort(), ["displayName", "email", "password"]);
  assert.equal((await c.call("POST", "/api/auth/register", "{broken")).status, 400);
  assert.equal((await c.call("POST", "/api/auth/register", { ...account, email: "x@example.com", isAdmin: true })).status, 400);
});

test("the same email cannot register twice", async () => {
  await s.user("twice");
  const r = await s.client().call("POST", "/api/auth/register", { ...account, email: "TWICE@example.com" });
  assert.equal(r.status, 409);
});

test("an expired session no longer works", async () => {
  const c = await s.user("expired");
  s.db.exec("UPDATE sessions SET expires_at = 1 WHERE user_id = (SELECT id FROM users WHERE email = 'expired@example.com')");
  assert.equal((await c.call("GET", "/api/me")).status, 401);
});

test("a write from another website is refused", async () => {
  const c = await s.user("csrf");
  assert.equal((await c.call("PATCH", "/api/me", { displayName: "Hacked" }, { origin: "https://evil.example" })).status, 403);
  assert.equal((await c.call("PATCH", "/api/me", { displayName: "Hacked" }, { origin: "null" })).status, 403);
  assert.equal((await c.call("PATCH", "/api/me", { displayName: "Me" }, { origin: s.url })).status, 200);
});

test("password guessing is slowed down", async () => {
  const limited = await startServer({ authAttempts: 3 });
  const c = limited.client();
  const statuses = [];
  for (let i = 0; i < 4; i++) statuses.push((await c.call("POST", "/api/auth/login", { email: "a@example.com", password: "x" })).status);
  assert.deepEqual(statuses, [401, 401, 401, 429]);
});

test("deleting the account needs the password and removes the data", async () => {
  const c = await s.user("leaver");
  assert.equal((await c.call("DELETE", "/api/me", { password: "wrong" })).status, 403);
  assert.equal((await c.call("DELETE", "/api/me", { password: "correct horse" })).status, 204);
  assert.equal(one(s.db, "SELECT 1 FROM users WHERE email = 'leaver@example.com'"), undefined);
  assert.equal((await c.call("GET", "/api/me")).status, 401);
});
