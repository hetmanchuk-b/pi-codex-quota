import {CodexCredentials, CodexUsage} from "./types";
import {isRetryable, QuotaError} from "./errors";

export const CACHE_TTL = 300000

export interface UsageState {
  data: CodexUsage | null
  error: QuotaError | null
  loading: boolean
  retryAt: number
  paused: boolean
}

interface Dependencies {
  resolveCredentials: () => Promise<CodexCredentials>
  fetchUsage: (credentials: CodexCredentials, signal: AbortSignal) => Promise<unknown>
  parseUsage: (raw: unknown, now: number) => CodexUsage
  now?: () => number
  random?: () => number
}

export function isStale(data: CodexUsage, now: number): boolean {
  if (now - data.updatedAt >= CACHE_TTL) return true;
  const windows = [data.fiveHour, data.weekly, ...data.otherWindows];
  return windows.some((window) => window?.resetAt !== null
    && window?.resetAt !== undefined
    && window.resetAt > data.updatedAt && window.resetAt <= now);
}

export class UsageService {
  state: UsageState = {
    data: null, error: null, loading: false, retryAt: 0, paused: false,
  };
  private deps: Dependencies;
  private now: () => number;
  private random: () => number;
  private accountId: string | null = null;
  private failures = 0;
  private disposed = false;
  private controller: AbortController | null = null;
  private pending: Promise<void> | null = null;

  constructor(deps: Dependencies) {
    this.deps = deps;
    this.now = deps.now ?? Date.now;
    this.random = deps.random ?? Math.random;
  }

  refresh(force = false): Promise<void> {
    if (this.disposed) return Promise.resolve();
    if (this.pending) return this.pending;
    const controller = new AbortController();
    this.controller = controller;
    this.state.loading = true;
    this.pending = this.run(force, controller.signal).finally(() => {
      this.state.loading = false;
      this.pending = null;
      this.controller = null;
    });
    return this.pending;
  }

  dispose(): void {
    this.disposed = true;
    this.controller?.abort();
    this.state = {
      data: null, error: null, loading: false, retryAt: 0, paused: false,
    };
  }

  private selectAccount(id: string): void {
    if (id === this.accountId) return;
    this.accountId = id;
    this.failures = 0;
    this.state.data = null;
    this.state.error = null;
    this.state.retryAt = 0;
    this.state.paused = false;
  }

  private async credentials(signal: AbortSignal): Promise<CodexCredentials> {
    try {
      const credentials = await this.deps.resolveCredentials();
      signal.throwIfAborted();
      return credentials;
    } catch (error) {
      if (signal.aborted) throw error;
      this.state.data = null;
      this.accountId = null;
      if (error instanceof QuotaError) throw error;
      throw new QuotaError("login", "Check /login and provider configuration");
    }
  }

  private async request(
    credentials: CodexCredentials,
    signal: AbortSignal,
  ): Promise<CodexUsage> {
    const raw = await this.deps.fetchUsage(credentials, signal);
    signal.throwIfAborted();
    try {
      return this.deps.parseUsage(raw, this.now());
    } catch {
      throw new QuotaError("schema", "Usage response schema changed");
    }
  }

  private async run(force: boolean, signal: AbortSignal): Promise<void> {
    try {
      const credentials = await this.credentials(signal);
      this.selectAccount(credentials.accountId);
      if (this.now() < this.state.retryAt) return;
      if (this.state.paused && !force) return;
      if (force) {
        this.failures = 0;
        this.state.paused = false;
      }
      if (!force && this.state.data && !this.state.error
        && !isStale(this.state.data, this.now())) return;

      const usage = await this.request(credentials, signal);
      // Перевір акаунт ще раз, перш ніж зберегти відповідь.
      const current = await this.credentials(signal);
      if (current.accountId !== credentials.accountId) {
        this.selectAccount(current.accountId);
        return;
      }
      this.state.data = usage;
      this.state.error = null;
      this.state.retryAt = 0;
      this.state.paused = false;
      this.failures = 0;
    } catch (error) {
      if (signal.aborted || this.disposed) return;
      const failure = error instanceof QuotaError
        ? error : new QuotaError("network", "Usage refresh failed");
      this.state.error = failure;
      if (["login", "account", "unsupported", "unauthorized", "forbidden"].includes(failure.code)) {
        this.state.data = null;
      }
      this.failures += 1;
      if (isRetryable(failure)) {
        const backoff = Math.min(300_000, 30_000 * 2 ** Math.min(this.failures - 1, 4));
        const delay = backoff + Math.floor(this.random() * 5000);
        this.state.retryAt = Math.max(failure.retryAt, this.now() + delay);
      } else {
        this.state.retryAt = 0;
      }
      this.state.paused = !isRetryable(failure) || this.failures >= 3;
    }
  }
}