import {nonEmptyStringSchema, timestampSchema} from "./schemas";

export type QuotaErrorCode =
  | "login" | "account" | "unsupported" | "unauthorized" | "forbidden"
  | "rate-limit" | "server" | "http" | "timeout" | "network" | "schema";

export class QuotaError extends Error {
  code: QuotaErrorCode;
  retryAt: number;

  constructor(code: QuotaErrorCode, message: string, retryAt = 0) {
    super(message);
    this.name = "QuotaError";
    this.code = code;
    this.retryAt = retryAt;
  }
}

export function isRetryable(error: QuotaError): boolean {
  return ["network", "timeout", "rate-limit", "server"].includes(error.code);
}

export function parseRetryAfter(
  value: string | null,
  now: number,
): number {
  const parsed = nonEmptyStringSchema.safeParse(value);
  if (!parsed.success || !timestampSchema.safeParse(now).success) return 0;
  const text = parsed.data;
  const at = /^\d+$/.test(text)
    ? now + Number(text) * 1000
    : Date.parse(text);
  if (!timestampSchema.safeParse(at).success) return 0;
  return Math.max(now, at);
}