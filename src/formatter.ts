import {CodexUsage, QuotaWindow} from "./types";

export function formatDuration(milliseconds: number): string {
  if (milliseconds <= 0) return "reset due";
  if (milliseconds < 60_000) return "<1m";

  const totalMinutes = Math.floor(milliseconds / 60_000);
  const days = Math.floor(totalMinutes / 1440);
  const hours = Math.floor((totalMinutes % 1440) / 60);
  const minutes = totalMinutes % 60;
  if (days > 0) return `${days}d ${hours}h`;
  if (hours > 0) return `${hours}h ${minutes}m`;
  return `${minutes}m`;
}

export function formatQuotaWindow(
  label: string,
  window: QuotaWindow | null,
  now: number
): string {
  if (!window) return `${label}: unavailable`

  const remaining = getRemainingPercent(window.usedPercent)
  const reset = window.resetAt !== null ? formatDuration(window.resetAt - now) : 'unknown'
  return `${label}: ${remaining}% left (reset: ${reset})`
}

export function formatStatus(usage: CodexUsage, now: number): string {
  const parts = [
    "Codex",
    formatQuotaWindow("5h", usage.fiveHour, now),
    formatQuotaWindow("Week", usage.weekly, now),
  ];
  if (usage.otherWindows.length > 0) parts.push("more in /quota");
  if (usage.warnings.length > 0) parts.push("partial data");
  return parts.join(" | ");
}

function getRemainingPercent(usedPercent: number): number {
  return Math.round(100 - usedPercent);
}