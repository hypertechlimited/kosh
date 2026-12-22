import React, { useEffect, useMemo, useRef } from 'react';
import { MessageCircle, Printer, X } from 'lucide-react';
import { adToBs, diffBsDays, formatBsDisplay, formatNpr } from '../../core/bikramSambat';
import { tx } from '../../core/i18n';
import { roundPaisa } from '../../core/doubleEntry';
import {
  buildBalanceConfirmation,
  buildUdharoReminderMessage,
  buildWhatsAppHref,
  normalizeNepalPhoneForShare,
} from '../../core/shareTemplates';
import type { KoshLedgerState, Language, Party } from '../../core/types';
import { useScrollLock } from '../../hooks/useScrollLock';
import { DataTable } from '../ui';

interface PartyStatementModalProps {
  party: Party | null;
  state: KoshLedgerState;
  language: Language;
  onClose: () => void;
}

export const PartyStatementModal: React.FC<PartyStatementModalProps> = ({
  party,
  state,
  language,
  onClose,
}) => {
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;
  const isOpen = Boolean(party);
  useScrollLock(isOpen);

  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onCloseRef.current();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isOpen]);

  const confirmation = useMemo(
    () => (party ? buildBalanceConfirmation(state, party) : null),
    [state, party]
  );

  const aging = useMemo(() => {
    const empty = { d0_30: 0, d31_60: 0, d61_90: 0, d90p: 0 };
    if (!party) return empty;
    const todayBs = adToBs(state.company.activeDateAd ?? new Date().toISOString().slice(0, 10)).formatted;
    const buckets = { ...empty };
    const addAge = (dateBs: string, amt: number) => {
      if (amt <= 0) return;
      const age = Math.max(0, diffBsDays(dateBs, todayBs));
      if (age <= 30) buckets.d0_30 = roundPaisa(buckets.d0_30 + amt);
      else if (age <= 60) buckets.d31_60 = roundPaisa(buckets.d31_60 + amt);
      else if (age <= 90) buckets.d61_90 = roundPaisa(buckets.d61_90 + amt);
      else buckets.d90p = roundPaisa(buckets.d90p + amt);
    };
    for (const inv of state.invoices) {
      if (inv.partyId === party.id && inv.status !== 'REVERSED' && inv.paymentMode !== 'CASH' && inv.paymentMode !== 'BANK_QR') {
        addAge(inv.dateBs, inv.paymentMode === 'SPLIT' ? (inv.splitBreakdown?.udharo ?? 0) : inv.totalAmount);
      }
    }
    return buckets;
  }, [party, state]);

  if (!party || !confirmation) return null;

  const waPhone = normalizeNepalPhoneForShare(party.phone);
  const waHref =
    waPhone && confirmation.receivableBalance > 0
      ? buildWhatsAppHref(
          party.phone,
          buildUdharoReminderMessage(state, party, confirmation.receivableBalance, language)
        )
      : '';

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/55 dark:bg-slate-950/75 p-4 overscroll-contain"
      role="dialog"
      aria-modal="true"
      aria-labelledby="party-stmt-title"
    >
      <div className="bg-white text-slate-900 border border-slate-300 rounded-lg w-full max-w-2xl max-h-[90dvh] overflow-y-auto overscroll-y-contain p-6 space-y-5 print-a4-invoice">
        <div className="flex items-start justify-between gap-4 border-b border-slate-200 pb-4">
          <div className="flex items-start gap-3">
            {state.company.logoDataUrl && (
              <img
                src={state.company.logoDataUrl}
                alt=""
                className="h-12 w-auto max-w-[100px] object-contain"
              />
            )}
            <div>
              <p className="text-xs font-mono font-semibold text-teal-800 uppercase">
                {tx(language, 'Balance Confirmation & Party Statement', 'खाता मिलान र पार्टी स्टेटमेन्ट')}
              </p>
              <h2 id="party-stmt-title" className="text-lg font-bold text-slate-900 mt-0.5">
                {confirmation.company.name}
              </h2>
              <p className="text-xs text-slate-600">
                {confirmation.company.address} · PAN: <span className="font-mono">{confirmation.company.panVatNo}</span>
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label={tx(language, 'Close statement', 'बन्द गर्नुहोस्')}
            className="p-1 text-slate-500 hover:text-slate-800 no-print"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="grid grid-cols-2 gap-4 text-xs">
          <div className="space-y-0.5">
            <p className="text-slate-500">{tx(language, 'Party Details', 'पार्टी विवरण')}</p>
            <p className="font-semibold text-slate-900 text-sm">{confirmation.partyName}</p>
            <p className="font-mono text-slate-600">PAN/VAT: {confirmation.partyPan || 'N/A'}</p>
            {party.phone && <p className="text-slate-600">{party.phone}</p>}
          </div>
          <div className="text-right space-y-0.5">
            <p className="text-slate-500">{tx(language, 'Statement Date', 'स्टेटमेन्ट मिति')}</p>
            <p className="font-mono font-semibold text-slate-900">
              {formatBsDisplay(confirmation.generatedDateBs, language)} ({confirmation.generatedDateAd})
            </p>
            <p className="text-slate-600">{tx(language, 'FY', 'आ.व.')} {state.company.fiscalYear}</p>
          </div>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
          <div className="p-3 bg-slate-50 border border-slate-200 rounded">
            <p className="text-slate-500">{tx(language, 'Receivable (Dr)', 'लिनुपर्ने')}</p>
            <p className="font-mono font-bold text-slate-900 mt-1">{formatNpr(confirmation.receivableBalance, true, language)}</p>
          </div>
          <div className="p-3 bg-slate-50 border border-slate-200 rounded">
            <p className="text-slate-500">{tx(language, 'Payable (Cr)', 'तिर्नुपर्ने')}</p>
            <p className="font-mono font-bold text-slate-900 mt-1">{formatNpr(confirmation.payableBalance, true, language)}</p>
          </div>
          <div className="p-3 bg-slate-50 border border-slate-200 rounded">
            <p className="text-slate-500">{tx(language, 'Total Receipts', 'कुल प्राप्ति')}</p>
            <p className="font-mono font-semibold text-emerald-700 mt-1">{formatNpr(confirmation.totalReceipts, true, language)}</p>
          </div>
          <div className="p-3 bg-slate-50 border border-slate-200 rounded">
            <p className="text-slate-500">{tx(language, 'Total Payments', 'कुल भुक्तानी')}</p>
            <p className="font-mono font-semibold text-slate-900 mt-1">{formatNpr(confirmation.totalPayments, true, language)}</p>
          </div>
        </div>

        {confirmation.receivableBalance > 0 && (
          <div className="space-y-1.5 text-xs">
            <p className="font-semibold text-slate-800">{tx(language, 'Receivable Aging Bands (Invoice Age)', 'उधारो उमेर विभाजन (दिन)')}</p>
            <div className="grid grid-cols-4 gap-2 text-center font-mono">
              <div className="p-2 bg-emerald-50 border border-emerald-200 rounded">
                <p className="text-xs text-emerald-800 font-sans">0–30 days</p>
                <p className="font-semibold">{formatNpr(aging.d0_30, false, language)}</p>
              </div>
              <div className="p-2 bg-amber-50 border border-amber-200 rounded">
                <p className="text-xs text-amber-800 font-sans">31–60 days</p>
                <p className="font-semibold">{formatNpr(aging.d31_60, false, language)}</p>
              </div>
              <div className="p-2 bg-amber-50 border border-amber-200 rounded">
                <p className="text-xs text-amber-800 font-sans">61–90 days</p>
                <p className="font-semibold">{formatNpr(aging.d61_90, false, language)}</p>
              </div>
              <div className="p-2 bg-rose-50 border border-rose-200 rounded">
                <p className="text-xs text-rose-800 font-sans">90+ days</p>
                <p className="font-semibold">{formatNpr(aging.d90p, false, language)}</p>
              </div>
            </div>
          </div>
        )}

        <div className="border border-slate-200 rounded overflow-hidden">
          <DataTable
            size="xs"
            caption={tx(language, 'Settlement receipts', 'भुक्तानी रसिदहरू')}
            rows={confirmation.settlements}
            rowKey={(s) => s.receiptNo}
            emptyTitle={tx(language, 'No settlement receipts recorded yet.', 'अहिलेसम्म कुनै भुक्तानी रसिद छैन।')}
            columns={[
              {
                key: 'date',
                header: tx(language, 'Date (BS)', 'मिति'),
                cell: (s) => <span className="font-mono">{formatBsDisplay(s.dateBs, language)}</span>,
              },
              {
                key: 'receipt',
                header: tx(language, 'Receipt #', 'रसिद नं.'),
                primary: true,
                cell: (s) => <span className="font-mono font-medium text-slate-900">{s.receiptNo}</span>,
              },
              {
                key: 'type',
                header: tx(language, 'Type / Method', 'प्रकार'),
                cell: (s) => `${s.direction === 'RECEIPT_FROM_CUSTOMER' ? 'Receipt' : 'Payment'} · ${s.method}`,
              },
              {
                key: 'amount',
                header: tx(language, 'Amount', 'रकम'),
                align: 'right',
                numeric: true,
                cell: (s) => formatNpr(s.amount, true, language),
              },
            ]}
          />
        </div>

        <p className="text-xs text-slate-600 leading-relaxed">
          {tx(
            language,
            'Please verify and sign this confirmation for Nepal IRD / statutory audit purposes. If no discrepancy is reported within 15 days, the closing balance above is treated as confirmed.',
            'कृपया आन्तरिक राजस्व / लेखापरीक्षण प्रयोजनका लागि यो खाता मिलान विवरण जाँच गरी हस्ताक्षर गरिदिनुहोस्। १५ दिनभित्र फरक जानकारी नआएमा माथिको मौज्दात प्रमाणित मानिनेछ।'
          )}
        </p>

        <div className="grid grid-cols-2 gap-8 pt-6 border-t border-dashed border-slate-200 text-xs text-slate-600">
          <div className="text-center">
            <div className="border-b border-slate-400 h-8 mb-1" />
            <p>{tx(language, "Party's Confirmed Sign & Stamp", 'पार्टीको हस्ताक्षर र छाप')}</p>
          </div>
          <div className="text-center flex flex-col items-center">
            {state.company.stampSignatureDataUrl ? (
              <img
                src={state.company.stampSignatureDataUrl}
                alt="Authorized signature"
                className="h-8 w-auto object-contain mb-1"
              />
            ) : (
              <div className="border-b border-slate-400 h-8 w-full mb-1" />
            )}
            <p>{tx(language, 'Authorized Signatory', 'अधिकृत हस्ताक्षर')}</p>
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-end gap-2 pt-3 border-t border-slate-200 no-print">
          {waHref && (
            <a
              href={waHref}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-emerald-800 bg-emerald-50 border border-emerald-300 rounded-md hover:bg-emerald-100"
            >
              <MessageCircle className="w-3.5 h-3.5" aria-hidden="true" />
              {tx(language, 'Send via WhatsApp', 'WhatsApp मा पठाउनुहोस्')}
            </a>
          )}
          <button
            type="button"
            onClick={() => window.print()}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-white bg-teal-700 rounded-md hover:bg-teal-800"
          >
            <Printer className="w-3.5 h-3.5" aria-hidden="true" />
            {tx(language, 'Print Confirmation', 'प्रिन्ट गर्नुहोस्')}
          </button>
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-md hover:bg-slate-50"
          >
            {tx(language, 'Close', 'बन्द')}
          </button>
        </div>
      </div>
    </div>
  );
};
