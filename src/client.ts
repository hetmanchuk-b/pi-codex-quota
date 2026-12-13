import type {CodexCredentials} from "./types";

const USAGE_URL = "https://chatgpt.com/backend-api/wham/usage"

export async function fetchCodexUsage(credentials: CodexCredentials, signal?: AbortSignal): Promise<unknown> {
  const timeoutSignal = AbortSignal.timeout(10000)
  const requestSignal = signal ? AbortSignal.any([signal, timeoutSignal]) : timeoutSignal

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
    await response.body?.cancel()
    throw new Error(`Usage request failed with HTTP ${response.status}`)
  }

  try {
    const payload: unknown = await response.json()
    requestSignal.throwIfAborted()
    return payload
  } catch (error) {
    if (requestSignal.aborted) throw error
    throw new Error('Usage endpoint returned invalid JSON')
  }
}