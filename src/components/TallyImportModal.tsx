import React, { useMemo, useState } from 'react';
import { AlertTriangle, CheckCircle2, Upload } from 'lucide-react';
import { formatNpr } from '../core/bikramSambat';
import { tx } from '../core/i18n';
import { IMPORT_LIMITS } from '../core/security';
import {
  applyTallyImport,
  buildTallyImportPlan,
  parseTallyVouchers,
  TallyLedgerMapping,
} from '../core/tallyImport';
import { KoshLedgerState, Language } from '../core/types';
import { Button, Modal } from './ui';

interface TallyImportModalProps {
  open: boolean;
  onClose: () => void;
  state: KoshLedgerState;
  language: Language;
  onApplyImportedState: (nextState: KoshLedgerState, importedCount: number) => void;
}

export const TallyImportModal: React.FC<TallyImportModalProps> = ({
  open,
  onClose,
  state,
  language,
  onApplyImportedState,
}) => {
  const [xmlText, setXmlText] = useState('');
  const [fileName, setFileName] = useState('');
  const [mapping, setMapping] = useState<TallyLedgerMapping>({});
  const [allowSuspense, setAllowSuspense] = useState(false);
  const [suspenseCode, setSuspenseCode] = useState(state.accounts[0]?.code ?? '3010');
  const [error, setError] = useState('');

  const parsedVouchers = useMemo(() => {
    if (!xmlText.trim()) return [];
    try {
      return parseTallyVouchers(xmlText);
    } catch {
      return [];
    }
  }, [xmlText]);

  const discoveredLedgers = useMemo(() => {
    const names = new Set<string>();
    for (const v of parsedVouchers) {
      for (const l of v.lines) {
        if (l.ledger.trim()) names.add(l.ledger.trim());
      }
    }
    return Array.from(names).sort();
  }, [parsedVouchers]);

  const plan = useMemo(() => {
    if (!xmlText.trim() || parsedVouchers.length === 0) return null;
    return buildTallyImportPlan(xmlText, mapping, state, {
      suspenseAccountCode: allowSuspense ? suspenseCode : undefined,
    });
  }, [xmlText, parsedVouchers.length, mapping, state, allowSuspense, suspenseCode]);

  const handleFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    setError('');
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > IMPORT_LIMITS.MAX_XML_BYTES) {
      setError(
        tx(
          language,
          `Tally XML exceeds ${Math.round(IMPORT_LIMITS.MAX_XML_BYTES / (1024 * 1024))} MB limit.`,
          'XML फाइलको आकार सीमा भन्दा ठूलो छ।'
        )
      );
      e.target.value = '';
      return;
    }
    try {
      const content = await file.text();
      setFileName(file.name);
      setXmlText(content);
      const vouchers = parseTallyVouchers(content);
      if (vouchers.length === 0) {
        setError(tx(language, 'No Tally <VOUCHER> records found in this XML file.', 'यस XML फाइलमा Tally भौचर भेटिएन।'));
        return;
      }
      // Suggest exact name matches only (zero silent guessing)
      const autoMap: TallyLedgerMapping = {};
      for (const v of vouchers) {
        for (const l of v.lines) {
          const exact = state.accounts.find(
            (a) => a.name.toLowerCase() === l.ledger.trim().toLowerCase()
          );
          if (exact) autoMap[l.ledger.trim()] = exact.code;
        }
      }
      setMapping(autoMap);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : tx(language, 'Unable to read selected XML file.', 'XML फाइल पढ्न सकिएन।')
      );
    }
    e.target.value = '';
  };

  const handleImport = () => {
    if (!plan || !plan.ok || plan.vouchers.length === 0) return;
    setError('');
    try {
      const res = applyTallyImport(state, plan);
      onApplyImportedState(res.state, res.importedCount);
      setXmlText('');
      setFileName('');
      setMapping({});
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Tally import failed.');
    }
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={tx(language, 'Tally XML Import Wizard', 'Tally XML आयात विन्डो')}
      size="lg"
    >
      <div className="space-y-4">
        <p className="text-xs text-slate-600 dark:text-slate-400">
          {tx(
            language,
            'Import Tally Prime / ERP 9 voucher XML exports with explicit ledger mapping. Zero silent coercion — every unmapped ledger must be mapped or explicitly routed.',
            'Tally XML भौचर फाइल स्पष्ट खाता मिलान सहित सुरक्षित आयात गर्नुहोस्।'
          )}
        </p>

        <div className="flex flex-wrap items-center gap-3">
          <label className="inline-flex items-center gap-2 h-11 px-4 text-xs font-medium text-slate-700 dark:text-slate-200 bg-slate-50 dark:bg-slate-800/60 border border-slate-300 dark:border-slate-700 rounded-md cursor-pointer hover:bg-slate-100 dark:hover:bg-slate-800">
            <Upload className="w-3.5 h-3.5" aria-hidden="true" />
            <span>{fileName || tx(language, 'Select Tally XML File', 'Tally XML छान्नुहोस्')}</span>
            <input type="file" accept=".xml,text/xml,application/xml" onChange={handleFile} className="sr-only" />
          </label>
          {parsedVouchers.length > 0 && (
            <span className="text-xs text-slate-600 dark:text-slate-400 font-mono tabular-nums">
              {parsedVouchers.length} {tx(language, 'voucher(s) detected', 'भौचर भेटियो')} · {discoveredLedgers.length}{' '}
              {tx(language, 'ledger(s)', 'खाता')}
            </span>
          )}
        </div>

        {error && <p className="text-xs text-rose-700 dark:text-rose-400">{error}</p>}

        {discoveredLedgers.length > 0 && (
          <div className="border border-slate-200 dark:border-slate-800 rounded-lg overflow-hidden">
            <div className="px-4 py-2.5 bg-slate-50 dark:bg-slate-800/60 border-b border-slate-200 dark:border-slate-800 text-xs font-semibold text-slate-800 dark:text-slate-200">
              {tx(language, 'Map Tally Ledgers to Kosh Accounts', 'Tally खातालाई Kosh खातासँग मिलाउनुहोस्')}
            </div>
            <div className="divide-y divide-slate-100 dark:divide-slate-800 max-h-60 overflow-y-auto">
              {discoveredLedgers.map((ledger) => (
                <div key={ledger} className="px-4 py-2 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                  <label htmlFor={`tally-map-${ledger}`} className="text-xs font-medium text-slate-800 dark:text-slate-200">
                    {ledger}
                  </label>
                  <select
                    id={`tally-map-${ledger}`}
                    value={mapping[ledger] ?? ''}
                    onChange={(e) =>
                      setMapping((prev) => ({
                        ...prev,
                        [ledger]: e.target.value,
                      }))
                    }
                    className="h-9 px-2.5 text-xs border border-slate-300 dark:border-slate-700 rounded-md bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 sm:w-72"
                  >
                    <option value="">{tx(language, '— Select Kosh GL Account —', '— खाता छान्नुहोस् —')}</option>
                    {state.accounts.map((acc) => (
                      <option key={acc.code} value={acc.code}>
                        {acc.code} — {acc.name}
                      </option>
                    ))}
                  </select>
                </div>
              ))}
            </div>
          </div>
        )}

        {discoveredLedgers.length > 0 && (
          <div className="flex flex-wrap items-center gap-3 text-xs">
            <label className="flex items-center gap-2 text-slate-700 dark:text-slate-300">
              <input
                type="checkbox"
                checked={allowSuspense}
                onChange={(e) => setAllowSuspense(e.target.checked)}
              />
              {tx(language, 'Route remaining unmapped ledgers to:', 'बाँकी नमिलिएका खाता पठाउने:')}
            </label>
            {allowSuspense && (
              <select
                value={suspenseCode}
                onChange={(e) => setSuspenseCode(e.target.value)}
                aria-label="Suspense account code"
                className="h-9 px-2.5 text-xs border border-slate-300 dark:border-slate-700 rounded-md bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100"
              >
                {state.accounts.map((acc) => (
                  <option key={acc.code} value={acc.code}>
                    {acc.code} — {acc.name}
                  </option>
                ))}
              </select>
            )}
          </div>
        )}

        {plan && (
          <div className={`p-3.5 rounded-lg border text-xs space-y-1.5 ${plan.ok ? 'bg-emerald-50/60 dark:bg-emerald-950/40 border-emerald-200 dark:border-emerald-800 text-emerald-900 dark:text-emerald-200' : 'bg-amber-50/70 dark:bg-amber-950/40 border-amber-200 dark:border-amber-800 text-amber-900 dark:text-amber-200'}`}>
            <div className="flex items-center gap-2 font-semibold">
              {plan.ok ? (
                <CheckCircle2 className="w-4 h-4 text-emerald-700 dark:text-emerald-400 shrink-0" aria-hidden="true" />
              ) : (
                <AlertTriangle className="w-4 h-4 text-amber-700 dark:text-amber-400 shrink-0" aria-hidden="true" />
              )}
              <span>
                {plan.ok
                  ? tx(language, `Ready to import ${plan.vouchers.length} balanced voucher(s)`, `${plan.vouchers.length} सन्तुलित भौचर आयात गर्न तयार`)
                  : tx(language, 'Action required before importing', 'आयात अघि मिलान पूरा गर्नुहोस्')}
              </span>
            </div>
            <p className="font-mono tabular-nums">
              DR {formatNpr(plan.totalDebit, true, language)} · CR {formatNpr(plan.totalCredit, true, language)} ·{' '}
              {tx(language, 'Duplicates skipped:', 'दोहोरिएका:')} {plan.duplicateVouchers.length} ·{' '}
              {tx(language, 'Unbalanced quarantined:', 'असन्तुलित:')} {plan.unbalancedVouchers.length}
            </p>
            {plan.refusals.length > 0 && (
              <ul className="list-disc pl-5 space-y-0.5 text-amber-900 dark:text-amber-200">
                {plan.refusals.slice(0, 4).map((r) => (
                  <li key={r}>{r}</li>
                ))}
              </ul>
            )}
          </div>
        )}

        <div className="flex justify-end gap-2 pt-2 border-t border-slate-200 dark:border-slate-800">
          <Button variant="secondary" onClick={onClose}>
            {tx(language, 'Cancel', 'रद्द')}
          </Button>
          <Button
            variant="primary"
            disabled={!plan || !plan.ok || plan.vouchers.length === 0}
            onClick={handleImport}
          >
            {tx(language, 'Import Balanced Vouchers', 'भौचर आयात गर्नुहोस्')}
          </Button>
        </div>
      </div>
    </Modal>
  );
};
