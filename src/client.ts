import type {CodexCredentials} from "./types";
import {parseRetryAfter, QuotaError} from "./errors";

const USAGE_URL = "https://chatgpt.com/backend-api/wham/usage"

export async function fetchCodexUsage(credentials: CodexCredentials, signal?: AbortSignal): Promise<unknown> {
  const timeoutSignal = AbortSignal.timeout(10000)
  const requestSignal = signal ? AbortSignal.any([signal, timeoutSignal]) : timeoutSignal

  try {
    const response = await fetch(USAGE_URL, {
      method: "GET",
      redirect: "error",
      headers: {
        Authorization: `Bearer ${credentials.token}`,
        "ChatGPT-Account-Id": credentials.accountId,
        Accept: "application/json"
      },
      signal: requestSignal
    })

    if (!response.ok) {
      const status = response.status
      const retryAt = parseRetryAfter(response.headers.get('retry-after'), Date.now())

      await response.body?.cancel().catch(() => {})
      if (status === 401) throw new QuotaError('unauthorized', 'Sign in again with /login')
      if (status === 403) throw new QuotaError('forbidden', 'Usage access denied')
      if (status === 429) throw new QuotaError('rate-limit', 'Usage request rate limited', retryAt)
      if (status >= 500) throw new QuotaError('server', `Usage server HTTP ${status}`, retryAt)
      throw new QuotaError('http', `Usage request HTTP ${status}`)
    }
    const text = await response.text()
    requestSignal.throwIfAborted()
    try {
      return JSON.parse(text)
    } catch {
      throw new QuotaError('schema', 'Usage endpoint returned invalid JSON')
    }
  } catch (error) {
    if (signal?.aborted) throw error
    if (timeoutSignal.aborted) throw new QuotaError('timeout', 'Usage request timed out')
    if (error instanceof QuotaError) throw error
    throw new QuotaError('network', 'Usage endpoint is unreachable')
  }
}