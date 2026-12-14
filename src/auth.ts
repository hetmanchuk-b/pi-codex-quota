import type {ExtensionContext} from "@earendil-works/pi-coding-agent";
import {CodexCredentials} from "./types";
import {codexBaseUrlSchema, codexCredentialsSchema, codexTokenPayloadSchema, nonEmptyStringSchema} from "./schemas";

function accountIdFromToken(token: string): string | undefined {
  const payloadPart = token.split('.')[1]
  if (!payloadPart) return undefined

  try {
    const payload: unknown = JSON.parse(Buffer.from(payloadPart, 'base64url').toString('utf8'))
    const parsed = codexTokenPayloadSchema.safeParse(payload)
    return parsed.success
      ? parsed.data["https://api.openai.com/auth"].chatgpt_account_id
      : undefined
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
  if (!codexBaseUrlSchema.safeParse(baseUrl).success) {
    throw new Error('This extension supports the official ChatGPT origin')
  }

  const headers = new Headers()
  for (const [name, value] of Object.entries(auth.headers ?? {})) {
    const parsed = nonEmptyStringSchema.safeParse(value)
    if (parsed.success) headers.set(name, parsed.data)
  }
  const authorization = headers.get('authorization')
  const parsedToken = nonEmptyStringSchema.safeParse(
    authorization?.match(/^Bearer\s+(.+)$/i)?.[1] ?? auth.apiKey,
  )
  if (!parsedToken.success) throw new Error('Codex access token is unavailable')
  const token = parsedToken.data

  const accountId = headers.get('chatgpt-account-id')?.trim() || accountIdFromToken(token)
  if (!nonEmptyStringSchema.safeParse(accountId).success) throw new Error('Codex account ID is unavailable')

  return codexCredentialsSchema.parse({token, accountId})
}