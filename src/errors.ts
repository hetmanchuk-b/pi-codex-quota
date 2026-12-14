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
  if (!value?.trim()) return 0;
  const text = value.trim();
  const at = /^\d+$/.test(text)
    ? now + Number(text) * 1000
    : Date.parse(text);
  if (!Number.isFinite(at) || at > 8_640_000_000_000_000) return 0;
  return Math.max(now, at);
}