import type {
  DeclarativeValidatorRule,
  PluginAuditProjection,
  PluginCapability,
  PreIssueDraft,
  PreIssueFinding,
} from './types';

export type CircuitState = 'CLOSED' | 'OPEN' | 'HALF_OPEN';

export interface PluginCircuitSnapshot {
  pluginId: string;
  state: CircuitState;
  consecutiveFailures: number;
  totalFailures: number;
  totalTimeouts: number;
  totalExecutions: number;
  slowExecutions: number;
  lastError: string | null;
  lastDurationMs: number;
  maxDurationMs: number;
  totalDurationMs: number;
  openedAtMs: number | null;
}

export interface CircuitBreakerOptions {
  failureThreshold?: number;
  cooldownMs?: number;
  slowBudgetMs?: number;
}

export const MAX_FINDINGS_PER_PLUGIN = 50;
export const MAX_REPORT_METRICS_PER_PLUGIN = 20;
export const DEFAULT_CIRCUIT_FAILURE_THRESHOLD = 3;
export const DEFAULT_CIRCUIT_COOLDOWN_MS = 30_000;
export const DEFAULT_SLOW_PLUGIN_BUDGET_MS = 25;
export const DEFAULT_PLUGIN_POOL_SIZE = 2;
export const DEFAULT_PLUGIN_WORKER_TIMEOUT_MS = 2_000;

interface MutableCircuitEntry {
  state: CircuitState;
  consecutiveFailures: number;
  totalFailures: number;
  totalTimeouts: number;
  totalExecutions: number;
  slowExecutions: number;
  lastError: string | null;
  lastDurationMs: number;
  maxDurationMs: number;
  totalDurationMs: number;
  openedAtMs: number | null;
}

export class PluginCircuitBreaker {
  private readonly failureThreshold: number;
  private readonly cooldownMs: number;
  private readonly slowBudgetMs: number;
  private readonly entries = new Map<string, MutableCircuitEntry>();

  constructor(options: CircuitBreakerOptions = {}) {
    this.failureThreshold = Math.max(1, options.failureThreshold ?? DEFAULT_CIRCUIT_FAILURE_THRESHOLD);
    this.cooldownMs = Math.max(100, options.cooldownMs ?? DEFAULT_CIRCUIT_COOLDOWN_MS);
    this.slowBudgetMs = Math.max(1, options.slowBudgetMs ?? DEFAULT_SLOW_PLUGIN_BUDGET_MS);
  }

  private getOrCreate(pluginId: string): MutableCircuitEntry {
    let entry = this.entries.get(pluginId);
    if (!entry) {
      entry = {
        state: 'CLOSED',
        consecutiveFailures: 0,
        totalFailures: 0,
        totalTimeouts: 0,
        totalExecutions: 0,
        slowExecutions: 0,
        lastError: null,
        lastDurationMs: 0,
        maxDurationMs: 0,
        totalDurationMs: 0,
        openedAtMs: null,
      };
      this.entries.set(pluginId, entry);
    }
    return entry;
  }

  private recordTiming(entry: MutableCircuitEntry, durationMs: number): void {
    const clean = Math.max(0, Number.isFinite(durationMs) ? durationMs : 0);
    entry.totalExecutions += 1;
    entry.lastDurationMs = clean;
    entry.totalDurationMs += clean;
    if (clean > entry.maxDurationMs) entry.maxDurationMs = clean;
    if (clean > this.slowBudgetMs) entry.slowExecutions += 1;
  }

  canExecute(pluginId: string, nowMs = Date.now()): boolean {
    const entry = this.entries.get(pluginId);
    if (!entry || entry.state === 'CLOSED') return true;
    if (entry.state === 'OPEN') {
      if (entry.openedAtMs !== null && nowMs - entry.openedAtMs >= this.cooldownMs) {
        entry.state = 'HALF_OPEN';
        return true;
      }
      return false;
    }
    return true;
  }

  recordSuccess(pluginId: string, durationMs = 0): void {
    const entry = this.getOrCreate(pluginId);
    entry.state = 'CLOSED';
    entry.consecutiveFailures = 0;
    entry.lastError = null;
    this.recordTiming(entry, durationMs);
    entry.openedAtMs = null;
  }

  recordFailure(
    pluginId: string,
    error: unknown,
    durationMs = 0,
    opts?: { isTimeout?: boolean; nowMs?: number }
  ): PluginCircuitSnapshot {
    const entry = this.getOrCreate(pluginId);
    const nowMs = opts?.nowMs ?? Date.now();
    entry.consecutiveFailures += 1;
    entry.totalFailures += 1;
    if (opts?.isTimeout) entry.totalTimeouts += 1;
    entry.lastError = error instanceof Error ? error.message : String(error ?? 'Plugin runtime fault');
    this.recordTiming(entry, durationMs);
    if (entry.state === 'HALF_OPEN' || entry.consecutiveFailures >= this.failureThreshold) {
      entry.state = 'OPEN';
      entry.openedAtMs = nowMs;
    }
    return this.getSnapshot(pluginId);
  }

  reset(pluginId?: string): void {
    if (pluginId) {
      this.entries.delete(pluginId);
      return;
    }
    this.entries.clear();
  }

  getSnapshot(pluginId: string): PluginCircuitSnapshot {
    const entry = this.entries.get(pluginId);
    if (!entry) {
      return {
        pluginId,
        state: 'CLOSED',
        consecutiveFailures: 0,
        totalFailures: 0,
        totalTimeouts: 0,
        totalExecutions: 0,
        slowExecutions: 0,
        lastError: null,
        lastDurationMs: 0,
        maxDurationMs: 0,
        totalDurationMs: 0,
        openedAtMs: null,
      };
    }
    return { pluginId, ...entry };
  }

  getAllSnapshots(): PluginCircuitSnapshot[] {
    return Array.from(this.entries.keys())
      .sort()
      .map((id) => this.getSnapshot(id));
  }

  getTrippedSnapshots(): PluginCircuitSnapshot[] {
    const out: PluginCircuitSnapshot[] = [];
    for (const [pluginId, entry] of this.entries.entries()) {
      if (entry.state !== 'CLOSED' || entry.totalFailures > 0) {
        out.push(this.getSnapshot(pluginId));
      }
    }
    return out;
  }
}

export const defaultPluginCircuitBreaker = new PluginCircuitBreaker();

const EMPTY_LIST = Object.freeze([]);
const EMPTY_TAX_META = Object.freeze({
  packId: 'redacted',
  title: 'Redacted',
  effectiveFy: '',
  trustLevel: 'VERIFIED_BUILTIN' as const,
});

/**
 * Enforces least-privilege access by returning a frozen projection containing only the slices
 * justified by the plugin's declared manifest capabilities.
 */
export function scopeProjectionForCapabilities(
  projection: Readonly<PluginAuditProjection>,
  capabilities: readonly PluginCapability[]
): Readonly<PluginAuditProjection> {
  const caps = new Set(capabilities);
  const canAudit = caps.has('verify:audit');
  const canReadLedger = caps.has('read:ledger');
  const canReadGlSummary = caps.has('read:gl-summary');
  const allowInventory = canAudit || canReadLedger || canReadGlSummary;
  const allowCommercial = canAudit || canReadLedger || canReadGlSummary;
  const allowVerticalSummary = (canAudit || canReadGlSummary) && Boolean(projection.verticalSummary);

  return Object.freeze({
    inventory: allowInventory ? projection.inventory : EMPTY_LIST,
    godowns: allowInventory ? projection.godowns : EMPTY_LIST,
    creditExposure: allowCommercial ? projection.creditExposure : EMPTY_LIST,
    taxRulePackMeta: canAudit || canReadGlSummary ? projection.taxRulePackMeta : EMPTY_TAX_META,
    invoiceSummaries: allowCommercial ? projection.invoiceSummaries : EMPTY_LIST,
    purchaseHeaders: allowCommercial ? projection.purchaseHeaders : EMPTY_LIST,
    ...(allowVerticalSummary && projection.verticalSummary
      ? { verticalSummary: projection.verticalSummary }
      : {}),
  });
}

export interface PooledRuleJobResult {
  findings: PreIssueFinding[];
  rejectedRules: number;
  executedInWorker: boolean;
  timedOut?: boolean;
}

interface WorkerSlot {
  worker: Worker;
  busy: boolean;
}

interface QueuedJob {
  rules: readonly DeclarativeValidatorRule[];
  draft: PreIssueDraft;
  pluginId: string;
  timeoutMs: number;
  resolve: (value: PooledRuleJobResult) => void;
}

/**
 * Reuses a small pool of zero-ambient-authority Blob Web Workers for declarative rule evaluation.
 * If a job exceeds timeoutMs, its worker is terminated and replaced without blocking other jobs.
 */
export class PluginRuleWorkerPool {
  private readonly maxWorkers: number;
  private readonly evaluatorFn: (
    rules: readonly DeclarativeValidatorRule[],
    draft: PreIssueDraft,
    pluginId: string
  ) => { findings: PreIssueFinding[]; rejectedRules: number };
  private readonly slots: WorkerSlot[] = [];
  private readonly queue: QueuedJob[] = [];
  private blobUrl: string | null = null;

  constructor(
    evaluatorFn: (
      rules: readonly DeclarativeValidatorRule[],
      draft: PreIssueDraft,
      pluginId: string
    ) => { findings: PreIssueFinding[]; rejectedRules: number },
    maxWorkers = DEFAULT_PLUGIN_POOL_SIZE
  ) {
    this.evaluatorFn = evaluatorFn;
    this.maxWorkers = Math.max(1, maxWorkers);
  }

  private isWorkerSupported(): boolean {
    return (
      typeof Worker !== 'undefined' &&
      typeof Blob !== 'undefined' &&
      typeof URL?.createObjectURL === 'function'
    );
  }

  private ensureBlobUrl(): string {
    if (this.blobUrl) return this.blobUrl;
    const src = `
      const evaluateDeclarativeRulesCore = ${this.evaluatorFn.toString()};
      self.onmessage = function(ev) {
        try {
          const { rules, draft, pluginId } = ev.data;
          const result = evaluateDeclarativeRulesCore(rules, draft, pluginId);
          self.postMessage({ ok: true, result });
        } catch (err) {
          self.postMessage({ ok: false, error: err && err.message ? err.message : 'Rule worker error' });
        }
      };
    `;
    const blob = new Blob([src], { type: 'application/javascript' });
    this.blobUrl = URL.createObjectURL(blob);
    return this.blobUrl;
  }

  private spawnSlot(): WorkerSlot {
    const slot: WorkerSlot = {
      worker: new Worker(this.ensureBlobUrl()),
      busy: false,
    };
    this.slots.push(slot);
    return slot;
  }

  private removeSlot(slot: WorkerSlot): void {
    try {
      slot.worker.terminate();
    } catch {
      // Ignore already-terminated worker
    }
    const idx = this.slots.indexOf(slot);
    if (idx !== -1) this.slots.splice(idx, 1);
  }

  private pump(): void {
    if (this.queue.length === 0) return;
    let slot = this.slots.find((s) => !s.busy);
    if (!slot && this.slots.length < this.maxWorkers) {
      slot = this.spawnSlot();
    }
    if (!slot) return;
    const job = this.queue.shift();
    if (!job) return;
    this.runOnSlot(slot, job);
  }

  private runOnSlot(slot: WorkerSlot, job: QueuedJob): void {
    slot.busy = true;
    let settled = false;
    const finish = (result: PooledRuleJobResult, terminateSlot: boolean) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      slot.worker.onmessage = null;
      slot.worker.onerror = null;
      if (terminateSlot) {
        this.removeSlot(slot);
      } else {
        slot.busy = false;
      }
      job.resolve(result);
      this.pump();
    };

    const timer = setTimeout(() => {
      const fallback = this.evaluatorFn(job.rules, job.draft, job.pluginId);
      finish(
        {
          findings: fallback.findings.slice(0, MAX_FINDINGS_PER_PLUGIN),
          rejectedRules: fallback.rejectedRules,
          executedInWorker: false,
          timedOut: true,
        },
        true
      );
    }, job.timeoutMs);

    slot.worker.onmessage = (ev: MessageEvent) => {
      const data = ev.data as {
        ok?: boolean;
        result?: { findings: PreIssueFinding[]; rejectedRules: number };
      };
      if (data?.ok && data.result && Array.isArray(data.result.findings)) {
        finish(
          {
            findings: data.result.findings.slice(0, MAX_FINDINGS_PER_PLUGIN),
            rejectedRules: data.result.rejectedRules,
            executedInWorker: true,
          },
          false
        );
      } else {
        const fallback = this.evaluatorFn(job.rules, job.draft, job.pluginId);
        finish(
          {
            findings: fallback.findings.slice(0, MAX_FINDINGS_PER_PLUGIN),
            rejectedRules: fallback.rejectedRules,
            executedInWorker: false,
          },
          false
        );
      }
    };

    slot.worker.onerror = () => {
      const fallback = this.evaluatorFn(job.rules, job.draft, job.pluginId);
      finish(
        {
          findings: fallback.findings.slice(0, MAX_FINDINGS_PER_PLUGIN),
          rejectedRules: fallback.rejectedRules,
          executedInWorker: false,
        },
        true
      );
    };

    slot.worker.postMessage({
      rules: job.rules,
      draft: job.draft,
      pluginId: job.pluginId,
    });
  }

  run(
    rules: readonly DeclarativeValidatorRule[],
    draft: PreIssueDraft,
    pluginId: string,
    timeoutMs = DEFAULT_PLUGIN_WORKER_TIMEOUT_MS
  ): Promise<PooledRuleJobResult> {
    if (!this.isWorkerSupported()) {
      const res = this.evaluatorFn(rules, draft, pluginId);
      return Promise.resolve({
        findings: res.findings.slice(0, MAX_FINDINGS_PER_PLUGIN),
        rejectedRules: res.rejectedRules,
        executedInWorker: false,
      });
    }
    return new Promise((resolve) => {
      this.queue.push({ rules, draft, pluginId, timeoutMs, resolve });
      this.pump();
    });
  }

  dispose(): void {
    while (this.slots.length > 0) {
      const slot = this.slots.pop();
      if (slot) {
        try {
          slot.worker.terminate();
        } catch {
          // Ignore close failures
        }
      }
    }
    if (this.blobUrl && typeof URL?.revokeObjectURL === 'function') {
      URL.revokeObjectURL(this.blobUrl);
      this.blobUrl = null;
    }
    while (this.queue.length > 0) {
      const job = this.queue.shift();
      if (job) {
        const res = this.evaluatorFn(job.rules, job.draft, job.pluginId);
        job.resolve({
          findings: res.findings.slice(0, MAX_FINDINGS_PER_PLUGIN),
          rejectedRules: res.rejectedRules,
          executedInWorker: false,
        });
      }
    }
  }
}

export function measureNowMs(): number {
  return typeof performance !== 'undefined' && typeof performance.now === 'function'
    ? performance.now()
    : Date.now();
}
