import React, { useEffect, useMemo, useState } from 'react';
import { BookOpen, Plus, RotateCcw, Trash2 } from 'lucide-react';
import { formatBsDisplay, formatNpr } from '../core/bikramSambat';
import { ManualJournalLineInput, PostManualJournalInput } from '../core/fiscalClosingEngine';
import { tx } from '../core/i18n';
import { fromPaisa, parseStrictAmount, toPaisa } from '../core/money';
import { JournalEntry, KoshLedgerState, Language } from '../core/types';
import { Button, DataTable, Modal } from './ui';

interface JournalBookSectionProps {
  state: KoshLedgerState;
  language?: Language;
  onPostManualJournal: (input: PostManualJournalInput) => void;
}

interface DraftJournalLine {
  accountCode: string;
  debit: string;
  credit: string;
  narration: string;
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

function toDraftLines(lines: ManualJournalLineInput[]): DraftJournalLine[] {
  return lines.map((l) => ({
    accountCode: l.accountCode,
    debit: l.debit > 0 ? String(l.debit) : '',
    credit: l.credit > 0 ? String(l.credit) : '',
    narration: l.narration ?? '',
  }));
}

export const JournalBookSection: React.FC<JournalBookSectionProps> = ({
  state,
  language = 'en',
  onPostManualJournal,
}) => {
  const activeDateAd = state.company.activeDateAd ?? '2026-12-17';
  const [sourceFilter, setSourceFilter] = useState<'ALL' | 'MANUAL' | 'CLOSING'>('ALL');
  const [showModal, setShowModal] = useState(false);
  const [modalNotice, setModalNotice] = useState('');

  const [dateAd, setDateAd] = useState(activeDateAd);
  useEffect(() => {
    setDateAd(activeDateAd);
  }, [activeDateAd]);

  const [narration, setNarration] = useState('');
  const [lines, setLines] = useState<DraftJournalLine[]>([
    { accountCode: '1020', debit: '5000', credit: '', narration: '' },
    { accountCode: '1010', debit: '', credit: '5000', narration: '' },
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

  const parsedLines = useMemo(() => {
    let debitPaisa = 0;
    let creditPaisa = 0;
    let firstError = '';
    const numeric: ManualJournalLineInput[] = [];
    const lineInvalid: boolean[] = [];

    for (let i = 0; i < lines.length; i += 1) {
      const l = lines[i];
      const dCheck = parseStrictAmount(l.debit, {
        label: `Line ${i + 1} Debit`,
        allowEmpty: true,
        emptyValue: 0,
      });
      const cCheck = parseStrictAmount(l.credit, {
        label: `Line ${i + 1} Credit`,
        allowEmpty: true,
        emptyValue: 0,
      });
      const invalid = !dCheck.ok || !cCheck.ok || (dCheck.value > 0 && cCheck.value > 0);
      lineInvalid.push(invalid);
      if (!firstError) {
        if (!dCheck.ok) firstError = dCheck.error ?? `Line ${i + 1} debit invalid.`;
        else if (!cCheck.ok) firstError = cCheck.error ?? `Line ${i + 1} credit invalid.`;
        else if (dCheck.value > 0 && cCheck.value > 0) {
          firstError = tx(
            language,
            `Line ${i + 1} cannot have both Debit and Credit.`,
            `पङ्क्ति ${i + 1} मा डेबिट र क्रेडिट दुवै राख्न मिल्दैन।`
          );
        }
      }
      if (dCheck.ok && cCheck.ok) {
        debitPaisa += toPaisa(dCheck.value);
        creditPaisa += toPaisa(cCheck.value);
        numeric.push({
          accountCode: l.accountCode,
          debit: dCheck.value,
          credit: cCheck.value,
          narration: l.narration,
        });
      }
    }

    const diffPaisa = debitPaisa - creditPaisa;
    return {
      numeric,
      lineInvalid,
      hasError: Boolean(firstError),
      firstError,
      totalDebit: fromPaisa(debitPaisa),
      totalCredit: fromPaisa(creditPaisa),
      diff: fromPaisa(diffPaisa),
      diffPaisa,
      isBalanced: !firstError && debitPaisa > 0 && diffPaisa === 0,
    };
  }, [lines, language]);

  const applyPreset = (preset: 'CASH_BANK' | 'DRAWINGS' | 'ACCRUED_RENT') => {
    setFormError('');
    setModalNotice('');
    if (preset === 'CASH_BANK') {
      setNarration('Cash deposited into business bank account');
      setLines(
        toDraftLines([
          { accountCode: '1020', debit: 10000, credit: 0, narration: 'Bank deposit' },
          { accountCode: '1010', debit: 0, credit: 10000, narration: 'Cash contra' },
        ])
      );
    } else if (preset === 'DRAWINGS') {
      setNarration('Owner personal drawings via bank transfer');
      setLines(
        toDraftLines([
          { accountCode: '3030', debit: 15000, credit: 0, narration: 'Owner drawings' },
          { accountCode: '1020', debit: 0, credit: 15000, narration: 'Bank payout' },
        ])
      );
    } else {
      setNarration('Monthly shop utility / petty expense settlement');
      setLines(
        toDraftLines([
          { accountCode: '5050', debit: 4500, credit: 0, narration: 'Utility & admin expense' },
          { accountCode: '1010', debit: 0, credit: 4500, narration: 'Petty cash paid' },
        ])
      );
    }
  };

  const handleUpdateLine = (index: number, patch: Partial<DraftJournalLine>) => {
    setFormError('');
    setLines((curr) => curr.map((item, idx) => (idx === index ? { ...item, ...patch } : item)));
  };

  const handleAutoBalanceLine = (index: number) => {
    if (parsedLines.diffPaisa === 0) return;
    const absDiff = fromPaisa(Math.abs(parsedLines.diffPaisa)).toFixed(2);
    if (parsedLines.diffPaisa > 0) {
      // More debit than credit -> put remaining balance on credit side
      handleUpdateLine(index, { debit: '', credit: absDiff });
    } else {
      // More credit than debit -> put remaining balance on debit side
      handleUpdateLine(index, { debit: absDiff, credit: '' });
    }
  };

  const handleCellKeyDown = (e: React.KeyboardEvent<HTMLInputElement>, index: number) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      if (index === lines.length - 1 && !parsedLines.isBalanced) {
        e.preventDefault();
        setLines((curr) => [
          ...curr,
          { accountCode: state.accounts[0]?.code ?? '1010', debit: '', credit: '', narration: '' },
        ]);
      }
    }
  };

  const handleReverseAndRepost = (entry: JournalEntry) => {
    try {
      // 1. Post exact inverse reversing voucher (append-only double-entry integrity)
      onPostManualJournal({
        dateAd: activeDateAd,
        narration: `Reversal of ${entry.voucherNo}: ${entry.narration}`,
        lines: entry.lines.map((l) => ({
          accountCode: l.accountCode,
          debit: l.credit,
          credit: l.debit,
          narration: `Reverse ${entry.voucherNo}${l.narration ? ` · ${l.narration}` : ''}`,
        })),
      });
      // 2. Open modal prefilled with original lines so accountant corrects and reposts
      setDateAd(entry.dateAd);
      setNarration(`Corrected ${entry.voucherNo}: ${entry.narration}`);
      setLines(
        toDraftLines(
          entry.lines.map((l) => ({
            accountCode: l.accountCode,
            debit: l.debit,
            credit: l.credit,
            narration: l.narration ?? '',
          }))
        )
      );
      setFormError('');
      setModalNotice(
        tx(
          language,
          `Posted reversing entry for ${entry.voucherNo}. Edit the lines below and post the corrected voucher.`,
          `${entry.voucherNo} को उल्टो भौचर पोस्ट भयो। तल विवरण सच्याएर नयाँ भौचर पोस्ट गर्नुहोस्।`
        )
      );
      setShowModal(true);
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Could not reverse voucher.');
    }
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setFormError('');
    if (parsedLines.hasError) {
      setFormError(parsedLines.firstError);
      return;
    }
    if (!parsedLines.isBalanced) {
      setFormError(
        tx(
          language,
          'Journal voucher must have positive totals and satisfy Debit = Credit.',
          'भौचरमा डेबिट र क्रेडिट बराबर र शून्यभन्दा बढी हुनुपर्छ।'
        )
      );
      return;
    }
    try {
      onPostManualJournal({
        dateAd,
        narration,
        lines: parsedLines.numeric,
      });
      setNarration('');
      setModalNotice('');
      setShowModal(false);
    } catch (err) {
      setFormError(
        err instanceof Error
          ? err.message
          : tx(language, 'Unable to post manual journal voucher.', 'म्यानुअल भौचर प्रविष्ट गर्न सकिएन।')
      );
    }
  };

  return (
    <div className="space-y-4">
      <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
          <div>
            <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
              {tx(language, 'General Journal Book & Manual Vouchers', 'जर्नल किताब र म्यानुअल भौचर')}
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              {tx(
                language,
                'Append-only Dr/Cr ledger. Correct manual vouchers with one-click Reverse & Repost.',
                'अपरिवर्तनीय डेबिट/क्रेडिट अभिलेख। म्यानुअल भौचर उल्टो र पुनः पोस्ट गरी सच्याउनुहोस्।'
              )}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <div className="flex items-center gap-1 p-0.5 bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-md">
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
                      ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-xs'
                      : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
                  }`}
                >
                  {f.label}
                </button>
              ))}
            </div>

            <Button
              type="button"
              size="sm"
              variant="primary"
              onClick={() => {
                setFormError('');
                setModalNotice('');
                setShowModal(true);
              }}
              className="whitespace-nowrap"
            >
              <Plus className="w-3.5 h-3.5" aria-hidden="true" />
              {tx(language, 'New Manual Voucher', 'नयाँ म्यानुअल भौचर')}
            </Button>
          </div>
        </div>

        {filteredEntries.length === 0 ? (
          <div className="p-8 text-center text-xs text-slate-500 dark:text-slate-400">
            <BookOpen className="w-6 h-6 mx-auto text-slate-400 dark:text-slate-500 mb-2" aria-hidden="true" />
            <p>{tx(language, 'No journal vouchers match the current filter.', 'छानिएको फिल्टरमा कुनै जर्नल भौचर भेटिएन।')}</p>
          </div>
        ) : (
          <div className="divide-y divide-slate-200 dark:divide-slate-800">
            {filteredEntries.map((entry) => {
              const entryDebit = entry.lines.reduce((s, l) => s + l.debit, 0);
              const srcLabel = SOURCE_LABELS[entry.sourceType];
              const isManual = entry.sourceType === 'MANUAL_JOURNAL' && !entry.narration.startsWith('Reversal of ');
              return (
                <div key={entry.id} className="p-4 sm:px-5 space-y-2.5 text-xs">
                  <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-slate-500 dark:text-slate-400">
                      <span className="font-mono font-semibold text-slate-900 dark:text-slate-100">{entry.voucherNo}</span>
                      <span aria-hidden="true">·</span>
                      <span>{formatBsDisplay(entry.dateBs, language)}</span>
                      <span aria-hidden="true">·</span>
                      <span className="font-mono">FY {entry.fiscalYear}</span>
                      <span aria-hidden="true">·</span>
                      <span className="text-slate-700 dark:text-slate-300 font-medium">
                        {srcLabel ? (language === 'ne' ? srcLabel.ne : srcLabel.en) : entry.sourceType}
                      </span>
                    </div>
                    <div className="flex items-center gap-3 shrink-0">
                      {isManual && (
                        <button
                          type="button"
                          onClick={() => handleReverseAndRepost(entry)}
                          className="inline-flex items-center gap-1 text-xs font-medium text-teal-700 dark:text-teal-400 hover:text-teal-900 dark:hover:text-teal-300 hover:underline whitespace-nowrap"
                        >
                          <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
                          {tx(language, 'Reverse & Repost', 'उल्टो र पुनः पोस्ट')}
                        </button>
                      )}
                      <span className="font-mono tabular-nums font-semibold text-slate-900 dark:text-slate-100">
                        {formatNpr(entryDebit, true, language)}
                      </span>
                    </div>
                  </div>

                  <p className="text-slate-700 dark:text-slate-300">{entry.narration}</p>

                  {/* Mobile Compact Line Breakdown */}
                  <div className="md:hidden space-y-1 pt-1 border-t border-slate-100 dark:border-slate-800">
                    {entry.lines.map((line, i) => {
                      const acc = accountMap.get(line.accountCode);
                      return (
                        <div key={`${entry.id}-m-${i}`} className="flex justify-between gap-2 text-xs">
                          <span className="text-slate-700 dark:text-slate-300 truncate">
                            <span className="font-mono text-slate-400 dark:text-slate-500 mr-1.5">{line.accountCode}</span>
                            {language === 'ne' ? (acc?.nameNe ?? acc?.name ?? line.accountCode) : (acc?.name ?? line.accountCode)}
                          </span>
                          <span className="font-mono tabular-nums shrink-0 text-slate-900 dark:text-slate-100">
                            {line.debit > 0
                              ? `Dr ${formatNpr(line.debit, false, language)}`
                              : `Cr ${formatNpr(line.credit, false, language)}`}
                          </span>
                        </div>
                      );
                    })}
                  </div>

                  {/* Desktop Lines Table */}
                  <div className="hidden md:block bg-slate-50/70 dark:bg-slate-800/40 border border-slate-200/80 dark:border-slate-800 rounded overflow-hidden">
                    <DataTable
                      size="xs"
                      caption={tx(language, 'Journal entry lines', 'जर्नल भौचर हरफहरू')}
                      rows={entry.lines}
                      rowKey={(_, i) => `${entry.id}-d-${i}`}
                      columns={[
                        {
                          key: 'account',
                          header: tx(language, 'Account', 'खाता'),
                          primary: true,
                          cell: (line) => {
                            const acc = accountMap.get(line.accountCode);
                            return (
                              <span className="text-slate-800 dark:text-slate-200">
                                <span className="font-mono text-slate-500 dark:text-slate-400 mr-1.5">{line.accountCode}</span>
                                {language === 'ne' ? (acc?.nameNe ?? acc?.name ?? line.accountCode) : (acc?.name ?? line.accountCode)}
                              </span>
                            );
                          },
                        },
                        {
                          key: 'note',
                          header: tx(language, 'Line Note', 'कैफियत'),
                          muted: true,
                          cell: (line) => line.narration || '-',
                        },
                        {
                          key: 'debit',
                          header: tx(language, 'Debit (NPR)', 'डेबिट (रु)'),
                          align: 'right',
                          numeric: true,
                          cell: (line) => (
                            <span className="text-slate-900 dark:text-slate-100">
                              {line.debit > 0 ? formatNpr(line.debit, false, language) : '-'}
                            </span>
                          ),
                        },
                        {
                          key: 'credit',
                          header: tx(language, 'Credit (NPR)', 'क्रेडिट (रु)'),
                          align: 'right',
                          numeric: true,
                          cell: (line) => (
                            <span className="text-slate-900 dark:text-slate-100">
                              {line.credit > 0 ? formatNpr(line.credit, false, language) : '-'}
                            </span>
                          ),
                        },
                      ]}
                    />
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* Keyboard-First Manual Double-Entry Journal Modal */}
      <Modal
        open={showModal}
        onClose={() => {
          setShowModal(false);
          setModalNotice('');
        }}
        labelledBy="manual-jv-title"
        title={tx(language, 'Post Manual Double-Entry Journal Voucher', 'म्यानुअल दोहोरो-प्रविष्टि जर्नल भौचर')}
        maxWidthClass="max-w-3xl"
      >
        {modalNotice && (
          <div role="status" className="p-2.5 text-xs text-teal-900 dark:text-teal-200 bg-teal-50 dark:bg-teal-950/50 border border-teal-200 dark:border-teal-800 rounded">
            {modalNotice}
          </div>
        )}

        <div className="flex flex-wrap items-center gap-2 text-xs">
          <span className="text-slate-500 dark:text-slate-400">{tx(language, 'Quick Templates:', 'छिटो नमुना:')}</span>
          <button
            type="button"
            onClick={() => applyPreset('CASH_BANK')}
            className="px-2.5 py-1 border border-slate-300 dark:border-slate-700 rounded text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800"
          >
            {tx(language, 'Cash Deposit to Bank', 'बैंकमा नगद जम्मा')}
          </button>
          <button
            type="button"
            onClick={() => applyPreset('DRAWINGS')}
            className="px-2.5 py-1 border border-slate-300 dark:border-slate-700 rounded text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800"
          >
            {tx(language, 'Owner Drawings', 'सञ्चालक आहरण')}
          </button>
          <button
            type="button"
            onClick={() => applyPreset('ACCRUED_RENT')}
            className="px-2.5 py-1 border border-slate-300 dark:border-slate-700 rounded text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800"
          >
            {tx(language, 'Petty Expense', 'खुद्रा खर्च')}
          </button>
        </div>

        {(formError || parsedLines.hasError) && (
          <div role="alert" className="p-2.5 text-xs text-rose-800 dark:text-rose-200 bg-rose-50 dark:bg-rose-950/50 border border-rose-200 dark:border-rose-800 rounded">
            {formError || parsedLines.firstError}
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-4 text-xs">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label htmlFor="jv-date" className="block font-medium text-slate-700 dark:text-slate-300 mb-1">
                {tx(language, 'Voucher Date (AD)', 'भौचर मिति (AD)')}
              </label>
              <input
                id="jv-date"
                type="date"
                value={dateAd}
                onChange={(e) => setDateAd(e.target.value)}
                className="w-full h-10 px-3 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 border border-slate-300 dark:border-slate-700 rounded-md font-mono"
              />
            </div>
            <div className="sm:col-span-2">
              <label htmlFor="jv-narration" className="block font-medium text-slate-700 dark:text-slate-300 mb-1">
                {tx(language, 'Narration / Explanation', 'विवरण / कैफियत')}
              </label>
              <input
                id="jv-narration"
                type="text"
                value={narration}
                onChange={(e) => setNarration(e.target.value)}
                placeholder={tx(language, 'e.g. Cash deposited to Nabil Bank', 'उदा. नबिल बैंकमा नगद जम्मा')}
                className="w-full h-10 px-3 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 border border-slate-300 dark:border-slate-700 rounded-md"
              />
            </div>
          </div>

          <div className="space-y-2">
            <div className="flex items-center justify-between gap-2">
              <span className="font-medium text-slate-700 dark:text-slate-300">
                {tx(
                  language,
                  'Debit & Credit Grid (Tab across · Enter adds row)',
                  'डेबिट र क्रेडिट ग्रिड (Tab सर्ने · Enter नयाँ पङ्क्ति)'
                )}
              </span>
              <button
                type="button"
                onClick={() =>
                  setLines((curr) => [
                    ...curr,
                    { accountCode: state.accounts[0]?.code ?? '1010', debit: '', credit: '', narration: '' },
                  ])
                }
                className="text-xs font-medium text-teal-700 dark:text-teal-400 hover:underline"
              >
                + {tx(language, 'Add Line', 'पङ्क्ति थप्नुहोस्')}
              </button>
            </div>

            {lines.map((line, idx) => (
              <div
                key={idx}
                className={`grid grid-cols-1 sm:grid-cols-12 gap-2 items-center p-2.5 border rounded-md ${
                  parsedLines.lineInvalid[idx] ? 'bg-rose-50/40 dark:bg-rose-950/30 border-rose-300 dark:border-rose-700' : 'bg-slate-50 dark:bg-slate-800/60 border-slate-200 dark:border-slate-700'
                }`}
              >
                <div className="sm:col-span-5">
                  <select
                    aria-label={`Account for line ${idx + 1}`}
                    value={line.accountCode}
                    onChange={(e) => handleUpdateLine(idx, { accountCode: e.target.value })}
                    className="w-full h-9 px-2.5 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 border border-slate-300 dark:border-slate-700 rounded"
                  >
                    {state.accounts.map((acc) => (
                      <option key={acc.code} value={acc.code}>
                        {acc.code} — {language === 'ne' ? acc.nameNe : acc.name}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="sm:col-span-2">
                  <input
                    type="text"
                    inputMode="decimal"
                    aria-label={`Debit amount line ${idx + 1}`}
                    placeholder={tx(language, 'Debit', 'डेबिट')}
                    value={line.debit}
                    onKeyDown={(e) => handleCellKeyDown(e, idx)}
                    onChange={(e) => {
                      const val = e.target.value;
                      handleUpdateLine(idx, {
                        debit: val,
                        credit: val.trim() !== '' && val.trim() !== '0' ? '' : line.credit,
                      });
                    }}
                    className="w-full h-9 px-2.5 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 border border-slate-300 dark:border-slate-700 rounded font-mono tabular-nums text-right"
                  />
                </div>
                <div className="sm:col-span-2">
                  <input
                    type="text"
                    inputMode="decimal"
                    aria-label={`Credit amount line ${idx + 1}`}
                    placeholder={tx(language, 'Credit', 'क्रेडिट')}
                    value={line.credit}
                    onKeyDown={(e) => handleCellKeyDown(e, idx)}
                    onChange={(e) => {
                      const val = e.target.value;
                      handleUpdateLine(idx, {
                        credit: val,
                        debit: val.trim() !== '' && val.trim() !== '0' ? '' : line.debit,
                      });
                    }}
                    className="w-full h-9 px-2.5 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 border border-slate-300 dark:border-slate-700 rounded font-mono tabular-nums text-right"
                  />
                </div>
                <div className="sm:col-span-3 flex items-center justify-end gap-2">
                  {parsedLines.diffPaisa !== 0 && (
                    <button
                      type="button"
                      onClick={() => handleAutoBalanceLine(idx)}
                      className="text-xs font-medium text-teal-700 dark:text-teal-400 hover:underline whitespace-nowrap"
                    >
                      {tx(language, 'Balance', 'मिलान')}
                    </button>
                  )}
                  {lines.length > 2 && (
                    <button
                      type="button"
                      onClick={() => setLines((curr) => curr.filter((_, i) => i !== idx))}
                      aria-label={`Remove journal line ${idx + 1}`}
                      className="p-1.5 text-slate-400 dark:text-slate-500 hover:text-rose-700 dark:hover:text-rose-400"
                    >
                      <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>

          <div className="p-3 bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 rounded-md flex flex-wrap items-center justify-between gap-2">
            <div className="space-x-4 font-mono tabular-nums">
              <span className="text-slate-700 dark:text-slate-300">Dr: {formatNpr(parsedLines.totalDebit, true, language)}</span>
              <span className="text-slate-700 dark:text-slate-300">Cr: {formatNpr(parsedLines.totalCredit, true, language)}</span>
            </div>
            <span className={parsedLines.isBalanced ? 'text-emerald-700 dark:text-emerald-400 font-semibold' : 'text-amber-800 dark:text-amber-300 font-medium'}>
              {parsedLines.isBalanced
                ? tx(language, 'Balanced (Dr = Cr)', 'सन्तुलित (Dr = Cr)')
                : tx(language, `Difference: ${formatNpr(Math.abs(parsedLines.diff), true, language)}`, `फरक: ${formatNpr(Math.abs(parsedLines.diff), true, language)}`)}
            </span>
          </div>

          <div className="flex justify-end gap-2 pt-1">
            <Button
              type="button"
              size="sm"
              variant="secondary"
              onClick={() => {
                setShowModal(false);
                setModalNotice('');
              }}
            >
              {tx(language, 'Cancel', 'रद्द')}
            </Button>
            <Button type="submit" size="sm" variant="primary" disabled={!parsedLines.isBalanced}>
              {tx(language, 'Post Journal Voucher', 'भौचर प्रविष्ट गर्नुहोस्')}
            </Button>
          </div>
        </form>
      </Modal>
    </div>
  );
};
