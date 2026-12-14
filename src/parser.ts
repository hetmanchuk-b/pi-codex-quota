import {CodexUsage, QuotaWindow} from "./types";
import {codexUsageResponseSchema, quotaWindowResponseSchema, timestampSchema} from "./schemas";

function parseWindow(value: unknown, now: number): QuotaWindow | null {
  const parsed = quotaWindowResponseSchema.safeParse(value)
  if (!parsed.success) return null
  const row = parsed.data

  let resetAt: number | null = null
  if (row.reset_at !== undefined) {
    resetAt = row.reset_at * 1000
  } else if (row.reset_after_seconds !== undefined) {
    resetAt = now + row.reset_after_seconds * 1000
  }

  if (!timestampSchema.nullable().safeParse(resetAt).success) {
    resetAt = null
  }

  return {usedPercent: row.used_percent, durationMinutes: row.limit_window_seconds / 60, resetAt}
}

export function parseCodexUsage(raw: unknown, now: number = Date.now()): CodexUsage {
  if (!timestampSchema.safeParse(now).success) {
    throw new Error('Invalid receipt time')
  }

  const parsed = codexUsageResponseSchema.safeParse(raw)
  if (!parsed.success) throw new Error('Usage response has no rate_limit object')
  const root = parsed.data
  const limits = root.rate_limit

  const result: CodexUsage = {
    planType: root.plan_type,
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