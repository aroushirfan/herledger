import { resolve } from "node:path";
import { createApp } from "./app.ts";
import { openDb } from "./db.ts";

const root = resolve(import.meta.dirname, "../..");
const port = Number(process.env.PORT ?? 4310);
const host = process.env.HOST ?? "127.0.0.1";
const db = openDb(process.env.DB_PATH ?? resolve(root, "data/herledger.db"));

const server = createApp(db, {
  secureCookies: process.env.SECURE_COOKIES === "true",
  clientDir: resolve(root, "dist"),
}).listen(port, host, () => console.log(`HerLedger on http://${host}:${port}`));

for (const signal of ["SIGINT", "SIGTERM"] as const)
  process.on(signal, () => server.close(() => (db.close(), process.exit(0))));
