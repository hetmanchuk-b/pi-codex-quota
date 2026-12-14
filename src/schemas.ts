import {z} from "zod";

const MAX_TIMESTAMP = 8_640_000_000_000_000;

export const timestampSchema = z.number().min(-MAX_TIMESTAMP).max(MAX_TIMESTAMP);
export const nonEmptyStringSchema = z.string().trim().min(1);

export const codexBaseUrlSchema = z.url().pipe(z.string().refine(
  (value) => new URL(value).origin === "https://chatgpt.com",
));

export const codexTokenPayloadSchema = z.object({
  "https://api.openai.com/auth": z.object({
    chatgpt_account_id: nonEmptyStringSchema,
  }),
});

export const codexCredentialsSchema = z.object({
  token: nonEmptyStringSchema,
  accountId: nonEmptyStringSchema,
});

// Validate windows independently so one malformed window does not hide valid usage.
export const codexUsageResponseSchema = z.object({
  plan_type: z.string().optional().catch(undefined),
  rate_limit: z.object({
    primary_window: z.unknown().optional(),
    secondary_window: z.unknown().optional(),
  }),
});

export const quotaWindowResponseSchema = z.object({
  used_percent: z.number().min(0).max(100),
  limit_window_seconds: z.number().positive(),
  // Missing or malformed reset fields must not discard an otherwise valid quota.
  reset_at: z.number().positive().optional().catch(undefined),
  reset_after_seconds: z.number().nonnegative().optional().catch(undefined),
});
