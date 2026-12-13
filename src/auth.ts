import type {ExtensionContext} from "@earendil-works/pi-coding-agent";
import {CodexCredentials} from "./types";

function accountIdFromToken(token: string): string | undefined {
  const payloadPart = token.split('.')[1]
  if (!payloadPart) return undefined

  try {
    const payload: unknown = JSON.parse(Buffer.from(payloadPart, 'base64url').toString('utf8'))
    if (!payload || typeof payload !== 'object') return undefined

    const claim = (payload as Record<string, unknown>)["https://api.openai.com/auth"]
    if (!claim || typeof claim !== 'object') return undefined

    const id = (claim as Record<string, unknown>).chatgpt_account_id
    return typeof id === 'string' ? id.trim() || undefined : undefined
  } catch {
    return undefined
  }
}

export async function getCodexCredentials(ctx: ExtensionContext): Promise<CodexCredentials> {
  if (ctx.model?.provider !== 'openai-codex') {
    throw new Error('Select an openai-codex model first')
  }

  const resolution = await ctx.modelRegistry.getProviderAuth('openai-codex')
  if (!resolution) throw new Error('Sign in with /login first')

  const auth = resolution.auth
  const baseUrl = auth.baseUrl ?? ctx.model.baseUrl
  if (!baseUrl || new URL(baseUrl).origin !== 'https://chatgpt.com') {
    throw new Error('This extension supports the official ChatGPT origin')
  }

  const headers = new Headers()
  for (const [name, value] of Object.entries(auth.headers ?? {})) {
    if (value && typeof value !== 'string') headers.set(name, value)
  }
  const authorization = headers.get('authorization')
  const token = authorization?.match(/^Bearer\s+(.+)$/i)?.[1]?.trim() ?? auth.apiKey?.trim()
  if (!token) throw new Error('Codex access token is unavailable')

  const accountId = headers.get('chatgpt-account-id')?.trim() || accountIdFromToken(token)
  if (!accountId) throw new Error('Codex account ID is unavailable')

  return {token, accountId}
}