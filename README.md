# pi-codex-quota

A TypeScript extension for [Pi](https://github.com/earendil-works/pi) that shows your OpenAI Codex subscription quota in the terminal.

## Features

- Shows remaining quota and reset times for 5-hour and weekly limits in the status bar.
- Displays plan details, additional quota windows, and update status.
- Caches usage for five minutes, retries temporary failures with backoff, and marks stale data.
- Uses your existing Pi login; no separate API key is needed.

## Quick start

```bash
npm install
pi -e ./src/index.ts
```

In Pi, sign in with `/login` and select an `openai-codex` model. Quota tracking starts automatically in interactive sessions.

## Commands

- `/quota` — refresh usage and show details. Retry cooldowns still apply.
- `/quota-hide` — hide details while keeping the status bar visible.

## Development

```bash
npx tsc --noEmit
```

Automated tests are not configured yet.

## Limitations

Only the official `chatgpt.com` Codex provider is supported. Usage comes from an internal ChatGPT endpoint, so availability and response format may change.
