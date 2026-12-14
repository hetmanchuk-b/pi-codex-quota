import assert from "node:assert/strict";
import {test} from "node:test";
import type {ExtensionContext} from "@earendil-works/pi-coding-agent";
import {getCodexCredentials} from "../src/auth";
import {parseRetryAfter} from "../src/errors";
import {parseCodexUsage} from "../src/parser";
import {codexCredentialsSchema, codexTokenPayloadSchema} from "../src/schemas";

const now = 1_700_000_000_000;
const window = (minutes = 300, used = 20) => ({
  used_percent: used,
  limit_window_seconds: minutes * 60,
  reset_after_seconds: 3600,
});
const response = (primary: unknown, secondary?: unknown) => ({
  plan_type: "plus",
  rate_limit: {primary_window: primary, secondary_window: secondary},
});

function context(auth: Record<string, unknown>, baseUrl = "https://chatgpt.com/backend-api/codex"): ExtensionContext {
  return {
    model: {provider: "openai-codex", baseUrl},
    modelRegistry: {getProviderAuth: async () => ({auth})},
  } as unknown as ExtensionContext;
}

function token(payload: unknown): string {
  return `header.${Buffer.from(JSON.stringify(payload)).toString("base64url")}.signature`;
}

test("classifies five-hour and weekly limits and permits unknown API fields", () => {
  const raw = {...response(window(), {...window(10080, 86), extra: true}), extra: true};
  const usage = parseCodexUsage(raw, now);
  assert.equal(usage.planType, "plus");
  assert.equal(usage.fiveHour?.usedPercent, 20);
  assert.equal(usage.weekly?.usedPercent, 86);
  assert.equal(usage.weekly?.resetAt, now + 3_600_000);
  assert.deepEqual(usage.otherWindows, []);
  assert.deepEqual(usage.warnings, []);
});

test("keeps nonstandard durations and duplicate windows", () => {
  const usage = parseCodexUsage(response(window(10000), window(300)), now);
  assert.equal(usage.weekly, null);
  assert.equal(usage.otherWindows[0].durationMinutes, 10000);
  const duplicate = parseCodexUsage(response(window(), window()), now);
  assert.equal(duplicate.otherWindows.length, 1);
});

test("rejects malformed roots and responses without valid windows", () => {
  for (const raw of [null, [], "usage", {}, {rate_limit: null}, {rate_limit: []}, response(null), response({})]) {
    assert.throws(() => parseCodexUsage(raw, now));
  }
});

test("invalid windows warn without discarding valid windows", () => {
  for (const invalid of [null, [], "window", {},
    {...window(), used_percent: -1}, {...window(), used_percent: 101},
    {...window(), used_percent: "20"}, {...window(), used_percent: NaN},
    {...window(), used_percent: Infinity}, {...window(), limit_window_seconds: 0},
    {...window(), limit_window_seconds: -1}, {...window(), limit_window_seconds: Infinity},
  ]) {
    const usage = parseCodexUsage(response(invalid, window(10080)), now);
    assert.ok(usage.weekly);
    assert.equal(usage.fiveHour, null);
    assert.equal(usage.warnings.length, invalid === null ? 0 : 1);
  }
});

test("accepts percentage endpoints and ignores malformed optional plan", () => {
  const usage = parseCodexUsage({...response(window(300, 0), window(10080, 100)), plan_type: 42}, now);
  assert.equal(usage.fiveHour?.usedPercent, 0);
  assert.equal(usage.weekly?.usedPercent, 100);
  assert.equal(usage.planType, undefined);
});

test("reset timestamps prefer absolute values, fall back to relative, and tolerate bad metadata", () => {
  const resetAt = (fields: object) => parseCodexUsage(response({...window(), ...fields}), now).fiveHour?.resetAt;
  assert.equal(resetAt({reset_at: 1_800_000_000}), 1_800_000_000_000);
  assert.equal(resetAt({reset_at: "invalid"}), now + 3_600_000);
  assert.equal(resetAt({reset_at: -1, reset_after_seconds: 0}), now);
  assert.equal(resetAt({reset_at: null, reset_after_seconds: "3600"}), null);
  assert.equal(resetAt({reset_at: Infinity, reset_after_seconds: NaN}), null);
  assert.equal(resetAt({reset_at: 1e20}), null);
  assert.equal(resetAt({reset_after_seconds: 1e20}), null);
});

test("rejects invalid receipt timestamps", () => {
  for (const time of [NaN, Infinity, -Infinity, 8_640_000_000_000_001]) {
    assert.throws(() => parseCodexUsage(response(window()), time), /Invalid receipt time/);
  }
});

test("JWT account schema trims IDs and rejects malformed claims", () => {
  const parsed = codexTokenPayloadSchema.parse({"https://api.openai.com/auth": {chatgpt_account_id: " account "}});
  assert.equal(parsed["https://api.openai.com/auth"].chatgpt_account_id, "account");
  for (const payload of [null, [], {}, {"https://api.openai.com/auth": null},
    {"https://api.openai.com/auth": {chatgpt_account_id: " "}},
    {"https://api.openai.com/auth": {chatgpt_account_id: 123}},
  ]) {
    assert.equal(codexTokenPayloadSchema.safeParse(payload).success, false);
  }
  assert.equal(codexCredentialsSchema.safeParse({token: " ", accountId: "account"}).success, false);
});

test("auth accepts string headers and prefers explicit account ID", async () => {
  const credentials = await getCodexCredentials(context({
    apiKey: "fallback",
    headers: {Authorization: "Bearer header-token", "ChatGPT-Account-Id": " account "},
  }));
  assert.deepEqual(credentials, {token: "header-token", accountId: "account"});
});

test("auth falls back to API key and JWT account claim", async () => {
  const accessToken = token({"https://api.openai.com/auth": {chatgpt_account_id: " jwt-account "}});
  const credentials = await getCodexCredentials(context({apiKey: accessToken}));
  assert.deepEqual(credentials, {token: accessToken, accountId: "jwt-account"});
});

test("auth rejects unsupported origins, malformed URLs, and missing credentials", async () => {
  for (const url of ["not a URL", "https://chatgpt.com.example.org", "http://chatgpt.com"]) {
    await assert.rejects(getCodexCredentials(context({}, url)), /official ChatGPT origin/);
  }
  await assert.rejects(getCodexCredentials(context({})), /access token is unavailable/);
  for (const accessToken of ["invalid", "header.invalid.signature", token(null), token({})]) {
    await assert.rejects(getCodexCredentials(context({apiKey: accessToken})), /account ID is unavailable/);
  }
});

test("Retry-After supports seconds and HTTP dates and rejects invalid timestamps", () => {
  assert.equal(parseRetryAfter("60", now), now + 60_000);
  assert.equal(parseRetryAfter(" 0 ", now), now);
  assert.equal(parseRetryAfter(new Date(now + 120_000).toUTCString(), now), now + 120_000);
  assert.equal(parseRetryAfter(new Date(now - 60_000).toUTCString(), now), now);
  for (const value of [null, "", " ", "invalid", "9".repeat(400)]) {
    assert.equal(parseRetryAfter(value, now), 0);
  }
  assert.equal(parseRetryAfter("60", NaN), 0);
});
