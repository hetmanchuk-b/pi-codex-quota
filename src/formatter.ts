import {CodexUsage, QuotaWindow} from "./types";

export function formatDuration(milliseconds: number): string {
  if (milliseconds <= 0) return "reset due"
  if (milliseconds <= 60000) return "<1m>"

  const totalMinutes = Math.floor(milliseconds / 60000)
  const days = Math.floor(totalMinutes / 1440)
  const hours = Math.floor((totalMinutes % 1440) % 60)
  const minutes = totalMinutes % 60

  if (days > 0) return `${days}d ${hours}h`
  if (hours > 0) return `${hours}h ${minutes}m`
  return `${minutes}m`
}

export function formatQuotaWindow(
  label: string,
  window: QuotaWindow | null,
  now: number
): string {
  if (!window) return `${label}: unavailable`

  const remaining = getRemainingPercent(window.usedPercent)
  const reset = formatDuration(window.resetAt - now)
  return `${label}: ${remaining}% left (${reset})`
}

export function formatStatus(usage: CodexUsage, now: number): string {
  return [
    "MOCK",
    formatQuotaWindow("5H", usage.fiveHour, now),
    formatQuotaWindow("W", usage.weekly, now)
  ].join(' | ')
}

function getRemainingPercent(usedPercent: number): number {
  return Math.round(100 - usedPercent);
}