export interface QuotaWindow {
  usedPercent: number;
  resetAt: number | null;
  durationMinutes: number;
}

export interface CodexUsage {
  planType?: string;
  fiveHour: QuotaWindow | null;
  weekly: QuotaWindow | null;
  otherWindows: QuotaWindow[];
  warnings: string[];
  updatedAt: number;
}

export interface CodexCredentials {
  token: string;
  accountId: string;
}