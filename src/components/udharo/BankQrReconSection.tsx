import type React from 'react';
import { Banknote, ChevronDown, ChevronUp } from 'lucide-react';
import { formatBsDisplay, formatNpr } from '../../core/bikramSambat';
import { computeAccountLedger } from '../../core/doubleEntry';
import { tx } from '../../core/i18n';
import type { BankReconEntry, KoshLedgerState, Language } from '../../core/types';
import { BankCsvReconPanel } from '../BankCsvReconPanel';
import { Button, DataTable } from '../ui';

export interface BankQrReconSectionProps {
  state: KoshLedgerState;
  language: Language;
  focusTarget?: string;
  reconTotals: { gross: number; mdr: number; net: number };
  onBatchBankRecon?: (
    items: Array<{
      dateAd: string;
      channel: BankReconEntry['channel'];
      referenceId: string;
      grossSettlement: number;
      mdrFee: number;
      linkedDocNo?: string;
    }>
  ) => void;
  onReconcileCashDrawer?: (input: {
    dateAd: string;
    physicalCashCount: number;
    depositToBankAmount?: number;
    note?: string;
  }) => void;
  showCashDrawer: boolean;
  setShowCashDrawer: React.Dispatch<React.SetStateAction<boolean>>;
  glCashInHand: number;
  cashReconError: string;
  setCashReconError: (msg: string) => void;
  noteCounts: Record<number, string>;
  setNoteCounts: React.Dispatch<React.SetStateAction<Record<number, string>>>;
  coinsAmount: string;
  setCoinsAmount: (v: string) => void;
  physicalCashCount: number;
  cashVariance: number;
  cashDepositAmt: string;
  setCashDepositAmt: (v: string) => void;
  cashReconNote: string;
  setCashReconNote: (v: string) => void;
  onSubmitCashRecon: (e: React.FormEvent) => void;
}

export function BankQrReconSection({
  state,
  language,
  focusTarget,
  reconTotals,
  onBatchBankRecon,
  onReconcileCashDrawer,
  showCashDrawer,
  setShowCashDrawer,
  glCashInHand,
  cashReconError,
  setCashReconError,
  noteCounts,
  setNoteCounts,
  coinsAmount,
  setCoinsAmount,
  physicalCashCount,
  cashVariance,
  cashDepositAmt,
  setCashDepositAmt,
  cashReconNote,
  setCashReconNote,
  onSubmitCashRecon,
}: BankQrReconSectionProps) {
  const walletClearingBalance = computeAccountLedger(
    '1025',
    state.accounts,
    state.journalEntries
  ).closingBalance;
  const showClearingCard =
    Boolean(state.company.useWalletClearingAccount) || Math.abs(walletClearingBalance) > 0.005;

  return (
    <div
      id="bank-recon-card"
      className={`space-y-6 ${focusTarget === 'bank-recon-card' ? 'kosh-focus-highlight rounded-lg' : ''}`}
    >
      <section
        className={`grid grid-cols-1 gap-4 ${showClearingCard ? 'sm:grid-cols-2 lg:grid-cols-4' : 'sm:grid-cols-3'}`}
      >
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg p-4">
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
            {tx(language, 'Gross QR / Bank Settled', 'कुल QR / बैंक राफसाफ')}
          </p>
          <p className="mt-1.5 text-xl font-semibold text-slate-900 dark:text-slate-100 font-mono tabular-nums">
            {formatNpr(reconTotals.gross, true, language)}
          </p>
        </div>
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg p-4">
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
            {tx(language, 'MDR / Gateway Fees (GL 5080)', 'बैंक / QR शुल्क (GL 5080)')}
          </p>
          <p className="mt-1.5 text-xl font-semibold text-amber-700 dark:text-amber-300 font-mono tabular-nums">
            {formatNpr(reconTotals.mdr, true, language)}
          </p>
        </div>
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg p-4">
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
            {tx(language, 'Net Bank Credited', 'बैंकमा जम्मा भएको खुद रकम')}
          </p>
          <p className="mt-1.5 text-xl font-semibold text-teal-800 dark:text-teal-300 font-mono tabular-nums">
            {formatNpr(reconTotals.net, true, language)}
          </p>
        </div>
        {showClearingCard && (
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg p-4">
            <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
              {tx(language, 'Pending Wallet Clearing (GL 1025)', 'राफसाफ बाँकी वालेट (GL 1025)')}
            </p>
            <p className="mt-1.5 text-xl font-semibold text-slate-900 dark:text-slate-100 font-mono tabular-nums">
              {formatNpr(walletClearingBalance, true, language)}
            </p>
          </div>
        )}
      </section>

      {onBatchBankRecon && (
        <BankCsvReconPanel state={state} language={language} onPostBatch={onBatchBankRecon} />
      )}

      {onReconcileCashDrawer && (
        <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg overflow-hidden">
          <button
            type="button"
            onClick={() => {
              setCashReconError('');
              setShowCashDrawer((v) => !v);
            }}
            aria-expanded={showCashDrawer}
            className="w-full px-5 py-3.5 flex items-center justify-between text-left hover:bg-slate-50/70 dark:hover:bg-slate-800/50 transition-colors duration-150"
          >
            <div className="flex items-center gap-2.5 min-w-0">
              <Banknote className="w-4 h-4 text-teal-700 dark:text-teal-400 shrink-0" aria-hidden="true" />
              <div>
                <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                  {tx(
                    language,
                    'Daily Cash Drawer Count & Bank Deposit (GL 1010 → 1020)',
                    'दैनिक नगद मिलान र बैंक जम्मा (GL 1010 → 1020)'
                  )}
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  {tx(language, 'Live GL 1010 Cash in Hand:', 'हालको नगद मौज्दात (GL 1010):')}{' '}
                  <span className="font-mono tabular-nums font-medium text-slate-800 dark:text-slate-200">
                    {formatNpr(glCashInHand, true, language)}
                  </span>
                </p>
              </div>
            </div>
            {showCashDrawer ? (
              <ChevronUp className="w-4 h-4 text-slate-500 dark:text-slate-400 shrink-0" aria-hidden="true" />
            ) : (
              <ChevronDown className="w-4 h-4 text-slate-500 dark:text-slate-400 shrink-0" aria-hidden="true" />
            )}
          </button>

          {showCashDrawer && (
            <form onSubmit={onSubmitCashRecon} className="px-5 pb-5 pt-2 border-t border-slate-100 dark:border-slate-800 space-y-4 text-xs">
              {cashReconError && (
                <div className="p-2.5 text-xs text-rose-800 dark:text-rose-200 bg-rose-50 dark:bg-rose-950/50 border border-rose-200 dark:border-rose-800 rounded">
                  {cashReconError}
                </div>
              )}

              <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-8 gap-2.5">
                {[1000, 500, 100, 50, 20, 10, 5].map((denom) => (
                  <div key={denom}>
                    <label htmlFor={`denom-${denom}`} className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                      {tx(language, `NPR ${denom}`, `रू ${denom}`)}
                    </label>
                    <input
                      id={`denom-${denom}`}
                      type="number"
                      min="0"
                      step="1"
                      value={noteCounts[denom] ?? ''}
                      onChange={(e) =>
                        setNoteCounts((prev) => ({ ...prev, [denom]: e.target.value }))
                      }
                      placeholder="0"
                      className="w-full px-2.5 py-1.5 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 border border-slate-300 dark:border-slate-700 rounded font-mono tabular-nums text-xs"
                    />
                  </div>
                ))}
                <div>
                  <label htmlFor="denom-coins" className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                    {tx(language, 'Coins (NPR)', 'सिक्का (रू)')}
                  </label>
                  <input
                    id="denom-coins"
                    type="number"
                    min="0"
                    step="0.01"
                    value={coinsAmount}
                    onChange={(e) => setCoinsAmount(e.target.value)}
                    placeholder="0.00"
                    className="w-full px-2.5 py-1.5 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 border border-slate-300 dark:border-slate-700 rounded font-mono tabular-nums text-xs"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-3 gap-3 p-3 bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 rounded-md">
                <div>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    {tx(language, 'Physical Cash Counted', 'गनेको नगद')}
                  </p>
                  <p className="font-mono tabular-nums font-semibold text-slate-900 dark:text-slate-100 mt-0.5">
                    {formatNpr(physicalCashCount, true, language)}
                  </p>
                </div>
                <div>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    {tx(language, 'Drawer Variance vs GL 1010', 'खाता सँगको फरक')}
                  </p>
                  <p
                    className={`font-mono tabular-nums font-semibold mt-0.5 ${
                      Math.abs(cashVariance) < 0.01
                        ? 'text-teal-800 dark:text-teal-300'
                        : cashVariance < 0
                          ? 'text-rose-700 dark:text-rose-300'
                          : 'text-amber-700 dark:text-amber-300'
                    }`}
                  >
                    {cashVariance > 0 ? '+' : ''}
                    {formatNpr(cashVariance, true, language)}
                  </p>
                </div>
                <div>
                  <label htmlFor="cash-deposit-amt" className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                    {tx(language, 'Deposit Cash to Bank 1020 (NPR)', 'बैंक १०२० मा जम्मा (रू)')}
                  </label>
                  <input
                    id="cash-deposit-amt"
                    type="number"
                    min="0"
                    step="0.01"
                    value={cashDepositAmt}
                    onChange={(e) => setCashDepositAmt(e.target.value)}
                    placeholder={tx(language, 'Optional deposit', 'ऐच्छिक जम्मा')}
                    className="w-full px-2.5 py-1.5 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 border border-slate-300 dark:border-slate-700 rounded font-mono tabular-nums text-xs"
                  />
                </div>
              </div>

              <div className="flex flex-col sm:flex-row sm:items-center gap-3 justify-between">
                <input
                  type="text"
                  value={cashReconNote}
                  onChange={(e) => setCashReconNote(e.target.value)}
                  placeholder={tx(
                    language,
                    'Shift close note or bank deposit slip number',
                    'शिफ्ट बन्द कैफियत वा बैंक भौचर नं.'
                  )}
                  className="flex-1 px-3 py-2 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 border border-slate-300 dark:border-slate-700 rounded-md text-xs"
                />
                <Button type="submit" size="sm" variant="primary" className="whitespace-nowrap">
                  {tx(language, 'Post Cash Count / Deposit', 'नगद मिलान / जम्मा प्रविष्ट गर्नुहोस्')}
                </Button>
              </div>
            </form>
          )}
        </section>
      )}

      <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg overflow-hidden">
        <div className="px-5 py-3.5 border-b border-slate-200 dark:border-slate-800">
          <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
            {tx(
              language,
              'Fonepay, eSewa, ConnectIPS & Bank Reconciliation Log',
              'फोनपे, इसेवा, कनेक्टIPS र बैंक मिलान लग'
            )}
          </h2>
        </div>
        <div className="p-3 md:p-0">
          <DataTable
            caption={tx(language, 'Bank and QR reconciliation entries', 'बैंक तथा QR मिलान विवरण')}
            rows={state.bankReconEntries ?? []}
            rowKey={(entry) => entry.id}
            columns={[
              {
                key: 'date',
                header: tx(language, 'Date (BS)', 'मिति (बि.सं.)'),
                muted: true,
                cell: (entry) => formatBsDisplay(entry.dateBs, language),
              },
              {
                key: 'channel',
                header: tx(language, 'Channel', 'माध्यम'),
                primary: true,
                cell: (entry) => (
                  <span className="font-medium text-slate-900 dark:text-slate-100">
                    {entry.channel.replace('_', ' ')}
                  </span>
                ),
              },
              {
                key: 'ref',
                header: tx(language, 'Reference ID', 'सन्दर्भ नं.'),
                cell: (entry) => <span className="font-mono text-slate-700 dark:text-slate-300">{entry.referenceId}</span>,
              },
              {
                key: 'linked',
                header: tx(language, 'Linked Bill / UDH', 'लिङ्क गरिएको बिल'),
                cell: (entry) => (
                  <span className="font-mono text-teal-800 dark:text-teal-300">{entry.linkedDocNo ?? '-'}</span>
                ),
              },
              {
                key: 'gross',
                header: tx(language, 'Gross (NPR)', 'कुल (रु)'),
                align: 'right',
                numeric: true,
                cell: (entry) => formatNpr(entry.grossSettlement, false, language),
              },
              {
                key: 'mdr',
                header: tx(language, 'MDR Fee', 'शुल्क (MDR)'),
                align: 'right',
                numeric: true,
                cell: (entry) => (
                  <span className="text-amber-800 dark:text-amber-300">{formatNpr(entry.mdrFee, false, language)}</span>
                ),
              },
              {
                key: 'net',
                header: tx(language, 'Net Credited', 'खुद जम्मा'),
                align: 'right',
                numeric: true,
                cell: (entry) => (
                  <span className="font-semibold text-teal-800 dark:text-teal-300">
                    {formatNpr(entry.netCredited, false, language)}
                  </span>
                ),
              },
              {
                key: 'voucher',
                header: tx(language, 'Voucher', 'भौचर'),
                muted: true,
                cell: (entry) => (
                  <span className="font-mono">
                    {entry.matchedVoucherNo ?? tx(language, 'Matched', 'मिलान भयो')}
                  </span>
                ),
              },
            ]}
          />
        </div>
      </section>
    </div>
  );
}
