export interface QuotaWindow {
  usedPercent: number;
  resetAt: number;
  durationMinutes: number;
}

export interface CodexUsage {
  planType?: string;
  fiveHour: QuotaWindow | null;
  weekly: QuotaWindow | null;
  updatedAt: number;
}

export interface CodexCredentials {
  token: string;
  accountId: string;
}