import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  Banknote,
  CheckCircle2,
  QrCode,
  Receipt,
  Trash2,
  Upload,
  XCircle,
} from 'lucide-react';
import { formatBsDisplay, formatNpr } from '../core/bikramSambat';
import { tx } from '../core/i18n';
import { parseStrictAmount } from '../core/money';
import {
  computePaymentSubledgerSummary,
  getMaturingPdcCheques,
  getPaymentChannelMeta,
  inspectEmvCoQr,
  MERCHANT_QR_CHANNELS,
  PAYMENT_CHANNELS,
  validateMerchantQrDataUrl,
} from '../core/paymentsEngine';
import type {
  AdvanceDepositRecord,
  ChequePdcRecord,
  KoshLedgerState,
  Language,
  MerchantQrChannel,
  PaymentChannel,
} from '../core/types';
import { DynamicPaymentQr } from './DynamicPaymentQr';
import { Button, DataTable, Modal, type DataTableColumn } from './ui';

export interface PaymentsToolsPanelProps {
  state: KoshLedgerState;
  language: Language;
  onRecordPdc: (input: {
    chequeNo: string;
    bankName: string;
    partyId: string;
    direction: 'RECEIVED' | 'ISSUED';
    issueDateAd: string;
    maturityDateAd: string;
    amount: number;
    linkedRef?: string;
    note?: string;
  }) => void;
  onDepositPdc: (pdcId: string, dateAd: string) => void;
  onClearPdc: (pdcId: string, dateAd: string) => void;
  onBouncePdc: (pdcId: string, dateAd: string, penaltyNpr: number, reason: string) => void;
  onRecordAdvance: (input: {
    dateAd: string;
    partyId: string;
    direction: 'CUSTOMER_ADVANCE' | 'SUPPLIER_ADVANCE';
    amount: number;
    channel: PaymentChannel;
    referenceId?: string;
    note?: string;
  }) => void;
  onApplyAdvance: (input: {
    advanceId: string;
    dateAd: string;
    applyAmount: number;
    linkedRef?: string;
  }) => void;
  onSaveMerchantQr: (channel: MerchantQrChannel, dataUrl: string | null) => void;
  onSaveMerchantEmvCo?: (channel: MerchantQrChannel, payload: string | null) => void;
}

type ToolSection = 'pdc' | 'advances' | 'qr';

export const PaymentsToolsPanel: React.FC<PaymentsToolsPanelProps> = ({
  state,
  language,
  onRecordPdc,
  onDepositPdc,
  onClearPdc,
  onBouncePdc,
  onRecordAdvance,
  onApplyAdvance,
  onSaveMerchantQr,
  onSaveMerchantEmvCo,
}) => {
  const defaultDateAd = state.company.activeDateAd ?? new Date().toISOString().slice(0, 10);
  const [section, setSection] = useState<ToolSection>('pdc');
  const [errorMsg, setErrorMsg] = useState('');

  // PDC modal state
  const [showPdcModal, setShowPdcModal] = useState(false);
  const [pdcChequeNo, setPdcChequeNo] = useState('');
  const [pdcBankName, setPdcBankName] = useState('');
  const [pdcPartyId, setPdcPartyId] = useState(state.parties[0]?.id ?? '');
  const [pdcDirection, setPdcDirection] = useState<'RECEIVED' | 'ISSUED'>('RECEIVED');
  const [pdcIssueDate, setPdcIssueDate] = useState(defaultDateAd);
  const [pdcMaturityDate, setPdcMaturityDate] = useState(defaultDateAd);
  const [pdcAmount, setPdcAmount] = useState('');
  const [pdcNote, setPdcNote] = useState('');

  // Bounce modal state
  const [bounceTarget, setBounceTarget] = useState<ChequePdcRecord | null>(null);
  const [bouncePenalty, setBouncePenalty] = useState('0');
  const [bounceReason, setBounceReason] = useState('');

  // Advance modal state
  const [showAdvModal, setShowAdvModal] = useState(false);
  const [advPartyId, setAdvPartyId] = useState(state.parties[0]?.id ?? '');
  const [advDirection, setAdvDirection] = useState<'CUSTOMER_ADVANCE' | 'SUPPLIER_ADVANCE'>('CUSTOMER_ADVANCE');
  const [advDate, setAdvDate] = useState(defaultDateAd);
  const [advAmount, setAdvAmount] = useState('');
  const [advChannel, setAdvChannel] = useState<PaymentChannel>('FONEPAY_QR');
  const [advRef, setAdvRef] = useState('');
  const [advNote, setAdvNote] = useState('');

  // Apply advance modal state
  const [applyTarget, setApplyTarget] = useState<AdvanceDepositRecord | null>(null);
  const [applyAmount, setApplyAmount] = useState('');
  const [applyRef, setApplyRef] = useState('');

  // EMVCo inspector & per-channel dynamic payload editor state
  const [emvInput, setEmvInput] = useState('');
  const [emvDrafts, setEmvDrafts] = useState<Partial<Record<MerchantQrChannel, string>>>({});
  const emvResult = useMemo(() => (emvInput.trim() ? inspectEmvCoQr(emvInput) : null), [emvInput]);

  const maturing = useMemo(() => getMaturingPdcCheques(state, defaultDateAd, 7), [state, defaultDateAd]);
  const pulse = useMemo(() => computePaymentSubledgerSummary(state), [state]);
  const arInParity = Math.abs(pulse.arDelta) <= 0.01;
  const apInParity = Math.abs(pulse.apDelta) <= 0.01;
  const pdcRows = state.pdcCheques ?? [];
  const advanceRows = state.advances ?? [];

  const handleSubmitPdc = (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg('');
    try {
      const amount = Number(pdcAmount);
      if (!Number.isFinite(amount) || amount <= 0) {
        setErrorMsg(tx(language, 'Enter a valid positive cheque amount.', 'मान्य चेक रकम प्रविष्ट गर्नुहोस्।'));
        return;
      }
      onRecordPdc({
        chequeNo: pdcChequeNo,
        bankName: pdcBankName,
        partyId: pdcPartyId,
        direction: pdcDirection,
        issueDateAd: pdcIssueDate,
        maturityDateAd: pdcMaturityDate,
        amount,
        note: pdcNote,
      });
      setPdcChequeNo('');
      setPdcBankName('');
      setPdcAmount('');
      setPdcNote('');
      setShowPdcModal(false);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : String(err));
    }
  };

  const handleConfirmBounce = (e: React.FormEvent) => {
    e.preventDefault();
    if (!bounceTarget) return;
    setErrorMsg('');
    const parsedPenalty = parseStrictAmount(bouncePenalty, { allowEmpty: true, emptyValue: 0, allowZero: true });
    if (!parsedPenalty.ok) {
      setErrorMsg(tx(language, `Bounce penalty: ${parsedPenalty.error}`, `बाउन्स जरिवाना: ${parsedPenalty.error}`));
      return;
    }
    try {
      onBouncePdc(bounceTarget.id, defaultDateAd, parsedPenalty.value, bounceReason);
      setBounceTarget(null);
      setBouncePenalty('0');
      setBounceReason('');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : String(err));
    }
  };

  const handleSubmitAdvance = (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg('');
    try {
      const amount = Number(advAmount);
      if (!Number.isFinite(amount) || amount <= 0) {
        setErrorMsg(tx(language, 'Enter a valid positive advance amount.', 'मान्य पेस्की रकम प्रविष्ट गर्नुहोस्।'));
        return;
      }
      onRecordAdvance({
        dateAd: advDate,
        partyId: advPartyId,
        direction: advDirection,
        amount,
        channel: advChannel,
        referenceId: advRef,
        note: advNote,
      });
      setAdvAmount('');
      setAdvRef('');
      setAdvNote('');
      setShowAdvModal(false);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : String(err));
    }
  };

  const handleSubmitApplyAdvance = (e: React.FormEvent) => {
    e.preventDefault();
    if (!applyTarget) return;
    setErrorMsg('');
    try {
      onApplyAdvance({
        advanceId: applyTarget.id,
        dateAd: defaultDateAd,
        applyAmount: Number(applyAmount),
        linkedRef: applyRef,
      });
      setApplyTarget(null);
      setApplyAmount('');
      setApplyRef('');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : String(err));
    }
  };

  const handleQrFileUpload = (channel: MerchantQrChannel, file: File | undefined) => {
    if (!file) return;
    setErrorMsg('');
    const reader = new FileReader();
    reader.onload = () => {
      const dataUrl = typeof reader.result === 'string' ? reader.result : '';
      const check = validateMerchantQrDataUrl(dataUrl);
      if (!check.ok) {
        setErrorMsg(check.error ?? tx(language, 'Invalid QR image file.', 'अमान्य QR छवि फाइल।'));
        return;
      }
      onSaveMerchantQr(channel, dataUrl);
    };
    reader.readAsDataURL(file);
  };

  const pdcColumns: DataTableColumn<ChequePdcRecord>[] = [
    {
      key: 'chequeNo',
      header: tx(language, 'Cheque No / Bank', 'चेक नं / बैंक'),
      primary: true,
      cell: (row) => (
        <div>
          <span className="font-mono font-medium text-slate-900 dark:text-slate-100">#{row.chequeNo}</span>
          <p className="text-xs text-slate-500 dark:text-slate-400">{row.bankName}</p>
        </div>
      ),
    },
    {
      key: 'party',
      header: tx(language, 'Party / Type', 'पार्टी / प्रकार'),
      cell: (row) => (
        <div>
          <span className="text-slate-900 dark:text-slate-100">{row.partyName}</span>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            {row.direction === 'RECEIVED' ? tx(language, 'Received', 'प्राप्त') : tx(language, 'Issued', 'जारी')}
          </p>
        </div>
      ),
    },
    {
      key: 'maturity',
      header: tx(language, 'Maturity (BS)', 'भुक्तानी मिति'),
      cell: (row) => <span className="font-mono text-xs text-slate-700 dark:text-slate-300">{formatBsDisplay(row.maturityDateBs, language)}</span>,
    },
    {
      key: 'amount',
      header: tx(language, 'Amount', 'रकम'),
      align: 'right',
      numeric: true,
      cell: (row) => <span className="font-mono tabular-nums font-medium text-slate-900 dark:text-slate-100">{formatNpr(row.amount, true, language)}</span>,
    },
    {
      key: 'status',
      header: tx(language, 'Status', 'अवस्था'),
      cell: (row) => (
        <span
          className={`inline-flex px-2 py-0.5 rounded text-xs font-medium ${
            row.status === 'CLEARED'
              ? 'bg-emerald-50 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800'
              : row.status === 'BOUNCED'
                ? 'bg-rose-50 dark:bg-rose-950/50 text-rose-700 dark:text-rose-300 border border-rose-200 dark:border-rose-800'
                : row.status === 'DEPOSITED'
                  ? 'bg-teal-50 dark:bg-teal-950/50 text-teal-700 dark:text-teal-300 border border-teal-200 dark:border-teal-800'
                  : 'bg-amber-50 dark:bg-amber-950/50 text-amber-800 dark:text-amber-300 border border-amber-200 dark:border-amber-800'
          }`}
        >
          {row.status}
        </span>
      ),
    },
    {
      key: 'actions',
      header: tx(language, 'Actions', 'कार्य'),
      align: 'right',
      cell: (row) =>
        row.status === 'IN_HAND' || row.status === 'DEPOSITED' ? (
          <div className="inline-flex flex-wrap gap-1.5 justify-end">
            {row.status === 'IN_HAND' && (
              <Button size="sm" variant="secondary" onClick={() => onDepositPdc(row.id, defaultDateAd)}>
                {tx(language, 'Deposit', 'जम्मा')}
              </Button>
            )}
            <Button size="sm" variant="primary" onClick={() => onClearPdc(row.id, defaultDateAd)}>
              {tx(language, 'Clear', 'क्लियर')}
            </Button>
            <Button
              size="sm"
              variant="danger"
              onClick={() => {
                setBounceTarget(row);
                setBouncePenalty('0');
                setBounceReason('');
              }}
            >
              {tx(language, 'Bounce', 'बाउन्स')}
            </Button>
          </div>
        ) : (
          <span className="text-xs text-slate-400 dark:text-slate-500 font-mono">{row.clearedVoucherNo ?? row.bouncedVoucherNo ?? '—'}</span>
        ),
    },
  ];

  const advanceColumns: DataTableColumn<AdvanceDepositRecord>[] = [
    {
      key: 'advanceNo',
      header: tx(language, 'Ref / Date', 'नम्बर / मिति'),
      primary: true,
      cell: (row) => (
        <div>
          <span className="font-mono font-medium text-slate-900 dark:text-slate-100">{row.advanceNo}</span>
          <p className="text-xs text-slate-500 dark:text-slate-400">{formatBsDisplay(row.dateBs, language)}</p>
        </div>
      ),
    },
    {
      key: 'party',
      header: tx(language, 'Party / Kind', 'पार्टी / प्रकार'),
      cell: (row) => (
        <div>
          <span className="text-slate-900 dark:text-slate-100">{row.partyName}</span>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            {row.direction === 'CUSTOMER_ADVANCE'
              ? tx(language, 'Customer Advance (2150)', 'ग्राहक पेस्की (२१५०)')
              : tx(language, 'Supplier Advance (1160)', 'आपूर्तिकर्ता पेस्की (११६०)')}
          </p>
        </div>
      ),
    },
    {
      key: 'channel',
      header: tx(language, 'Channel / PRN', 'माध्यम / PRN'),
      cell: (row) => {
        const meta = getPaymentChannelMeta(row.channel);
        return (
          <div className="text-xs">
            <span className="text-slate-800 dark:text-slate-200">{language === 'ne' ? meta.labelNe : meta.labelEn}</span>
            {row.referenceId && <p className="font-mono text-slate-500 dark:text-slate-400">{row.referenceId}</p>}
          </div>
        );
      },
    },
    {
      key: 'remaining',
      header: tx(language, 'Remaining / Total', 'बाँकी / कुल'),
      align: 'right',
      numeric: true,
      cell: (row) => (
        <div className="font-mono tabular-nums text-xs">
          <span className="font-semibold text-slate-900 dark:text-slate-100">{formatNpr(row.remainingAmount, true, language)}</span>
          <p className="text-slate-500 dark:text-slate-400">{formatNpr(row.amount, true, language)}</p>
        </div>
      ),
    },
    {
      key: 'actions',
      header: tx(language, 'Apply', 'समायोजन'),
      align: 'right',
      cell: (row) =>
        row.remainingAmount > 0 ? (
          <Button
            size="sm"
            variant="secondary"
            onClick={() => {
              setApplyTarget(row);
              setApplyAmount(String(row.remainingAmount));
              setApplyRef('');
            }}
          >
            {tx(language, 'Apply to Ledger', 'खातामा घटाउनुहोस्')}
          </Button>
        ) : (
          <span className="inline-flex items-center gap-1 text-xs text-emerald-700 dark:text-emerald-300">
            <CheckCircle2 className="w-3.5 h-3.5" aria-hidden="true" />
            {tx(language, 'Applied', 'समायोजित')}
          </span>
        ),
    },
  ];

  return (
    <div className="space-y-4">
      {/* Live Settlement Pulse & GL Subledger Parity Strip */}
      <section
        aria-label={tx(language, 'Payment settlement summary', 'भुक्तानी मिलान सारांश')}
        className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3"
      >
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg p-3.5">
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
            {tx(language, 'Captured (Pending Match)', 'स्थानीय दर्ता (मिलान बाँकी)')}
          </p>
          <p className="mt-1 text-lg font-mono font-semibold tabular-nums text-amber-800 dark:text-amber-300">
            {formatNpr(pulse.capturedLocalAmount, true, language)}
          </p>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            {tx(language, `${pulse.capturedLocalCount} digital bill(s)`, `${pulse.capturedLocalCount} डिजिटल बिल`)}
          </p>
        </div>
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg p-3.5">
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
            {tx(language, 'Statement Matched', 'स्टेटमेन्ट मिलान')}
          </p>
          <p className="mt-1 text-lg font-mono font-semibold tabular-nums text-emerald-700 dark:text-emerald-300">
            {formatNpr(pulse.statementMatchedAmount, true, language)}
          </p>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            {tx(language, `${pulse.statementMatchedCount} verified bill(s)`, `${pulse.statementMatchedCount} प्रमाणित बिल`)}
          </p>
        </div>
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg p-3.5">
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
            {tx(language, 'PDC / Open Advances', 'PDC / खुला पेस्की')}
          </p>
          <p className="mt-1 text-lg font-mono font-semibold tabular-nums text-slate-900 dark:text-slate-100">
            {formatNpr(pulse.pdcInHandAmount + pulse.pdcDepositedAmount, true, language)}
          </p>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            {tx(
              language,
              `Adv: ${formatNpr(pulse.openCustomerAdvanceTotal, true, 'en')} cust · ${formatNpr(pulse.openSupplierAdvanceTotal, true, 'en')} supp`,
              `पेस्की: ${formatNpr(pulse.openCustomerAdvanceTotal, true, 'ne')} ग्राहक · ${formatNpr(pulse.openSupplierAdvanceTotal, true, 'ne')} साहु`
            )}
          </p>
        </div>
        <div
          className={`border rounded-lg p-3.5 ${
            arInParity && apInParity
              ? 'bg-emerald-50/70 dark:bg-emerald-950/40 border-emerald-200 dark:border-emerald-800'
              : 'bg-amber-50 dark:bg-amber-950/40 border-amber-200 dark:border-amber-800'
          }`}
        >
          <p className="text-xs font-medium text-slate-700 dark:text-slate-200 flex items-center gap-1.5">
            {arInParity && apInParity ? (
              <CheckCircle2 className="w-3.5 h-3.5 text-emerald-700 dark:text-emerald-400" aria-hidden="true" />
            ) : (
              <AlertTriangle className="w-3.5 h-3.5 text-amber-700 dark:text-amber-400" aria-hidden="true" />
            )}
            {tx(language, 'GL ↔ Udharo Parity', 'GL ↔ उधारो मिलान')}
          </p>
          <p className="mt-1 text-xs font-mono tabular-nums text-slate-800 dark:text-slate-200">
            1100 Δ: <strong>{formatNpr(pulse.arDelta, true, language)}</strong>
          </p>
          <p className="text-xs font-mono tabular-nums text-slate-800 dark:text-slate-200">
            2010 Δ: <strong>{formatNpr(pulse.apDelta, true, language)}</strong>
          </p>
        </div>
      </section>

      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="inline-flex flex-wrap gap-1 p-1 bg-slate-100 dark:bg-slate-800 rounded-md">
          <button
            type="button"
            onClick={() => setSection('pdc')}
            className={`inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium rounded min-h-10 ${
              section === 'pdc'
                ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-xs'
                : 'text-slate-600 dark:text-slate-300'
            }`}
          >
            <Receipt className="w-3.5 h-3.5" aria-hidden="true" />
            {tx(language, `PDC Cheques (${pdcRows.length})`, `PDC चेक (${pdcRows.length})`)}
          </button>
          <button
            type="button"
            onClick={() => setSection('advances')}
            className={`inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium rounded min-h-10 ${
              section === 'advances'
                ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-xs'
                : 'text-slate-600 dark:text-slate-300'
            }`}
          >
            <Banknote className="w-3.5 h-3.5" aria-hidden="true" />
            {tx(language, `Advances (${advanceRows.length})`, `पेस्की (${advanceRows.length})`)}
          </button>
          <button
            type="button"
            onClick={() => setSection('qr')}
            className={`inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium rounded min-h-10 ${
              section === 'qr'
                ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-xs'
                : 'text-slate-600 dark:text-slate-300'
            }`}
          >
            <QrCode className="w-3.5 h-3.5" aria-hidden="true" />
            {tx(language, 'Merchant QR Vault', 'पसलको QR भल्ट')}
          </button>
        </div>

        {section === 'pdc' && (
          <Button size="sm" variant="primary" onClick={() => setShowPdcModal(true)}>
            {tx(language, '+ Record PDC Cheque', '+ PDC चेक दर्ता')}
          </Button>
        )}
        {section === 'advances' && (
          <Button size="sm" variant="primary" onClick={() => setShowAdvModal(true)}>
            {tx(language, '+ Record Advance Deposit', '+ पेस्की दर्ता')}
          </Button>
        )}
      </div>

      {errorMsg && (
        <div className="flex items-center justify-between gap-2 px-3 py-2 text-xs text-rose-800 dark:text-rose-200 bg-rose-50 dark:bg-rose-950/50 border border-rose-200 dark:border-rose-800 rounded-md">
          <span>{errorMsg}</span>
          <button type="button" onClick={() => setErrorMsg('')} aria-label="Dismiss error">
            <XCircle className="w-4 h-4" aria-hidden="true" />
          </button>
        </div>
      )}

      {section === 'pdc' && (
        <div className="space-y-4">
          {maturing.length > 0 && (
            <div className="flex items-start gap-2.5 p-3.5 bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800 rounded-lg text-xs text-amber-900 dark:text-amber-200">
              <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-amber-700 dark:text-amber-400" aria-hidden="true" />
              <div>
                <p className="font-semibold">
                  {tx(
                    language,
                    `${maturing.length} cheque(s) due or maturing within 7 days`,
                    `${maturing.length} चेकको म्याद ७ दिनभित्र पुग्दैछ`
                  )}
                </p>
                <p className="mt-0.5 text-amber-800 dark:text-amber-300">
                  {maturing
                    .slice(0, 3)
                    .map(
                      (c) =>
                        `#${c.chequeNo} (${c.partyName}, ${formatNpr(c.amount, true, language)}, ${
                          c.daysUntilMaturity < 0
                            ? `${Math.abs(c.daysUntilMaturity)}d overdue`
                            : c.daysUntilMaturity === 0
                              ? 'today'
                              : `in ${c.daysUntilMaturity}d`
                        })`
                    )
                    .join(' · ')}
                </p>
              </div>
            </div>
          )}

          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg p-3 sm:p-4">
            <DataTable
              rows={pdcRows}
              rowKey={(r) => r.id}
              columns={pdcColumns}
              emptyTitle={tx(language, 'No post-dated cheques yet', 'कुनै PDC चेक दर्ता भएको छैन')}
              emptyDescription={tx(
                language,
                'Track received or issued PDCs with maturity reminders, deposit/clear postings, and bounce reversals.',
                'प्राप्त वा जारी PDC चेकको म्याद, जम्मा, क्लियर र बाउन्स विवरण यहाँ राख्नुहोस्।'
              )}
            />
          </div>
        </div>
      )}

      {section === 'advances' && (
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg p-3 sm:p-4">
          <DataTable
            rows={advanceRows}
            rowKey={(r) => r.id}
            columns={advanceColumns}
            emptyTitle={tx(language, 'No advance deposits recorded', 'कुनै पेस्की रकम दर्ता भएको छैन')}
            emptyDescription={tx(
              language,
              'Record booking advances before invoicing (GL 2150) or supplier prepayments (GL 1160) and apply them later.',
              'बीजक अघि प्राप्त ग्राहक पेस्की (२१५०) वा आपूर्तिकर्ता पेस्की (११६०) यहाँ दर्ता र समायोजन गर्नुहोस्।'
            )}
          />
        </div>
      )}

      {section === 'qr' && (
        <div className="space-y-4">
          <p className="text-xs text-slate-600 dark:text-slate-300 bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 rounded-lg p-3">
            {tx(
              language,
              'Upload your static Fonepay, eSewa, Khalti, IME Pay, or connectIPS merchant QR image (PNG/JPEG/WebP, max 250 KB) to display at checkout. No merchant API keys or secrets are ever stored in Kosh; always verify incoming payment via your bank/soundbox or daily CSV reconciliation.',
              'चेकआउटमा देखाउन आफ्नो फोनपे, इसेवा, खल्ती, आइएमई पे वा कनेक्टआईपीएसको स्थिर QR छवि (PNG/JPEG/WebP, अधिकतम २५० KB) अपलोड गर्नुहोस्। कुनै गोप्य API कुञ्जी राखिँदैन।'
            )}
          </p>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
            {MERCHANT_QR_CHANNELS.map((ch) => {
              const meta = getPaymentChannelMeta(ch);
              const existingImg = state.company.merchantQrImages?.[ch];
              const savedEmv = state.company.merchantEmvCoPayloads?.[ch] ?? '';
              const draftEmv = emvDrafts[ch] ?? savedEmv;
              return (
                <div key={ch} className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg p-4 flex flex-col gap-3">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                      {language === 'ne' ? meta.labelNe : meta.labelEn}
                    </span>
                    {existingImg && (
                      <button
                        type="button"
                        onClick={() => onSaveMerchantQr(ch, null)}
                        aria-label={`Remove ${meta.labelEn} QR`}
                        className="p-1.5 text-slate-400 dark:text-slate-500 hover:text-rose-600 dark:hover:text-rose-400 rounded"
                      >
                        <Trash2 className="w-4 h-4" aria-hidden="true" />
                      </button>
                    )}
                  </div>
                  {savedEmv || existingImg ? (
                    <DynamicPaymentQr
                      baseEmvCoPayload={savedEmv || undefined}
                      staticQrImageUrl={existingImg}
                      amountNpr={savedEmv ? 100 : undefined}
                      referenceLabel={savedEmv ? 'PREVIEW' : undefined}
                      alt={`${meta.labelEn} Merchant QR`}
                      language={language}
                      className="w-40 h-40 object-contain mx-auto border border-slate-200 rounded p-1 bg-white"
                    />
                  ) : (
                    <div className="w-40 h-40 mx-auto border border-dashed border-slate-300 dark:border-slate-700 rounded flex flex-col items-center justify-center text-slate-400 dark:text-slate-500 text-xs">
                      <QrCode className="w-8 h-8 mb-1 opacity-50" aria-hidden="true" />
                      {tx(language, 'No QR uploaded', 'QR राखिएको छैन')}
                    </div>
                  )}
                  <label className="inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-medium text-teal-800 dark:text-teal-200 bg-teal-50 dark:bg-teal-950/50 border border-teal-200 dark:border-teal-800 rounded-md hover:bg-teal-100 dark:hover:bg-teal-900/50 cursor-pointer min-h-11">
                    <Upload className="w-3.5 h-3.5" aria-hidden="true" />
                    {existingImg ? tx(language, 'Replace QR', 'QR बदल्नुहोस्') : tx(language, 'Upload QR', 'QR अपलोड गर्नुहोस्')}
                    <input
                      type="file"
                      accept="image/png,image/jpeg,image/webp"
                      className="hidden"
                      onChange={(e) => handleQrFileUpload(ch, e.target.files?.[0])}
                    />
                  </label>
                  {onSaveMerchantEmvCo && (
                    <div className="pt-2 border-t border-slate-100 dark:border-slate-800 space-y-1.5">
                      <label htmlFor={`emv-${ch}`} className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                        {tx(language, 'Dynamic EMVCo Base String', 'डायनामिक EMVCo आधार स्ट्रिङ')}
                      </label>
                      <input
                        id={`emv-${ch}`}
                        type="text"
                        value={draftEmv}
                        onChange={(e) => setEmvDrafts((prev) => ({ ...prev, [ch]: e.target.value }))}
                        placeholder="000201010211...5303524...6304XXXX"
                        className="w-full px-2.5 py-2 text-xs font-mono bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 border border-slate-300 dark:border-slate-700 rounded-md min-h-10"
                      />
                      <div className="flex gap-2">
                        <Button
                          size="sm"
                          variant="secondary"
                          onClick={() => {
                            setErrorMsg('');
                            try {
                              onSaveMerchantEmvCo(ch, draftEmv.trim() || null);
                            } catch (err) {
                              setErrorMsg(err instanceof Error ? err.message : String(err));
                            }
                          }}
                        >
                          {tx(language, 'Save EMVCo', 'EMVCo सुरक्षित')}
                        </Button>
                        {savedEmv && (
                          <Button
                            size="sm"
                            variant="ghost"
                            onClick={() => {
                              setErrorMsg('');
                              setEmvDrafts((prev) => ({ ...prev, [ch]: '' }));
                              onSaveMerchantEmvCo(ch, null);
                            }}
                          >
                            {tx(language, 'Clear', 'हटाउनुहोस्')}
                          </Button>
                        )}
                      </div>
                    </div>
                  )}
                </div>
              );
            })}
          </div>

          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg p-4 space-y-2.5">
            <h4 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              {tx(language, 'Offline EMVCo QR Payload Inspector (Fonepay / NepalPay)', 'अफलाइन EMVCo QR जाँच (फोनपे / नेपालपे)')}
            </h4>
            <textarea
              rows={2}
              value={emvInput}
              onChange={(e) => setEmvInput(e.target.value)}
              placeholder="00020101021126...53035245802NP59...6304XXXX"
              className="w-full px-3 py-2 text-xs font-mono bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 border border-slate-300 dark:border-slate-700 rounded-md"
            />
            {emvResult && (
              <div className="text-xs p-3 rounded-md bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 text-slate-800 dark:text-slate-200 space-y-1 font-mono">
                <p>
                  Format: <strong>{emvResult.validFormat ? 'OK' : 'INVALID'}</strong> · CRC16:{' '}
                  <strong className={emvResult.crcValid ? 'text-emerald-700 dark:text-emerald-300' : 'text-rose-700 dark:text-rose-300'}>
                    {emvResult.crcValid ? 'VALID' : 'MISMATCH'}
                  </strong>{' '}
                  · Currency: <strong>{emvResult.currencyCode ?? '—'} {emvResult.isNpr ? '(NPR)' : ''}</strong>
                </p>
                {emvResult.merchantName && (
                  <p>
                    Merchant: {emvResult.merchantName} {emvResult.merchantCity ? `(${emvResult.merchantCity})` : ''}
                  </p>
                )}
                {emvResult.amount && <p>Prefilled Amount: NPR {emvResult.amount}</p>}
                {emvResult.referenceLabel && <p>Reference / PRN: {emvResult.referenceLabel}</p>}
                {emvResult.error && <p className="text-rose-700 dark:text-rose-300">{emvResult.error}</p>}
              </div>
            )}
          </div>
        </div>
      )}

      {/* Record PDC Modal */}
      <Modal
        open={showPdcModal}
        onClose={() => setShowPdcModal(false)}
        title={tx(language, 'Record Post-Dated Cheque (PDC)', 'PDC चेक दर्ता गर्नुहोस्')}
      >
        <form onSubmit={handleSubmitPdc} className="space-y-3 text-xs">
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label htmlFor="pdc-dir" className="block font-medium text-slate-700 dark:text-slate-300 mb-1">
                {tx(language, 'Direction', 'प्रकार')}
              </label>
              <select
                id="pdc-dir"
                value={pdcDirection}
                onChange={(e) => setPdcDirection(e.target.value as 'RECEIVED' | 'ISSUED')}
                className="w-full px-3 py-2 border border-slate-300 dark:border-slate-700 rounded-md bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 min-h-11"
              >
                <option value="RECEIVED">{tx(language, 'Received from Customer', 'ग्राहकबाट प्राप्त')}</option>
                <option value="ISSUED">{tx(language, 'Issued to Supplier', 'आपूर्तिकर्तालाई जारी')}</option>
              </select>
            </div>
            <div>
              <label htmlFor="pdc-party" className="block font-medium text-slate-700 dark:text-slate-300 mb-1">
                {tx(language, 'Party', 'पार्टी')}
              </label>
              <select
                id="pdc-party"
                value={pdcPartyId}
                onChange={(e) => setPdcPartyId(e.target.value)}
                className="w-full px-3 py-2 border border-slate-300 dark:border-slate-700 rounded-md bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 min-h-11"
              >
                {state.parties.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name}
                  </option>
                ))}
              </select>
            </div>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label htmlFor="pdc-no" className="block font-medium text-slate-700 dark:text-slate-300 mb-1">
                {tx(language, 'Cheque Number', 'चेक नम्बर')}
              </label>
              <input
                id="pdc-no"
                required
                value={pdcChequeNo}
                onChange={(e) => setPdcChequeNo(e.target.value)}
                placeholder="00451234"
                className="w-full px-3 py-2 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 border border-slate-300 dark:border-slate-700 rounded-md font-mono min-h-11"
              />
            </div>
            <div>
              <label htmlFor="pdc-bank" className="block font-medium text-slate-700 dark:text-slate-300 mb-1">
                {tx(language, 'Bank Name', 'बैंकको नाम')}
              </label>
              <input
                id="pdc-bank"
                required
                value={pdcBankName}
                onChange={(e) => setPdcBankName(e.target.value)}
                placeholder="Nabil Bank"
                className="w-full px-3 py-2 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 border border-slate-300 dark:border-slate-700 rounded-md min-h-11"
              />
            </div>
          </div>
          <div className="grid grid-cols-3 gap-2">
            <div>
              <label htmlFor="pdc-issue" className="block font-medium text-slate-700 dark:text-slate-300 mb-1">
                {tx(language, 'Issue Date', 'जारी मिति')}
              </label>
              <input
                id="pdc-issue"
                type="date"
                required
                value={pdcIssueDate}
                onChange={(e) => setPdcIssueDate(e.target.value)}
                className="w-full px-2 py-2 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 border border-slate-300 dark:border-slate-700 rounded-md font-mono min-h-11"
              />
            </div>
            <div>
              <label htmlFor="pdc-maturity" className="block font-medium text-slate-700 dark:text-slate-300 mb-1">
                {tx(language, 'Maturity Date', 'म्याद मिति')}
              </label>
              <input
                id="pdc-maturity"
                type="date"
                required
                value={pdcMaturityDate}
                onChange={(e) => setPdcMaturityDate(e.target.value)}
                className="w-full px-2 py-2 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 border border-slate-300 dark:border-slate-700 rounded-md font-mono min-h-11"
              />
            </div>
            <div>
              <label htmlFor="pdc-amt" className="block font-medium text-slate-700 dark:text-slate-300 mb-1">
                {tx(language, 'Amount (NPR)', 'रकम')}
              </label>
              <input
                id="pdc-amt"
                type="number"
                step="0.01"
                min="0.01"
                required
                value={pdcAmount}
                onChange={(e) => setPdcAmount(e.target.value)}
                className="w-full px-2 py-2 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 border border-slate-300 dark:border-slate-700 rounded-md font-mono min-h-11"
              />
            </div>
          </div>
          <div>
            <label htmlFor="pdc-note" className="block font-medium text-slate-700 dark:text-slate-300 mb-1">
              {tx(language, 'Note (Optional)', 'कैफियत (ऐच्छिक)')}
            </label>
            <input
              id="pdc-note"
              value={pdcNote}
              onChange={(e) => setPdcNote(e.target.value)}
              className="w-full px-3 py-2 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 border border-slate-300 dark:border-slate-700 rounded-md min-h-11"
            />
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <Button variant="secondary" type="button" onClick={() => setShowPdcModal(false)}>
              {tx(language, 'Cancel', 'रद्द')}
            </Button>
            <Button variant="primary" type="submit">
              {tx(language, 'Save PDC Cheque', 'PDC सुरक्षित गर्नुहोस्')}
            </Button>
          </div>
        </form>
      </Modal>

      {/* Bounce PDC Modal */}
      <Modal
        open={Boolean(bounceTarget)}
        onClose={() => setBounceTarget(null)}
        title={tx(language, 'Mark PDC Cheque Bounced', 'PDC चेक बाउन्स दर्ता')}
      >
        <form onSubmit={handleConfirmBounce} className="space-y-3 text-xs">
          <p className="text-slate-600 dark:text-slate-400">
            {bounceTarget &&
              tx(
                language,
                `Reversing cheque #${bounceTarget.chequeNo} (${formatNpr(bounceTarget.amount, true, 'en')}) back to ${bounceTarget.partyName}'s ledger.`,
                `चेक #${bounceTarget.chequeNo} (${formatNpr(bounceTarget.amount, true, 'ne')}) ${bounceTarget.partyName} को खातामा फिर्ता गरिनेछ।`
              )}
          </p>
          <div>
            <label htmlFor="bounce-penalty" className="block font-medium text-slate-700 dark:text-slate-300 mb-1">
              {tx(language, 'Bank Bounce Charge / Penalty (NPR)', 'बैंक बाउन्स शुल्क (NPR)')}
            </label>
            <input
              id="bounce-penalty"
              type="number"
              step="0.01"
              min="0"
              value={bouncePenalty}
              onChange={(e) => setBouncePenalty(e.target.value)}
              className="w-full px-3 py-2 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 border border-slate-300 dark:border-slate-700 rounded-md font-mono min-h-11"
            />
          </div>
          <div>
            <label htmlFor="bounce-reason" className="block font-medium text-slate-700 dark:text-slate-300 mb-1">
              {tx(language, 'Reason', 'कारण')}
            </label>
            <input
              id="bounce-reason"
              value={bounceReason}
              onChange={(e) => setBounceReason(e.target.value)}
              placeholder={tx(language, 'e.g. Insufficient funds / signature mismatch', 'उदा. खातामा रकम अपुग')}
              className="w-full px-3 py-2 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 border border-slate-300 dark:border-slate-700 rounded-md min-h-11"
            />
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <Button variant="secondary" type="button" onClick={() => setBounceTarget(null)}>
              {tx(language, 'Cancel', 'रद्द')}
            </Button>
            <Button variant="danger" type="submit">
              {tx(language, 'Confirm Bounce Reversal', 'बाउन्स उल्ट्याउनुहोस्')}
            </Button>
          </div>
        </form>
      </Modal>

      {/* Record Advance Deposit Modal */}
      <Modal
        open={showAdvModal}
        onClose={() => setShowAdvModal(false)}
        title={tx(language, 'Record Advance Deposit', 'पेस्की रकम दर्ता गर्नुहोस्')}
      >
        <form onSubmit={handleSubmitAdvance} className="space-y-3 text-xs">
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label htmlFor="adv-dir" className="block font-medium text-slate-700 dark:text-slate-300 mb-1">
                {tx(language, 'Type', 'प्रकार')}
              </label>
              <select
                id="adv-dir"
                value={advDirection}
                onChange={(e) => setAdvDirection(e.target.value as 'CUSTOMER_ADVANCE' | 'SUPPLIER_ADVANCE')}
                className="w-full px-3 py-2 border border-slate-300 dark:border-slate-700 rounded-md bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 min-h-11"
              >
                <option value="CUSTOMER_ADVANCE">{tx(language, 'Customer Advance', 'ग्राहक पेस्की')}</option>
                <option value="SUPPLIER_ADVANCE">{tx(language, 'Supplier Advance', 'आपूर्तिकर्ता पेस्की')}</option>
              </select>
            </div>
            <div>
              <label htmlFor="adv-party" className="block font-medium text-slate-700 dark:text-slate-300 mb-1">
                {tx(language, 'Party', 'पार्टी')}
              </label>
              <select
                id="adv-party"
                value={advPartyId}
                onChange={(e) => setAdvPartyId(e.target.value)}
                className="w-full px-3 py-2 border border-slate-300 dark:border-slate-700 rounded-md bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 min-h-11"
              >
                {state.parties.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name}
                  </option>
                ))}
              </select>
            </div>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label htmlFor="adv-date" className="block font-medium text-slate-700 dark:text-slate-300 mb-1">
                {tx(language, 'Date (AD)', 'मिति')}
              </label>
              <input
                id="adv-date"
                type="date"
                required
                value={advDate}
                onChange={(e) => setAdvDate(e.target.value)}
                className="w-full px-3 py-2 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 border border-slate-300 dark:border-slate-700 rounded-md font-mono min-h-11"
              />
            </div>
            <div>
              <label htmlFor="adv-amount" className="block font-medium text-slate-700 dark:text-slate-300 mb-1">
                {tx(language, 'Amount (NPR)', 'रकम')}
              </label>
              <input
                id="adv-amount"
                type="number"
                step="0.01"
                min="0.01"
                required
                value={advAmount}
                onChange={(e) => setAdvAmount(e.target.value)}
                className="w-full px-3 py-2 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 border border-slate-300 dark:border-slate-700 rounded-md font-mono min-h-11"
              />
            </div>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label htmlFor="adv-ch" className="block font-medium text-slate-700 dark:text-slate-300 mb-1">
                {tx(language, 'Payment Channel', 'भुक्तानी माध्यम')}
              </label>
              <select
                id="adv-ch"
                value={advChannel}
                onChange={(e) => setAdvChannel(e.target.value as PaymentChannel)}
                className="w-full px-3 py-2 border border-slate-300 dark:border-slate-700 rounded-md bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 min-h-11"
              >
                {PAYMENT_CHANNELS.filter((c) => c.code !== 'CHEQUE').map((c) => (
                  <option key={c.code} value={c.code}>
                    {language === 'ne' ? c.labelNe : c.labelEn}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label htmlFor="adv-ref" className="block font-medium text-slate-700 dark:text-slate-300 mb-1">
                {tx(language, 'PRN / Ref ID', 'PRN / रिफरेन्स')}
              </label>
              <input
                id="adv-ref"
                value={advRef}
                onChange={(e) => setAdvRef(e.target.value)}
                className="w-full px-3 py-2 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 border border-slate-300 dark:border-slate-700 rounded-md font-mono min-h-11"
              />
            </div>
          </div>
          <div>
            <label htmlFor="adv-note" className="block font-medium text-slate-700 dark:text-slate-300 mb-1">
              {tx(language, 'Note (Optional)', 'कैफियत')}
            </label>
            <input
              id="adv-note"
              value={advNote}
              onChange={(e) => setAdvNote(e.target.value)}
              className="w-full px-3 py-2 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 border border-slate-300 dark:border-slate-700 rounded-md min-h-11"
            />
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <Button variant="secondary" type="button" onClick={() => setShowAdvModal(false)}>
              {tx(language, 'Cancel', 'रद्द')}
            </Button>
            <Button variant="primary" type="submit">
              {tx(language, 'Post Advance', 'पेस्की पोस्ट गर्नुहोस्')}
            </Button>
          </div>
        </form>
      </Modal>

      {/* Apply Advance Modal */}
      <Modal
        open={Boolean(applyTarget)}
        onClose={() => setApplyTarget(null)}
        title={tx(language, 'Apply Advance to Party Ledger', 'पेस्की खातामा समायोजन')}
      >
        <form onSubmit={handleSubmitApplyAdvance} className="space-y-3 text-xs">
          {applyTarget && (
            <p className="text-slate-600 dark:text-slate-400">
              {tx(
                language,
                `Applying ${applyTarget.advanceNo} (${applyTarget.partyName}) — remaining ${formatNpr(applyTarget.remainingAmount, true, 'en')}.`,
                `${applyTarget.advanceNo} (${applyTarget.partyName}) — बाँकी ${formatNpr(applyTarget.remainingAmount, true, 'ne')}।`
              )}
            </p>
          )}
          <div>
            <label htmlFor="apply-amt" className="block font-medium text-slate-700 dark:text-slate-300 mb-1">
              {tx(language, 'Amount to Apply (NPR)', 'समायोजन रकम')}
            </label>
            <input
              id="apply-amt"
              type="number"
              step="0.01"
              min="0.01"
              required
              value={applyAmount}
              onChange={(e) => setApplyAmount(e.target.value)}
              className="w-full px-3 py-2 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 border border-slate-300 dark:border-slate-700 rounded-md font-mono min-h-11"
            />
          </div>
          <div>
            <label htmlFor="apply-ref" className="block font-medium text-slate-700 dark:text-slate-300 mb-1">
              {tx(language, 'Invoice / Bill Ref (Optional)', 'बिल नम्बर (ऐच्छिक)')}
            </label>
            <input
              id="apply-ref"
              value={applyRef}
              onChange={(e) => setApplyRef(e.target.value)}
              placeholder="INV-2083/84-0001"
              className="w-full px-3 py-2 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 border border-slate-300 dark:border-slate-700 rounded-md font-mono min-h-11"
            />
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <Button variant="secondary" type="button" onClick={() => setApplyTarget(null)}>
              {tx(language, 'Cancel', 'रद्द')}
            </Button>
            <Button variant="primary" type="submit">
              {tx(language, 'Apply Advance', 'समायोजन गर्नुहोस्')}
            </Button>
          </div>
        </form>
      </Modal>
    </div>
  );
};
