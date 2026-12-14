# pi-codex-quota

A [Pi](https://github.com/earendil-works/pi) extension that shows your remaining OpenAI Codex subscription quota and time until limits reset in the terminal.

Uses your existing Pi login for the `openai-codex` provider. No separate API key is needed. This tracks Codex subscription quota, not your OpenAI API balance.

## Features

- Remaining 5-hour and weekly quota in the status bar.
- Plan details, additional quota windows, and last update time through `/quota`.
- Five-minute cache that also expires when a known quota reset occurs.
- Retries for temporary failures, with backoff and stale-data indicators.
- Theme-based percentage colors: `warning` below 30% remaining, `error` below 15%.

## Installation

Requires Pi and an account with Codex access. The extension UI works only in interactive Pi sessions.

### Install from GitHub

```bash
pi install git:github.com/hetmanchuk-b/pi-codex-quota
```

Start Pi after installation. If a session is already open, run `/reload`.

### Run from a local checkout

For testing or development:

```bash
git clone https://github.com/hetmanchuk-b/pi-codex-quota.git
cd pi-codex-quota
npm install
pi -e ./index.ts
```

The `-e` option loads the extension for this invocation only. No build step is needed.

Do not load the installed and local copies at the same time.

## First use

1. Run `/login` in Pi and sign in to the `openai-codex` provider.
2. Select a model from that provider with `/model`.
3. Wait for the first quota request. Results appear in the status bar.
4. Run `/quota` to open the details widget.

Example status bar:

```text
Codex | 5h: 80% left (reset: 2h 15m) | Week: 45% left (reset: 3d 4h)
```

`80% left` means **remaining quota**, not usage. Percentages are rounded to whole numbers. `reset` shows the time until the corresponding limit resets, not an exact date.

Selecting a model from another provider stops checks and removes the extension's UI.

## Commands

| Command | Action |
| --- | --- |
| `/quota` | Opens details and requests fresh usage, bypassing the cache. Does not bypass retry cooldowns. |
| `/quota-hide` | Hides details. The status bar and automatic checks remain active. |

Details include the plan name, standard and additional quota windows, warnings, last successful update time, and the current error message.

## Updates and retries

- The first check runs at session start or after selecting an `openai-codex` model.
- Further checks run every minute and when the agent finishes its work. A check does not always make an HTTP request: fresh data comes from the cache.
- Cached data becomes stale after five minutes or when a known quota reset time passes.
- HTTP requests time out after 10 seconds. Concurrent refreshes share one request.
- Network errors, timeouts, HTTP 429, and HTTP 5xx trigger increasing delays: 30, 60, then 120 seconds. Each delay includes random jitter below five seconds; `Retry-After` can postpone the request further.
- After three consecutive temporary failures, automatic requests pause. Other failures, including authentication, access, and response-format errors, pause them immediately.
- To resume, fix the cause and run `/quota`. If a retry cooldown is active, wait for it to expire first.

There are no extension-specific settings or environment variables. Intervals, timeout, and color thresholds are defined in the source.

## Status indicators

| Indicator | Meaning |
| --- | --- |
| `checking` | A check is in progress. |
| `stale Nm` | Data is outdated or the latest refresh failed; `N` is the age of the data in minutes. |
| `retry >=Ns` | Another request is allowed no sooner than `N` seconds from now. The next automatic request also depends on the check schedule. |
| `auto paused` | Automatic requests are paused. Run `/quota` to resume. |
| `partial data` | Some quota windows contain invalid data. Valid windows remain visible; `/quota` shows warnings. |
| `more in /quota` | The response includes additional quota windows available in details. |
| `unavailable` | No data is available for the overall status or a particular limit. This does not mean zero quota remains. |
| `unknown` next to `reset` | The server did not provide a usable reset time. |
| `reset due` | The known reset time has passed. Usage needs refreshing. |

After a temporary failure, the extension keeps the last successful data and marks it `stale`. Authentication and access failures clear cached data.

## Troubleshooting

| Symptom or code | What to check |
| --- | --- |
| No status bar entry | Confirm the extension is loaded, Pi is interactive, and the selected model uses `openai-codex`. |
| `login` or `unauthorized` | Sign in again with `/login`, check the provider, then run `/quota`. |
| `forbidden` | The server denied access to usage data. Check the account and its Codex access. |
| `rate-limit` | Wait for `retry >=Ns` to expire. Repeated `/quota` calls do not bypass the cooldown. |
| `network`, `timeout`, or `server` | Check your connection and ChatGPT availability. If `auto paused` appears, run `/quota` after the cooldown. |
| `schema` | The server returned invalid JSON or incompatible data. Update the extension; if the error persists, check for response-format changes. |
| `http` | Open `/quota` to see the HTTP status in the error message. |
| One limit is `unavailable` | The server may not have returned that window. Check additional windows and warnings in `/quota`. |

## Authentication and limitations

The extension gets the access token and account ID through Pi's authentication registry. It does not create its own token files. Quota data is cached only in memory.

Usage is fetched from an internal ChatGPT endpoint:

```text
GET https://chatgpt.com/backend-api/wham/usage
```

Only the official `https://chatgpt.com` origin is supported. Custom proxies and third-party Codex-compatible endpoints are not supported. Requests use the `Authorization` and `ChatGPT-Account-Id` headers; HTTP redirects are rejected.

This endpoint is not a stable public API. Its availability and response format can change. The extension displays server-provided usage; it does not calculate quota independently or change subscription limits.

## Development

```bash
npm install
npm run typecheck
npm test
```

Key files:

| Path | Purpose |
| --- | --- |
| `index.ts` | Pi package entry point. |
| `src/index.ts` | Pi events, commands, status bar, and details widget. |
| `src/auth.ts` | Token and account ID resolution, origin validation. |
| `src/client.ts` | HTTP request, timeout, and HTTP error handling. |
| `src/usage-service.ts` | Cache, retries, pause state, and account-change handling. |
| `src/schemas.ts`, `src/parser.ts` | Zod validation and conversion of responses into quota windows. |
| `src/formatter.ts` | Percentage and reset-time formatting. |
| `src/errors.ts` | Error codes, retry rules, and `Retry-After` parsing. |
| `tests/validation.test.ts` | Tests for quota parsing, authentication, and `Retry-After`. |
