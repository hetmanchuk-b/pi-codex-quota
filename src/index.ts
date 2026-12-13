import type {ExtensionAPI} from "@earendil-works/pi-coding-agent";
import {CodexUsage} from "./types";
import {formatQuotaWindow, formatStatus} from "./formatter";
import {getCodexCredentials} from "./auth";
import {fetchCodexUsage} from "./client";

function createMockUsage(now: number): CodexUsage {
  return {
    planType: "plus",
    fiveHour: {
      usedPercent: 22,
      resetAt: now + 2 * 60 * 60 * 1000,
      durationMinutes: 300
    },
    weekly: {
      usedPercent: 58,
      resetAt: now + 3 * 24 * 60 * 60 * 1000,
      durationMinutes: 10_000,
    },
    updatedAt: now
  }
}

export default function (pi: ExtensionAPI) {
  let usage: CodexUsage | null = null;

  pi.on('session_start', (_event, ctx) => {
    const now = Date.now();
    usage = createMockUsage(now);

    if (!ctx.hasUI) return

    ctx.ui.setStatus("codex-quota", formatStatus(usage, now))
  })

  pi.registerCommand("quota", {
    description: "Show mock Codex subscription limits",
    handler: async (_args, ctx) => {
      if (!ctx.hasUI) return
      if (!usage) {
        ctx.ui.notify("Quota data in unavailable", "warning")
        return
      }

      const now = Date.now();
      ctx.ui.setStatus("codex-quota", formatStatus(usage, now))
      ctx.ui.setWidget("codex-quota-details", [
        `MOCK DATA | Plan: ${usage.planType ?? "unknown"}`,
        formatQuotaWindow('5-hour limit', usage.fiveHour, now),
        formatQuotaWindow('Weekly limit', usage.weekly, now),
        `Updated: ${new Date(usage.updatedAt).toLocaleTimeString()}`,
        'Hide details with /quota-hide'
      ])
    }
  })

  pi.registerCommand("quota-hide", {
    description: "Hide quota details",
    handler: async (_args, ctx) => {
      if (!ctx.hasUI) return
      ctx.ui.setWidget("codex-quota-details", undefined)
    }
  })

  pi.registerCommand('quota-check', {
    description: "Check Codex usage endpoint",
    handler: async (_args, ctx) => {
      if (!ctx.hasUI) return

      try {
        const credentials = await getCodexCredentials(ctx)
        const raw = await fetchCodexUsage(credentials)
        const isObject = raw !== null && typeof raw === 'object' && !Array.isArray(raw)
        ctx.ui.notify(
          isObject ? 'Usage JSON received' : 'Unexpected JSON root',
          isObject ? 'info' : 'warning'
        )
      } catch (error) {
        ctx.ui.notify('Usage check failed. Verify login and endpoint access', 'error')
      }
    }
  })
}