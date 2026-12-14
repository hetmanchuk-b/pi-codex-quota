import {CodexUsage, QuotaWindow} from "./types";

function asRecord(value: unknown): Record<string, unknown> | null {
  if (!value === null || typeof value !== 'object' || Array.isArray(value)) {
    return null
  }
  return value as Record<string, unknown>
}

function isFiniteNumber(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value)
}

function parseWindow(value: unknown, now: number): QuotaWindow | null {
  const row = asRecord(value)
  if (!row) return null

  const used = row.used_percent
  const seconds = row.limit_window_seconds
  if (!isFiniteNumber(used) || used < 0 || used > 100) return null
  if (!isFiniteNumber(seconds) || seconds <= 0) return null

  let resetAt: number | null = null
  if (isFiniteNumber(row.reset_at) && row.reset_at > 0) {
    resetAt = row.reset_at * 1000
  } else if (isFiniteNumber(row.reset_after_seconds) && row.reset_after_seconds >= 0) {
    resetAt = now + row.reset_after_seconds * 1000
  }

  if (resetAt !== null && (!Number.isFinite(resetAt) || Math.abs(resetAt) > 8_640_000_000_000_000)) {
    resetAt = null
  }

  return {usedPercent: used, durationMinutes: seconds / 60, resetAt}
}

export function parseCodexUsage(raw: unknown, now: number = Date.now()): CodexUsage {
  if (!Number.isFinite(now) || Math.abs(now) > 8_640_000_000_000_000) {
    throw new Error('Invalid receipt time')
  }

  const root = asRecord(raw)
  const limits = asRecord(root?.rate_limit)
  if (!limits) throw new Error('Usage response has no rate_limit object')

  const result: CodexUsage = {
    planType: typeof root?.plan_type === 'string' ? root.plan_type : undefined,
    fiveHour: null,
    weekly: null,
    otherWindows: [],
    warnings: [],
    updatedAt: now,
  }

  for (const key of ["primary_window", "secondary_window"] as const) {
    const value = limits[key]
    if (value === null || value === undefined) continue

    const window = parseWindow(value, now)
    if (!window) {
      result.warnings.push(`${key} has invalid quota fields`)
      continue
    }

    if (window.durationMinutes === 300 && !result.fiveHour) {
      result.fiveHour = window
    } else if (window.durationMinutes === 7 * 24 * 60 && !result.weekly) {
      result.weekly = window
    } else {
      result.otherWindows.push(window)
    }
  }

  if (!result.fiveHour && !result.weekly && result.otherWindows.length === 0) {
    throw new Error('Usage response has no valid quota windows')
  }
  return result
}