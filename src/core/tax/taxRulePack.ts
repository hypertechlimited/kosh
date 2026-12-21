import { adToBs } from '../bikramSambat';
import { appendAuditLog } from '../ird/auditAndSeq';
import { NEPAL_TDS_RULES } from '../ledger/constantsAndGuards';
import { safeJsonParse } from '../security';
import type {
  KoshLedgerState,
  TaxRulePack,
  TaxSlabRuleEntry,
  TdsCategoryCode,
} from '../types';

export const DEFAULT_UNIFIED_SALARY_SLABS: TaxSlabRuleEntry[] = [
  { limitWidthNpr: 1_000_000, rate: 0.01 },
  { limitWidthNpr: 500_000, rate: 0.1 },
  { limitWidthNpr: 1_000_000, rate: 0.2 },
  { limitWidthNpr: 1_500_000, rate: 0.27 },
  { limitWidthNpr: null, rate: 0.29 },
];

export const DEFAULT_CLASSIC_SINGLE_SLABS: TaxSlabRuleEntry[] = [
  { limitWidthNpr: 500_000, rate: 0.01 },
  { limitWidthNpr: 200_000, rate: 0.1 },
  { limitWidthNpr: 300_000, rate: 0.2 },
  { limitWidthNpr: 1_000_000, rate: 0.3 },
  { limitWidthNpr: 3_000_000, rate: 0.36 },
  { limitWidthNpr: null, rate: 0.39 },
];

export const DEFAULT_CLASSIC_MARRIED_SLABS: TaxSlabRuleEntry[] = [
  { limitWidthNpr: 600_000, rate: 0.01 },
  { limitWidthNpr: 200_000, rate: 0.1 },
  { limitWidthNpr: 300_000, rate: 0.2 },
  { limitWidthNpr: 1_000_000, rate: 0.3 },
  { limitWidthNpr: 2_900_000, rate: 0.36 },
  { limitWidthNpr: null, rate: 0.39 },
];

export function getDefaultTaxRulePack(effectiveFy = '2083/84'): TaxRulePack {
  const tdsRates: Partial<Record<TdsCategoryCode, number>> = {};
  for (const [k, rule] of Object.entries(NEPAL_TDS_RULES)) {
    tdsRates[k as TdsCategoryCode] = rule.ratePercent;
  }
  return {
    version: 1,
    packId: `np-ird-${effectiveFy.replace('/', '-')}`,
    title: `Nepal Finance Act Statutory Rules (${effectiveFy})`,
    effectiveFy,
    updatedAtIso: '2026-07-17T00:00:00.000Z',
    unifiedSalarySlabs: DEFAULT_UNIFIED_SALARY_SLABS.map((s) => ({ ...s })),
    classicSingleSlabs: DEFAULT_CLASSIC_SINGLE_SLABS.map((s) => ({ ...s })),
    classicMarriedSlabs: DEFAULT_CLASSIC_MARRIED_SLABS.map((s) => ({ ...s })),
    femaleRebateRate: 0.1,
    tdsRates,
  };
}

function validateSlabList(slabs: unknown, label: string): string | null {
  if (!Array.isArray(slabs) || slabs.length < 2 || slabs.length > 10) {
    return `${label} must contain between 2 and 10 brackets.`;
  }
  for (let i = 0; i < slabs.length; i += 1) {
    const entry = slabs[i] as TaxSlabRuleEntry;
    if (!entry || typeof entry !== 'object') {
      return `${label}[${i}] must be an object.`;
    }
    const isLast = i === slabs.length - 1;
    if (isLast) {
      if (entry.limitWidthNpr !== null) {
        return `${label} final bracket must have limitWidthNpr: null.`;
      }
    } else if (
      typeof entry.limitWidthNpr !== 'number' ||
      !Number.isFinite(entry.limitWidthNpr) ||
      entry.limitWidthNpr <= 0
    ) {
      return `${label}[${i}].limitWidthNpr must be a positive finite number.`;
    }
    if (typeof entry.rate !== 'number' || !Number.isFinite(entry.rate) || entry.rate < 0 || entry.rate > 0.75) {
      return `${label}[${i}].rate must be a decimal rate between 0 and 0.75.`;
    }
  }
  return null;
}

export function validateAndParseTaxRulePack(rawJson: string): {
  valid: boolean;
  pack?: TaxRulePack;
  error?: string;
} {
  try {
    const parsed = safeJsonParse<TaxRulePack>(rawJson, 256 * 1024);
    if (!parsed || typeof parsed !== 'object' || parsed.version !== 1) {
      return { valid: false, error: 'Tax rule pack must be JSON with version: 1.' };
    }
    if (typeof parsed.packId !== 'string' || !parsed.packId.trim()) {
      return { valid: false, error: 'packId is required.' };
    }
    if (typeof parsed.title !== 'string' || !parsed.title.trim()) {
      return { valid: false, error: 'title is required.' };
    }
    if (typeof parsed.effectiveFy !== 'string' || !/^\d{4}\/\d{2}$/.test(parsed.effectiveFy.trim())) {
      return { valid: false, error: 'effectiveFy must use Nepal FY format (e.g. 2084/85).' };
    }
    const uErr = validateSlabList(parsed.unifiedSalarySlabs, 'unifiedSalarySlabs');
    if (uErr) return { valid: false, error: uErr };
    const sErr = validateSlabList(parsed.classicSingleSlabs, 'classicSingleSlabs');
    if (sErr) return { valid: false, error: sErr };
    const mErr = validateSlabList(parsed.classicMarriedSlabs, 'classicMarriedSlabs');
    if (mErr) return { valid: false, error: mErr };

    if (
      typeof parsed.femaleRebateRate !== 'number' ||
      !Number.isFinite(parsed.femaleRebateRate) ||
      parsed.femaleRebateRate < 0 ||
      parsed.femaleRebateRate > 0.5
    ) {
      return { valid: false, error: 'femaleRebateRate must be between 0 and 0.5.' };
    }

    const cleanTds: Partial<Record<TdsCategoryCode, number>> = {};
    if (parsed.tdsRates && typeof parsed.tdsRates === 'object') {
      for (const [k, v] of Object.entries(parsed.tdsRates)) {
        if (typeof v !== 'number' || !Number.isFinite(v) || v < 0 || v > 50) {
          return { valid: false, error: `Invalid TDS rate for ${k}.` };
        }
        cleanTds[k as TdsCategoryCode] = v;
      }
    }

    const pack: TaxRulePack = {
      version: 1,
      packId: parsed.packId.trim(),
      title: parsed.title.trim(),
      effectiveFy: parsed.effectiveFy.trim(),
      updatedAtIso:
        typeof parsed.updatedAtIso === 'string' && parsed.updatedAtIso.trim()
          ? parsed.updatedAtIso.trim()
          : new Date().toISOString(),
      unifiedSalarySlabs: parsed.unifiedSalarySlabs.map((s) => ({
        limitWidthNpr: s.limitWidthNpr,
        rate: s.rate,
      })),
      classicSingleSlabs: parsed.classicSingleSlabs.map((s) => ({
        limitWidthNpr: s.limitWidthNpr,
        rate: s.rate,
      })),
      classicMarriedSlabs: parsed.classicMarriedSlabs.map((s) => ({
        limitWidthNpr: s.limitWidthNpr,
        rate: s.rate,
      })),
      femaleRebateRate: parsed.femaleRebateRate,
      tdsRates: cleanTds,
    };

    return { valid: true, pack };
  } catch (err) {
    return {
      valid: false,
      error: err instanceof Error ? err.message : 'Invalid tax rule pack JSON.',
    };
  }
}

export function applyTaxRulePack(
  state: KoshLedgerState,
  pack: TaxRulePack,
  timestampIso?: string
): KoshLedgerState {
  const nowIso = timestampIso ?? new Date().toISOString();
  const dateBs = adToBs(state.company.activeDateAd ?? nowIso.slice(0, 10)).formatted;
  const auditLogs = appendAuditLog(state.auditLogs, {
    timestampIso: nowIso,
    dateBs,
    action: 'UPDATE_TAX_RULE_PACK',
    entityType: 'COMPANY',
    entityRef: pack.packId,
    actor: state.company.operatorName,
    summary: `Applied Tax Rule Pack ${pack.title} (FY ${pack.effectiveFy})`,
    payloadSnapshot: JSON.stringify({
      packId: pack.packId,
      effectiveFy: pack.effectiveFy,
      femaleRebateRate: pack.femaleRebateRate,
    }),
  });
  return {
    ...state,
    taxRulePack: pack,
    auditLogs,
  };
}
