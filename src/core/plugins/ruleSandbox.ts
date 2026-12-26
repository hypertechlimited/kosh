import type { DeclarativeValidatorRule, PreIssueDraft, PreIssueFinding } from './types';

const WORKER_TIMEOUT_MS = 2000;

/**
 * Pure, self-contained, zero-eval declarative rule evaluator for pre-issue invoice validation.
 * Serialized verbatim into a zero-ambient-authority Blob Web Worker via `.toString()`
 * so worker execution and synchronous Node/fallback execution never drift.
 */
export function evaluateDeclarativeRulesCore(
  rules: readonly DeclarativeValidatorRule[],
  draft: PreIssueDraft,
  pluginId: string
): { findings: PreIssueFinding[]; rejectedRules: number } {
  if (!Array.isArray(rules) || !draft || typeof draft !== 'object') {
    return { findings: [], rejectedRules: 0 };
  }

  const findings: PreIssueFinding[] = [];
  let rejectedRules = 0;
  const total = typeof draft.totalAmount === 'number' && Number.isFinite(draft.totalAmount) ? draft.totalAmount : 0;
  const vat = typeof draft.vatAmount === 'number' && Number.isFinite(draft.vatAmount) ? draft.vatAmount : 0;
  const pan = typeof draft.buyerPan === 'string' ? draft.buyerPan.trim() : '';
  const itemCount = typeof draft.itemCount === 'number' && Number.isInteger(draft.itemCount) ? draft.itemCount : 0;

  for (const rule of rules) {
    if (!rule || typeof rule !== 'object' || typeof rule.code !== 'string' || typeof rule.title !== 'string') {
      rejectedRules += 1;
      continue;
    }
    const severity = rule.severity === 'BLOCK' ? 'BLOCK' : 'WARN';
    if (rule.kind === 'CASH_LIMIT') {
      const limit = typeof rule.thresholdNpr === 'number' && Number.isFinite(rule.thresholdNpr) ? rule.thresholdNpr : -1;
      if (limit <= 0) {
        rejectedRules += 1;
        continue;
      }
      if (draft.paymentMode === 'CASH' && total >= limit) {
        findings.push({
          pluginId,
          code: rule.code,
          severity,
          title: rule.title,
          detail: `Cash invoice NPR ${total.toFixed(2)} meets/exceeds threshold NPR ${limit.toFixed(2)}.`,
        });
      }
    } else if (rule.kind === 'REQUIRE_BUYER_PAN') {
      const limit = typeof rule.thresholdNpr === 'number' && Number.isFinite(rule.thresholdNpr) ? rule.thresholdNpr : -1;
      if (limit < 0) {
        rejectedRules += 1;
        continue;
      }
      const needsVatCheck = rule.requireVat !== false;
      if (total > limit && (!needsVatCheck || vat > 0) && pan.length === 0) {
        findings.push({
          pluginId,
          code: rule.code,
          severity,
          title: rule.title,
          detail: `Invoice NPR ${total.toFixed(2)} exceeds NPR ${limit.toFixed(2)} without a buyer PAN.`,
        });
      }
    } else if (rule.kind === 'REQUIRE_BATCH_EXPIRY') {
      if (draft.hasBatchExpiryMissing === true) {
        findings.push({
          pluginId,
          code: rule.code,
          severity,
          title: rule.title,
          detail: 'One or more invoice lines are missing batch expiry metadata.',
        });
      }
    } else if (rule.kind === 'MIN_ITEM_COUNT') {
      const minCount = typeof rule.minCount === 'number' && Number.isInteger(rule.minCount) ? rule.minCount : -1;
      if (minCount < 1) {
        rejectedRules += 1;
        continue;
      }
      if (itemCount < minCount) {
        findings.push({
          pluginId,
          code: rule.code,
          severity,
          title: rule.title,
          detail: `Draft has ${itemCount} line(s); minimum required is ${minCount}.`,
        });
      }
    } else {
      rejectedRules += 1;
    }
  }

  return { findings, rejectedRules };
}

/**
 * Runs declarative invoice validator rules inside an isolated Blob Web Worker
 * (zero DOM, zero IndexedDB, zero eval, 2-second timeout) when available.
 */
export async function runSandboxedRuleValidator(
  rules: readonly DeclarativeValidatorRule[],
  draft: PreIssueDraft,
  pluginId: string
): Promise<{ findings: PreIssueFinding[]; rejectedRules: number; executedInWorker: boolean }> {
  if (typeof Worker === 'undefined' || typeof Blob === 'undefined' || typeof URL?.createObjectURL !== 'function') {
    const res = evaluateDeclarativeRulesCore(rules, draft, pluginId);
    return { ...res, executedInWorker: false };
  }

  const workerSource = `
    const evaluateDeclarativeRulesCore = ${evaluateDeclarativeRulesCore.toString()};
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

  const blob = new Blob([workerSource], { type: 'application/javascript' });
  const blobUrl = URL.createObjectURL(blob);

  return new Promise((resolve) => {
    let settled = false;
    const worker = new Worker(blobUrl);
    const cleanup = () => {
      worker.terminate();
      URL.revokeObjectURL(blobUrl);
    };
    const fallback = () => {
      const res = evaluateDeclarativeRulesCore(rules, draft, pluginId);
      resolve({ ...res, executedInWorker: false });
    };
    const timer = setTimeout(() => {
      if (!settled) {
        settled = true;
        cleanup();
        fallback();
      }
    }, WORKER_TIMEOUT_MS);

    worker.onmessage = (ev) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      cleanup();
      const data = ev.data as { ok?: boolean; result?: { findings: PreIssueFinding[]; rejectedRules: number } };
      if (data?.ok && data.result && Array.isArray(data.result.findings)) {
        resolve({ ...data.result, executedInWorker: true });
      } else {
        fallback();
      }
    };

    worker.onerror = () => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      cleanup();
      fallback();
    };

    worker.postMessage({ rules, draft, pluginId });
  });
}
