import type React from 'react';
import { Banknote, ChevronDown, ChevronUp } from 'lucide-react';
import { formatBsDisplay, formatNpr } from '../../core/bikramSambat';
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
  return (
    <div
      id="bank-recon-card"
      className={`space-y-6 ${focusTarget === 'bank-recon-card' ? 'kosh-focus-highlight rounded-lg' : ''}`}
    >
      <section className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div className="bg-white border border-slate-200 rounded-lg p-4">
          <p className="text-xs font-medium text-slate-500">
            {tx(language, 'Gross QR / Bank Settled', 'कुल QR / बैंक राफसाफ')}
          </p>
          <p className="mt-1.5 text-xl font-semibold text-slate-900 font-mono tabular-nums">
            {formatNpr(reconTotals.gross)}
          </p>
        </div>
        <div className="bg-white border border-slate-200 rounded-lg p-4">
          <p className="text-xs font-medium text-slate-500">
            {tx(language, 'MDR / Gateway Fees (GL 5080)', 'बैंक / QR शुल्क (GL 5080)')}
          </p>
          <p className="mt-1.5 text-xl font-semibold text-amber-700 font-mono tabular-nums">
            {formatNpr(reconTotals.mdr)}
          </p>
        </div>
        <div className="bg-white border border-slate-200 rounded-lg p-4">
          <p className="text-xs font-medium text-slate-500">
            {tx(language, 'Net Bank Credited', 'बैंकमा जम्मा भएको खुद रकम')}
          </p>
          <p className="mt-1.5 text-xl font-semibold text-teal-800 font-mono tabular-nums">
            {formatNpr(reconTotals.net)}
          </p>
        </div>
      </section>

      {onBatchBankRecon && (
        <BankCsvReconPanel state={state} language={language} onPostBatch={onBatchBankRecon} />
      )}

      {onReconcileCashDrawer && (
        <section className="bg-white border border-slate-200 rounded-lg overflow-hidden">
          <button
            type="button"
            onClick={() => {
              setCashReconError('');
              setShowCashDrawer((v) => !v);
            }}
            aria-expanded={showCashDrawer}
            className="w-full px-5 py-3.5 flex items-center justify-between text-left hover:bg-slate-50/70 transition-colors duration-150"
          >
            <div className="flex items-center gap-2.5 min-w-0">
              <Banknote className="w-4 h-4 text-teal-700 shrink-0" aria-hidden="true" />
              <div>
                <h2 className="text-sm font-semibold text-slate-900">
                  {tx(
                    language,
                    'Daily Cash Drawer Count & Bank Deposit (GL 1010 → 1020)',
                    'दैनिक नगद मिलान र बैंक जम्मा (GL 1010 → 1020)'
                  )}
                </h2>
                <p className="text-xs text-slate-500">
                  {tx(language, 'Live GL 1010 Cash in Hand:', 'हालको नगद मौज्दात (GL 1010):')}{' '}
                  <span className="font-mono tabular-nums font-medium text-slate-800">
                    {formatNpr(glCashInHand)}
                  </span>
                </p>
              </div>
            </div>
            {showCashDrawer ? (
              <ChevronUp className="w-4 h-4 text-slate-500 shrink-0" aria-hidden="true" />
            ) : (
              <ChevronDown className="w-4 h-4 text-slate-500 shrink-0" aria-hidden="true" />
            )}
          </button>

          {showCashDrawer && (
            <form onSubmit={onSubmitCashRecon} className="px-5 pb-5 pt-2 border-t border-slate-100 space-y-4 text-xs">
              {cashReconError && (
                <div className="p-2.5 text-xs text-rose-800 bg-rose-50 border border-rose-200 rounded">
                  {cashReconError}
                </div>
              )}

              <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-8 gap-2.5">
                {[1000, 500, 100, 50, 20, 10, 5].map((denom) => (
                  <div key={denom}>
                    <label htmlFor={`denom-${denom}`} className="block text-xs font-medium text-slate-600 mb-1">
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
                      className="w-full px-2.5 py-1.5 bg-white border border-slate-300 rounded font-mono tabular-nums text-xs"
                    />
                  </div>
                ))}
                <div>
                  <label htmlFor="denom-coins" className="block text-xs font-medium text-slate-600 mb-1">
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
                    className="w-full px-2.5 py-1.5 bg-white border border-slate-300 rounded font-mono tabular-nums text-xs"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-3 gap-3 p-3 bg-slate-50 border border-slate-200 rounded-md">
                <div>
                  <p className="text-xs text-slate-500">
                    {tx(language, 'Physical Cash Counted', 'गनेको नगद')}
                  </p>
                  <p className="font-mono tabular-nums font-semibold text-slate-900 mt-0.5">
                    {formatNpr(physicalCashCount)}
                  </p>
                </div>
                <div>
                  <p className="text-xs text-slate-500">
                    {tx(language, 'Drawer Variance vs GL 1010', 'खाता सँगको फरक')}
                  </p>
                  <p
                    className={`font-mono tabular-nums font-semibold mt-0.5 ${
                      Math.abs(cashVariance) < 0.01
                        ? 'text-teal-800'
                        : cashVariance < 0
                          ? 'text-rose-700'
                          : 'text-amber-700'
                    }`}
                  >
                    {cashVariance >= 0 ? '+' : ''}
                    {formatNpr(cashVariance)}
                  </p>
                </div>
                <div>
                  <label htmlFor="cash-deposit-amt" className="block text-xs font-medium text-slate-600 mb-1">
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
                    className="w-full px-2.5 py-1.5 bg-white border border-slate-300 rounded font-mono tabular-nums text-xs"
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
                  className="flex-1 px-3 py-2 bg-white border border-slate-300 rounded-md text-xs"
                />
                <Button type="submit" size="sm" variant="primary" className="whitespace-nowrap">
                  {tx(language, 'Post Cash Count / Deposit', 'नगद मिलान / जम्मा प्रविष्ट गर्नुहोस्')}
                </Button>
              </div>
            </form>
          )}
        </section>
      )}

      <section className="bg-white border border-slate-200 rounded-lg overflow-hidden">
        <div className="px-5 py-3.5 border-b border-slate-200">
          <h2 className="text-sm font-semibold text-slate-900">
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
                cell: (entry) => formatBsDisplay(entry.dateBs),
              },
              {
                key: 'channel',
                header: tx(language, 'Channel', 'माध्यम'),
                primary: true,
                cell: (entry) => (
                  <span className="font-medium text-slate-900">
                    {entry.channel.replace('_', ' ')}
                  </span>
                ),
              },
              {
                key: 'ref',
                header: tx(language, 'Reference ID', 'सन्दर्भ नं.'),
                cell: (entry) => <span className="font-mono text-slate-700">{entry.referenceId}</span>,
              },
              {
                key: 'linked',
                header: tx(language, 'Linked Bill / UDH', 'लिङ्क गरिएको बिल'),
                cell: (entry) => (
                  <span className="font-mono text-teal-800">{entry.linkedDocNo ?? '-'}</span>
                ),
              },
              {
                key: 'gross',
                header: tx(language, 'Gross (NPR)', 'कुल (रू)'),
                align: 'right',
                numeric: true,
                cell: (entry) => formatNpr(entry.grossSettlement, false),
              },
              {
                key: 'mdr',
                header: tx(language, 'MDR Fee', 'शुल्क (MDR)'),
                align: 'right',
                numeric: true,
                cell: (entry) => (
                  <span className="text-amber-800">{formatNpr(entry.mdrFee, false)}</span>
                ),
              },
              {
                key: 'net',
                header: tx(language, 'Net Credited', 'खुद जम्मा'),
                align: 'right',
                numeric: true,
                cell: (entry) => (
                  <span className="font-semibold text-teal-800">
                    {formatNpr(entry.netCredited, false)}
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
