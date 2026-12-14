import {ExtensionAPI, ExtensionContext} from "@earendil-works/pi-coding-agent";
import {isStale, UsageService} from "./usage-service";
import {formatQuotaWindow, formatStatus} from "./formatter";
import {getCodexCredentials} from "./auth";
import {fetchCodexUsage} from "./client";
import {parseCodexUsage} from "./parser";

export default function (pi: ExtensionAPI) {
  let service: UsageService | null = null;
  let timer: ReturnType<typeof setInterval> | null = null;
  let detailsVisible = false;

  function stop() {
    if (timer) clearInterval(timer);
    timer = null;
    service?.dispose();
    service = null;
  }

  function paint(ctx: ExtensionContext) {
    if (!ctx.hasUI) return;
    if (!service) {
      ctx.ui.setStatus("codex-quota", undefined);
      ctx.ui.setWidget("codex-quota-details", undefined);
      return;
    }
    const state = service.state;
    const now = Date.now();
    const tags: string[] = [];
    if (state.data && (state.error || isStale(state.data, now))) {
      const age = Math.max(0, Math.floor((now - state.data.updatedAt) / 60_000));
      tags.push(`stale ${age}m`);
    }
    if (state.loading) tags.push("checking");
    if (state.error) tags.push(state.error.code);
    if (state.retryAt > now) {
      tags.push(`retry >=${Math.ceil((state.retryAt - now) / 1000)}s`);
    }
    if (state.paused) tags.push("auto paused");
    const formatPercent = (text: string, remaining: number): string => {
      if (remaining < 15) return ctx.ui.theme.fg("error", text);
      if (remaining < 30) return ctx.ui.theme.fg("warning", text);
      return text;
    };
    const base = state.data ? formatStatus(state.data, now, formatPercent) : "Codex | unavailable";
    ctx.ui.setStatus("codex-quota", [base, ...tags].join(" | "));

    if (!detailsVisible) {
      ctx.ui.setWidget("codex-quota-details", undefined);
      return;
    }
    const lines = ["Codex subscription usage", ...tags];
    if (state.data) {
      lines.push(
        `Plan: ${state.data.planType ?? "unknown"}`,
        formatQuotaWindow("5-hour limit", state.data.fiveHour, now, formatPercent),
        formatQuotaWindow("Weekly limit", state.data.weekly, now, formatPercent),
        ...state.data.otherWindows.map((window) => formatQuotaWindow(
          `${window.durationMinutes}m window`, window, now, formatPercent,
        )),
        ...state.data.warnings,
        `Updated: ${new Date(state.data.updatedAt).toLocaleTimeString()}`,
      );
    }
    if (state.error) lines.push(state.error.message);
    lines.push("Refresh with /quota. Hide with /quota-hide");
    ctx.ui.setWidget("codex-quota-details", lines);
  }

  async function update(ctx: ExtensionContext, force = false) {
    const current = service;
    if (!current) return;
    const work = current.refresh(force);
    paint(ctx);
    await work;
    if (service === current) paint(ctx);
  }

  function start(ctx: ExtensionContext) {
    stop();
    if (!ctx.hasUI || ctx.model?.provider !== "openai-codex") {
      paint(ctx);
      return;
    }
    service = new UsageService({
      resolveCredentials: () => getCodexCredentials(ctx),
      fetchUsage: fetchCodexUsage,
      parseUsage: parseCodexUsage,
    });
    const initial = service;
    timer = setInterval(() => {
      if (service === initial) void update(ctx);
    }, 60_000);
    timer.unref();
    void update(ctx);
  }

  pi.on("session_start", (_event, ctx) => {
    detailsVisible = false;
    start(ctx);
  });
  pi.on("model_select", (_event, ctx) => start(ctx));
  pi.on("session_shutdown", () => stop());
  pi.on("agent_settled", async (_event, ctx) => update(ctx));

  pi.registerCommand("quota", {
    description: "Refresh Codex quota and show details",
    handler: async (_args, ctx) => {
      if (!ctx.hasUI) return;
      if (ctx.model?.provider !== "openai-codex") {
        ctx.ui.notify("Select an openai-codex model", "info");
        return;
      }
      detailsVisible = true;
      if (!service) start(ctx);
      await update(ctx, true);
    },
  });

  pi.registerCommand("quota-hide", {
    description: "Hide quota details",
    handler: async (_args, ctx) => {
      detailsVisible = false;
      paint(ctx);
    },
  });
}