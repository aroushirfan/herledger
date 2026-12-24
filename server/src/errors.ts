import type { NextFunction, Request, Response } from "express";
import { ZodError } from "zod";

/** The code is stable, so the client can show the message in English or Urdu. */
export class AppError extends Error {
  readonly status: number;
  readonly code: string;
  constructor(status: number, code: string) {
    super(code);
    this.status = status;
    this.code = code;
  }
}

export const notFound = () => new AppError(404, "not_found");

export function errorHandler(err: unknown, _req: Request, res: Response, _next: NextFunction) {
  if (err instanceof AppError) {
    res.status(err.status).json({ error: err.code });
  } else if (err instanceof ZodError) {
    res.status(400).json({ error: "invalid_input", fields: [...new Set(err.issues.map((i) => i.path.join(".")))] });
  } else if (typeof err === "object" && err && "type" in err && String(err.type).startsWith("entity.")) {
    res.status(400).json({ error: "invalid_input", fields: [] });
  } else {
    console.error(err);
    res.status(500).json({ error: "server_error" });
  }
}
