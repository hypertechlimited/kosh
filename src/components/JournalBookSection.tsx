import React, { useEffect, useMemo, useState } from 'react';
import { BookOpen, Plus, Trash2, X } from 'lucide-react';
import { formatBsDisplay, formatNpr } from '../core/bikramSambat';
import { ManualJournalLineInput, PostManualJournalInput } from '../core/fiscalClosingEngine';
import { KoshLedgerState } from '../core/types';

interface JournalBookSectionProps {
  state: KoshLedgerState;
  onPostManualJournal: (input: PostManualJournalInput) => void;
}

const SOURCE_LABELS: Record<string, string> = {
  OPENING: 'Opening Balance',
  TAX_INVOICE: 'Sales Invoice',
  CREDIT_NOTE: 'Credit Note',
  PURCHASE_TDS: 'Purchase / TDS',
  DEBIT_NOTE: 'Debit Note',
  UDHARO_SETTLEMENT: 'Udharo Settlement',
  STOCK_ADJUSTMENT: 'Stock Adjustment',
  PAYROLL: 'Payroll / SSF',
  DEPRECIATION: 'Schedule 2 Asset',
  BANK_RECON: 'Bank / QR Recon',
  MANUAL_JOURNAL: 'Manual Journal',
  FISCAL_CLOSING: 'FY Closing Entry',
};

export const JournalBookSection: React.FC<JournalBookSectionProps> = ({
  state,
  onPostManualJournal,
}) => {
  const activeDateAd = state.company.activeDateAd ?? '2026-12-17';
  const [sourceFilter, setSourceFilter] = useState<'ALL' | 'MANUAL' | 'CLOSING'>('ALL');
  const [showModal, setShowModal] = useState(false);

  const [dateAd, setDateAd] = useState(activeDateAd);
  useEffect(() => {
    setDateAd(activeDateAd);
  }, [activeDateAd]);

  const [narration, setNarration] = useState('');
  const [lines, setLines] = useState<ManualJournalLineInput[]>([
    { accountCode: '1020', debit: 5000, credit: 0, narration: '' },
    { accountCode: '1010', debit: 0, credit: 5000, narration: '' },
  ]);
  const [formError, setFormError] = useState('');

  const accountMap = useMemo(
    () => new Map(state.accounts.map((a) => [a.code, a])),
    [state.accounts]
  );

  const filteredEntries = useMemo(() => {
    return state.journalEntries.filter((entry) => {
      if (sourceFilter === 'MANUAL') return entry.sourceType === 'MANUAL_JOURNAL';
      if (sourceFilter === 'CLOSING') return entry.sourceType === 'FISCAL_CLOSING';
      return true;
    });
  }, [state.journalEntries, sourceFilter]);

  const draftTotals = useMemo(() => {
    let debitCents = 0;
    let creditCents = 0;
    for (const l of lines) {
      debitCents += Math.round((Number(l.debit) || 0) * 100);
      creditCents += Math.round((Number(l.credit) || 0) * 100);
    }
    const diff = (debitCents - creditCents) / 100;
    return {
      totalDebit: debitCents / 100,
      totalCredit: creditCents / 100,
      diff,
      isBalanced: debitCents > 0 && debitCents === creditCents,
    };
  }, [lines]);

  const applyPreset = (preset: 'CASH_BANK' | 'DRAWINGS' | 'ACCRUED_RENT') => {
    setFormError('');
    if (preset === 'CASH_BANK') {
      setNarration('Cash deposited into business bank account');
      setLines([
        { accountCode: '1020', debit: 10000, credit: 0, narration: 'Bank deposit' },
        { accountCode: '1010', debit: 0, credit: 10000, narration: 'Cash contra' },
      ]);
    } else if (preset === 'DRAWINGS') {
      setNarration('Owner personal drawings via bank transfer');
      setLines([
        { accountCode: '3030', debit: 15000, credit: 0, narration: 'Owner drawings' },
        { accountCode: '1020', debit: 0, credit: 15000, narration: 'Bank payout' },
      ]);
    } else {
      setNarration('Monthly shop utility / petty expense settlement');
      setLines([
        { accountCode: '5050', debit: 4500, credit: 0, narration: 'Utility & admin expense' },
        { accountCode: '1010', debit: 0, credit: 4500, narration: 'Petty cash paid' },
      ]);
    }
  };

  const handleUpdateLine = (index: number, patch: Partial<ManualJournalLineInput>) => {
    setLines((curr) => curr.map((item, idx) => (idx === index ? { ...item, ...patch } : item)));
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setFormError('');
    try {
      onPostManualJournal({
        dateAd,
        narration,
        lines,
      });
      setNarration('');
      setShowModal(false);
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Unable to post manual journal voucher.');
    }
  };

  return (
    <div className="space-y-4">
      <section className="bg-white border border-slate-200 rounded-lg overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-200 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
          <div>
            <h2 className="text-base font-semibold text-slate-900">
              General Journal Book & Manual Vouchers
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Immutable chronological Dr/Cr ledger across automated system postings and manual vouchers.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <div className="flex items-center gap-1 p-0.5 bg-slate-100 border border-slate-200 rounded-md">
              {(
                [
                  { id: 'ALL', label: `All (${state.journalEntries.length})` },
                  {
                    id: 'MANUAL',
                    label: `Manual (${state.journalEntries.filter((j) => j.sourceType === 'MANUAL_JOURNAL').length})`,
                  },
                  {
                    id: 'CLOSING',
                    label: `Closing (${state.journalEntries.filter((j) => j.sourceType === 'FISCAL_CLOSING').length})`,
                  },
                ] as const
              ).map((f) => (
                <button
                  key={f.id}
                  type="button"
                  aria-pressed={sourceFilter === f.id}
                  onClick={() => setSourceFilter(f.id)}
                  className={`px-2.5 py-1 text-xs font-medium rounded whitespace-nowrap ${
                    sourceFilter === f.id
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {f.label}
                </button>
              ))}
            </div>

            <button
              type="button"
              onClick={() => {
                setFormError('');
                setShowModal(true);
              }}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-white bg-teal-700 rounded-md hover:bg-teal-800 whitespace-nowrap"
            >
              <Plus className="w-3.5 h-3.5" aria-hidden="true" />
              New Manual Voucher
            </button>
          </div>
        </div>

        {filteredEntries.length === 0 ? (
          <div className="p-8 text-center text-xs text-slate-500">
            <BookOpen className="w-6 h-6 mx-auto text-slate-400 mb-2" aria-hidden="true" />
            <p>No journal vouchers match the current filter.</p>
          </div>
        ) : (
          <div className="divide-y divide-slate-200">
            {filteredEntries.map((entry) => {
              const entryDebit = entry.lines.reduce((s, l) => s + l.debit, 0);
              return (
                <div key={entry.id} className="p-4 sm:px-5 space-y-2.5 text-xs">
                  <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-1.5">
                    <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                      <span className="font-mono font-semibold text-slate-900">{entry.voucherNo}</span>
                      <span className="text-slate-500">{formatBsDisplay(entry.dateBs)}</span>
                      <span className="font-mono text-slate-400">FY {entry.fiscalYear}</span>
                      <span className="px-2 py-0.5 bg-slate-100 text-slate-700 rounded font-medium">
                        {SOURCE_LABELS[entry.sourceType] ?? entry.sourceType}
                      </span>
                    </div>
                    <span className="font-mono tabular-nums font-semibold text-slate-900">
                      {formatNpr(entryDebit)}
                    </span>
                  </div>

                  <p className="text-slate-700">{entry.narration}</p>

                  {/* Mobile Compact Line Breakdown */}
                  <div className="md:hidden space-y-1 pt-1 border-t border-slate-100">
                    {entry.lines.map((line, i) => {
                      const acc = accountMap.get(line.accountCode);
                      return (
                        <div key={`${entry.id}-m-${i}`} className="flex justify-between gap-2 text-[11px]">
                          <span className="text-slate-700 truncate">
                            <span className="font-mono text-slate-400 mr-1.5">{line.accountCode}</span>
                            {acc?.name ?? line.accountCode}
                          </span>
                          <span className="font-mono tabular-nums shrink-0 text-slate-900">
                            {line.debit > 0
                              ? `Dr ${formatNpr(line.debit, false)}`
                              : `Cr ${formatNpr(line.credit, false)}`}
                          </span>
                        </div>
                      );
                    })}
                  </div>

                  {/* Desktop Lines Table */}
                  <div className="hidden md:block overflow-x-auto bg-slate-50/70 border border-slate-200/80 rounded">
                    <table className="w-full text-left border-collapse text-[11px]">
                      <thead>
                        <tr className="border-b border-slate-200 text-slate-500">
                          <th className="py-1.5 px-3">Account</th>
                          <th className="py-1.5 px-3">Line Note</th>
                          <th className="py-1.5 px-3 text-right">Debit (NPR)</th>
                          <th className="py-1.5 px-3 text-right">Credit (NPR)</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {entry.lines.map((line, i) => {
                          const acc = accountMap.get(line.accountCode);
                          return (
                            <tr key={`${entry.id}-d-${i}`}>
                              <td className="py-1.5 px-3 text-slate-800">
                                <span className="font-mono text-slate-500 mr-1.5">{line.accountCode}</span>
                                {acc?.name ?? line.accountCode}
                              </td>
                              <td className="py-1.5 px-3 text-slate-500">{line.narration || '-'}</td>
                              <td className="py-1.5 px-3 text-right font-mono tabular-nums text-slate-900">
                                {line.debit > 0 ? formatNpr(line.debit, false) : '-'}
                              </td>
                              <td className="py-1.5 px-3 text-right font-mono tabular-nums text-slate-900">
                                {line.credit > 0 ? formatNpr(line.credit, false) : '-'}
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* Manual Double-Entry Journal Modal */}
      {showModal && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/45 p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="manual-jv-title"
        >
          <div className="bg-white border border-slate-200 rounded-lg w-full max-w-2xl max-h-[90vh] overflow-y-auto p-6 space-y-4">
            <div className="flex items-center justify-between">
              <h3 id="manual-jv-title" className="text-base font-semibold text-slate-900">
                Post Manual Double-Entry Journal Voucher
              </h3>
              <button
                type="button"
                onClick={() => setShowModal(false)}
                aria-label="Close manual journal dialog"
                className="p-1 text-slate-500 hover:text-slate-800"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="flex flex-wrap items-center gap-2 text-[11px]">
              <span className="text-slate-500">Quick Templates:</span>
              <button
                type="button"
                onClick={() => applyPreset('CASH_BANK')}
                className="px-2.5 py-1 border border-slate-300 rounded text-slate-700 hover:bg-slate-50"
              >
                Cash Deposit to Bank
              </button>
              <button
                type="button"
                onClick={() => applyPreset('DRAWINGS')}
                className="px-2.5 py-1 border border-slate-300 rounded text-slate-700 hover:bg-slate-50"
              >
                Owner Drawings
              </button>
              <button
                type="button"
                onClick={() => applyPreset('ACCRUED_RENT')}
                className="px-2.5 py-1 border border-slate-300 rounded text-slate-700 hover:bg-slate-50"
              >
                Petty Expense
              </button>
            </div>

            {formError && (
              <div className="p-2.5 text-xs text-red-800 bg-red-50 border border-red-200 rounded">
                {formError}
              </div>
            )}

            <form onSubmit={handleSubmit} className="space-y-4 text-xs">
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label htmlFor="jv-date" className="block font-medium text-slate-700 mb-1">
                    Voucher Date (AD)
                  </label>
                  <input
                    id="jv-date"
                    type="date"
                    value={dateAd}
                    onChange={(e) => setDateAd(e.target.value)}
                    className="w-full px-3 py-2 border border-slate-300 rounded-md font-mono"
                  />
                </div>
                <div className="sm:col-span-2">
                  <label htmlFor="jv-narration" className="block font-medium text-slate-700 mb-1">
                    Narration / Explanation
                  </label>
                  <input
                    id="jv-narration"
                    type="text"
                    value={narration}
                    onChange={(e) => setNarration(e.target.value)}
                    placeholder="e.g. Cash deposited to Nabil Bank"
                    className="w-full px-3 py-2 border border-slate-300 rounded-md"
                  />
                </div>
              </div>

              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <span className="font-medium text-slate-700">Debit & Credit Lines</span>
                  <button
                    type="button"
                    onClick={() =>
                      setLines((curr) => [
                        ...curr,
                        { accountCode: state.accounts[0]?.code ?? '1010', debit: 0, credit: 0, narration: '' },
                      ])
                    }
                    className="text-xs font-medium text-teal-700 hover:underline"
                  >
                    + Add Line
                  </button>
                </div>

                {lines.map((line, idx) => (
                  <div
                    key={idx}
                    className="grid grid-cols-1 sm:grid-cols-12 gap-2 items-center p-2.5 bg-slate-50 border border-slate-200 rounded-md"
                  >
                    <div className="sm:col-span-5">
                      <select
                        aria-label={`Account for line ${idx + 1}`}
                        value={line.accountCode}
                        onChange={(e) => handleUpdateLine(idx, { accountCode: e.target.value })}
                        className="w-full px-2.5 py-1.5 bg-white border border-slate-300 rounded"
                      >
                        {state.accounts.map((acc) => (
                          <option key={acc.code} value={acc.code}>
                            {acc.code} — {acc.name}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div className="sm:col-span-3">
                      <input
                        type="number"
                        step="0.01"
                        min="0"
                        aria-label={`Debit amount line ${idx + 1}`}
                        placeholder="Debit"
                        value={line.debit || ''}
                        onChange={(e) =>
                          handleUpdateLine(idx, {
                            debit: Number(e.target.value) || 0,
                            credit: Number(e.target.value) > 0 ? 0 : line.credit,
                          })
                        }
                        className="w-full px-2.5 py-1.5 bg-white border border-slate-300 rounded font-mono text-right"
                      />
                    </div>
                    <div className="sm:col-span-3">
                      <input
                        type="number"
                        step="0.01"
                        min="0"
                        aria-label={`Credit amount line ${idx + 1}`}
                        placeholder="Credit"
                        value={line.credit || ''}
                        onChange={(e) =>
                          handleUpdateLine(idx, {
                            credit: Number(e.target.value) || 0,
                            debit: Number(e.target.value) > 0 ? 0 : line.debit,
                          })
                        }
                        className="w-full px-2.5 py-1.5 bg-white border border-slate-300 rounded font-mono text-right"
                      />
                    </div>
                    <div className="sm:col-span-1 flex justify-end">
                      {lines.length > 2 && (
                        <button
                          type="button"
                          onClick={() => setLines((curr) => curr.filter((_, i) => i !== idx))}
                          aria-label={`Remove journal line ${idx + 1}`}
                          className="p-1.5 text-slate-400 hover:text-red-700"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                  </div>
                ))}
              </div>

              <div className="p-3 bg-slate-50 border border-slate-200 rounded-md flex flex-wrap items-center justify-between gap-2">
                <div className="space-x-4 font-mono tabular-nums">
                  <span className="text-slate-700">Dr: {formatNpr(draftTotals.totalDebit)}</span>
                  <span className="text-slate-700">Cr: {formatNpr(draftTotals.totalCredit)}</span>
                </div>
                <span className={draftTotals.isBalanced ? 'text-emerald-700 font-semibold' : 'text-amber-800 font-medium'}>
                  {draftTotals.isBalanced
                    ? 'Balanced (Dr = Cr)'
                    : `Difference: ${formatNpr(Math.abs(draftTotals.diff))}`}
                </span>
              </div>

              <div className="flex justify-end gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => setShowModal(false)}
                  className="px-4 py-2 font-medium text-slate-700 border border-slate-300 rounded-md"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 font-medium text-white bg-teal-700 rounded-md hover:bg-teal-800"
                >
                  Post Journal Voucher
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
