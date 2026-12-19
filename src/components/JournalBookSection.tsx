import React, { useEffect, useMemo, useState } from 'react';
import { BookOpen, Plus, Trash2 } from 'lucide-react';
import { formatBsDisplay, formatNpr } from '../core/bikramSambat';
import { ManualJournalLineInput, PostManualJournalInput } from '../core/fiscalClosingEngine';
import { PARTY_PAYABLE_ACCOUNT_CODE, PARTY_RECEIVABLE_ACCOUNT_CODE } from '../core/doubleEntry';
import { tx } from '../core/i18n';
import { KoshLedgerState, Language } from '../core/types';
import { Modal } from './ui';

interface JournalBookSectionProps {
  state: KoshLedgerState;
  language?: Language;
  onPostManualJournal: (input: PostManualJournalInput) => void;
}

const SOURCE_LABELS: Record<string, { en: string; ne: string }> = {
  OPENING: { en: 'Opening Balance', ne: 'प्रारम्भिक मौज्दात' },
  TAX_INVOICE: { en: 'Sales Invoice', ne: 'कर बीजक (बिक्री)' },
  CREDIT_NOTE: { en: 'Credit Note', ne: 'क्रेडिट नोट' },
  PURCHASE_TDS: { en: 'Purchase / TDS', ne: 'खरिद / TDS' },
  DEBIT_NOTE: { en: 'Debit Note', ne: 'डेबिट नोट' },
  UDHARO_SETTLEMENT: { en: 'Udharo Settlement', ne: 'उधारो भुक्तानी' },
  STOCK_ADJUSTMENT: { en: 'Stock Adjustment', ne: 'स्टक मिलान' },
  PAYROLL: { en: 'Payroll / SSF', ne: 'तलब / SSF' },
  STATUTORY_DEPOSIT: { en: 'Statutory Deposit', ne: 'कर/SSF दाखिला' },
  DEPRECIATION: { en: 'Schedule 2 Asset', ne: 'ह्रासकट्टी (अनुसूची २)' },
  BANK_RECON: { en: 'Bank / QR Recon', ne: 'बैंक / QR मिलान' },
  CASH_RECON: { en: 'Cash Recon', ne: 'नगद मिलान' },
  MANUAL_JOURNAL: { en: 'Manual Journal', ne: 'म्यानुअल भौचर' },
  FISCAL_CLOSING: { en: 'FY Closing Entry', ne: 'आर्थिक वर्ष बन्द' },
};

export const JournalBookSection: React.FC<JournalBookSectionProps> = ({
  state,
  language = 'en',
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
      setFormError(err instanceof Error ? err.message : tx(language, 'Unable to post manual journal voucher.', 'म्यानुअल भौचर प्रविष्ट गर्न सकिएन।'));
    }
  };

  return (
    <div className="space-y-4">
      <section className="bg-white border border-slate-200 rounded-lg overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-200 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
          <div>
            <h2 className="text-base font-semibold text-slate-900">
              {tx(language, 'General Journal Book & Manual Vouchers', 'जर्नल किताब र म्यानुअल भौचर')}
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              {tx(
                language,
                'Immutable chronological Dr/Cr ledger across automated system postings and manual vouchers.',
                'स्वचालित प्रणाली प्रविष्टि र म्यानुअल भौचरहरूको अपरिवर्तनीय डेबिट/क्रेडिट अभिलेख।'
              )}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <div className="flex items-center gap-1 p-0.5 bg-slate-100 border border-slate-200 rounded-md">
              {(
                [
                  { id: 'ALL', label: tx(language, `All (${state.journalEntries.length})`, `सबै (${state.journalEntries.length})`) },
                  {
                    id: 'MANUAL',
                    label: tx(
                      language,
                      `Manual (${state.journalEntries.filter((j) => j.sourceType === 'MANUAL_JOURNAL').length})`,
                      `म्यानुअल (${state.journalEntries.filter((j) => j.sourceType === 'MANUAL_JOURNAL').length})`
                    ),
                  },
                  {
                    id: 'CLOSING',
                    label: tx(
                      language,
                      `Closing (${state.journalEntries.filter((j) => j.sourceType === 'FISCAL_CLOSING').length})`,
                      `बन्द (${state.journalEntries.filter((j) => j.sourceType === 'FISCAL_CLOSING').length})`
                    ),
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
              {tx(language, 'New Manual Voucher', 'नयाँ म्यानुअल भौचर')}
            </button>
          </div>
        </div>

        {filteredEntries.length === 0 ? (
          <div className="p-8 text-center text-xs text-slate-500">
            <BookOpen className="w-6 h-6 mx-auto text-slate-400 mb-2" aria-hidden="true" />
            <p>{tx(language, 'No journal vouchers match the current filter.', 'छानिएको फिल्टरमा कुनै जर्नल भौचर भेटिएन।')}</p>
          </div>
        ) : (
          <div className="divide-y divide-slate-200">
            {filteredEntries.map((entry) => {
              const entryDebit = entry.lines.reduce((s, l) => s + l.debit, 0);
              const srcLabel = SOURCE_LABELS[entry.sourceType];
              return (
                <div key={entry.id} className="p-4 sm:px-5 space-y-2.5 text-xs">
                  <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-1.5">
                    <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                      <span className="font-mono font-semibold text-slate-900">{entry.voucherNo}</span>
                      <span className="text-slate-500">{formatBsDisplay(entry.dateBs)}</span>
                      <span className="font-mono text-slate-400">FY {entry.fiscalYear}</span>
                      <span className="px-2 py-0.5 bg-slate-100 text-slate-700 rounded font-medium">
                        {srcLabel ? (language === 'ne' ? srcLabel.ne : srcLabel.en) : entry.sourceType}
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
                            {language === 'ne' ? (acc?.nameNe ?? acc?.name ?? line.accountCode) : (acc?.name ?? line.accountCode)}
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
                          <th className="py-1.5 px-3">{tx(language, 'Account', 'खाता')}</th>
                          <th className="py-1.5 px-3">{tx(language, 'Line Note', 'कैफियत')}</th>
                          <th className="py-1.5 px-3 text-right">{tx(language, 'Debit (NPR)', 'डेबिट (रू)')}</th>
                          <th className="py-1.5 px-3 text-right">{tx(language, 'Credit (NPR)', 'क्रेडिट (रू)')}</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {entry.lines.map((line, i) => {
                          const acc = accountMap.get(line.accountCode);
                          return (
                            <tr key={`${entry.id}-d-${i}`}>
                              <td className="py-1.5 px-3 text-slate-800">
                                <span className="font-mono text-slate-500 mr-1.5">{line.accountCode}</span>
                                {language === 'ne' ? (acc?.nameNe ?? acc?.name ?? line.accountCode) : (acc?.name ?? line.accountCode)}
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
      <Modal
        open={showModal}
        onClose={() => setShowModal(false)}
        labelledBy="manual-jv-title"
        title={tx(language, 'Post Manual Double-Entry Journal Voucher', 'म्यानुअल दोहोरो-प्रविष्टि जर्नल भौचर')}
        maxWidthClass="max-w-2xl"
      >

            <div className="flex flex-wrap items-center gap-2 text-[11px]">
              <span className="text-slate-500">{tx(language, 'Quick Templates:', 'छिटो नमुना:')}</span>
              <button
                type="button"
                onClick={() => applyPreset('CASH_BANK')}
                className="px-2.5 py-1 border border-slate-300 rounded text-slate-700 hover:bg-slate-50"
              >
                {tx(language, 'Cash Deposit to Bank', 'बैंकमा नगद जम्मा')}
              </button>
              <button
                type="button"
                onClick={() => applyPreset('DRAWINGS')}
                className="px-2.5 py-1 border border-slate-300 rounded text-slate-700 hover:bg-slate-50"
              >
                {tx(language, 'Owner Drawings', 'सञ्चालक आहरण')}
              </button>
              <button
                type="button"
                onClick={() => applyPreset('ACCRUED_RENT')}
                className="px-2.5 py-1 border border-slate-300 rounded text-slate-700 hover:bg-slate-50"
              >
                {tx(language, 'Petty Expense', 'खुद्रा खर्च')}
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
                    {tx(language, 'Voucher Date (AD)', 'भौचर मिति (AD)')}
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
                    {tx(language, 'Narration / Explanation', 'विवरण / कैफियत')}
                  </label>
                  <input
                    id="jv-narration"
                    type="text"
                    value={narration}
                    onChange={(e) => setNarration(e.target.value)}
                    placeholder={tx(language, 'e.g. Cash deposited to Nabil Bank', 'उदा. नबिल बैंकमा नगद जम्मा')}
                    className="w-full px-3 py-2 border border-slate-300 rounded-md"
                  />
                </div>
              </div>

              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <span className="font-medium text-slate-700">
                    {tx(language, 'Debit & Credit Lines', 'डेबिट र क्रेडिट पङ्क्तिहरू')}
                  </span>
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
                    + {tx(language, 'Add Line', 'पङ्क्ति थप्नुहोस्')}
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
                        onChange={(e) => handleUpdateLine(idx, { accountCode: e.target.value, partyId: undefined })}
                        className="w-full px-2.5 py-1.5 bg-white border border-slate-300 rounded"
                      >
                        {state.accounts.map((acc) => (
                          <option key={acc.code} value={acc.code}>
                            {acc.code} — {language === 'ne' ? acc.nameNe : acc.name}
                          </option>
                        ))}
                      </select>
                      {(line.accountCode === PARTY_RECEIVABLE_ACCOUNT_CODE || line.accountCode === PARTY_PAYABLE_ACCOUNT_CODE) && (
                        <select
                          aria-label={`Party for line ${idx + 1}`}
                          value={line.partyId ?? ''}
                          onChange={(e) => handleUpdateLine(idx, { partyId: e.target.value || undefined })}
                          className="w-full mt-1.5 px-2.5 py-1.5 bg-white border border-slate-300 rounded text-xs"
                        >
                          <option value="">{tx(language, 'No party (GL only)', 'असामी बिना (GL मात्र)')}</option>
                          {state.parties.map((party) => (
                            <option key={party.id} value={party.id}>
                              {party.name}{party.panVatNo ? ` (${party.panVatNo})` : ''}
                            </option>
                          ))}
                        </select>
                      )}
                    </div>
                    <div className="sm:col-span-3">
                      <input
                        type="number"
                        step="0.01"
                        min="0"
                        aria-label={`Debit amount line ${idx + 1}`}
                        placeholder={tx(language, 'Debit', 'डेबिट')}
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
                        placeholder={tx(language, 'Credit', 'क्रेडिट')}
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
                    ? tx(language, 'Balanced (Dr = Cr)', 'सन्तुलित (Dr = Cr)')
                    : tx(language, `Difference: ${formatNpr(Math.abs(draftTotals.diff))}`, `फरक: ${formatNpr(Math.abs(draftTotals.diff))}`)}
                </span>
              </div>

              <div className="flex justify-end gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => setShowModal(false)}
                  className="px-4 py-2 font-medium text-slate-700 border border-slate-300 rounded-md"
                >
                  {tx(language, 'Cancel', 'रद्द')}
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 font-medium text-white bg-teal-700 rounded-md hover:bg-teal-800"
                >
                  {tx(language, 'Post Journal Voucher', 'भौचर प्रविष्ट गर्नुहोस्')}
                </button>
              </div>
            </form>
      </Modal>
    </div>
  );
};
