import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  Banknote,
  CheckCircle2,
  QrCode,
  Receipt,
  XCircle,
} from 'lucide-react';
import { formatBsDisplay, formatNpr, resolveActiveDateAd } from '../core/bikramSambat';
import { tx } from '../core/i18n';
import { parseStrictAmount } from '../core/money';
import {
  computePaymentSubledgerSummary,
  getMaturingPdcCheques,
  getPaymentChannelMeta,
} from '../core/paymentsEngine';
import type {
  AdvanceDepositRecord,
  ChequePdcRecord,
  KoshLedgerState,
  Language,
  MerchantQrChannel,
  PaymentChannel,
} from '../core/types';
import { MerchantQrVaultTab } from './payments/MerchantQrVaultTab';
import { PaymentsActionModals } from './payments/PaymentsActionModals';
import { Button, DataTable, type DataTableColumn } from './ui';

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
  const defaultDateAd = resolveActiveDateAd(state.company.activeDateAd);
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

  const pdcColumns: DataTableColumn<ChequePdcRecord>[] = [
    {
      key: 'chequeNo',
      header: tx(language, 'Cheque No / Bank', 'चेक नं / बैंक'),
      primary: true,
      cell: (row) => (
        <div>
          <span className="font-mono font-medium text-ink-primary">#{row.chequeNo}</span>
          <p className="text-xs text-ink-muted">{row.bankName}</p>
        </div>
      ),
    },
    {
      key: 'party',
      header: tx(language, 'Party / Type', 'पार्टी / प्रकार'),
      cell: (row) => (
        <div>
          <span className="text-ink-primary">{row.partyName}</span>
          <p className="text-xs text-ink-muted">
            {row.direction === 'RECEIVED' ? tx(language, 'Received', 'प्राप्त') : tx(language, 'Issued', 'जारी')}
          </p>
        </div>
      ),
    },
    {
      key: 'maturity',
      header: tx(language, 'Maturity (BS)', 'भुक्तानी मिति'),
      cell: (row) => <span className="font-mono text-xs text-ink-secondary">{formatBsDisplay(row.maturityDateBs, language)}</span>,
    },
    {
      key: 'amount',
      header: tx(language, 'Amount', 'रकम'),
      align: 'right',
      numeric: true,
      cell: (row) => <span className="font-mono tabular-nums font-medium text-ink-primary">{formatNpr(row.amount, true, language)}</span>,
    },
    {
      key: 'status',
      header: tx(language, 'Status', 'अवस्था'),
      cell: (row) => (
        <span
          className={`inline-flex px-2 py-0.5 rounded text-xs font-medium ${
            row.status === 'CLEARED'
              ? 'bg-status-positive-soft text-status-positive border border-status-positive-border'
              : row.status === 'BOUNCED'
                ? 'bg-status-critical-soft text-status-critical border border-status-critical-border'
                : row.status === 'DEPOSITED'
                  ? 'bg-teal-50 dark:bg-teal-950/50 text-teal-700 dark:text-teal-300 border border-teal-200 dark:border-teal-800'
                  : 'bg-status-caution-soft text-status-caution border border-status-caution-border'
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
          <span className="text-xs text-ink-muted font-mono">{row.clearedVoucherNo ?? row.bouncedVoucherNo ?? '—'}</span>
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
          <span className="font-mono font-medium text-ink-primary">{row.advanceNo}</span>
          <p className="text-xs text-ink-muted">{formatBsDisplay(row.dateBs, language)}</p>
        </div>
      ),
    },
    {
      key: 'party',
      header: tx(language, 'Party / Kind', 'पार्टी / प्रकार'),
      cell: (row) => (
        <div>
          <span className="text-ink-primary">{row.partyName}</span>
          <p className="text-xs text-ink-muted">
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
            <span className="text-ink-primary">{language === 'ne' ? meta.labelNe : meta.labelEn}</span>
            {row.referenceId && <p className="font-mono text-ink-muted">{row.referenceId}</p>}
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
          <span className="font-semibold text-ink-primary">{formatNpr(row.remainingAmount, true, language)}</span>
          <p className="text-ink-muted">{formatNpr(row.amount, true, language)}</p>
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
          <span className="inline-flex items-center gap-1 text-xs text-status-positive">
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
        <div className="bg-surface-panel border border-border-hairline rounded-lg p-3.5">
          <p className="text-xs font-medium text-ink-muted">
            {tx(language, 'Captured (Pending Match)', 'स्थानीय दर्ता (मिलान बाँकी)')}
          </p>
          <p className="mt-1 text-lg font-mono font-semibold tabular-nums text-status-caution">
            {formatNpr(pulse.capturedLocalAmount, true, language)}
          </p>
          <p className="text-xs text-ink-muted">
            {tx(language, `${pulse.capturedLocalCount} digital bill(s)`, `${pulse.capturedLocalCount} डिजिटल बिल`)}
          </p>
        </div>
        <div className="bg-surface-panel border border-border-hairline rounded-lg p-3.5">
          <p className="text-xs font-medium text-ink-muted">
            {tx(language, 'Statement Matched', 'स्टेटमेन्ट मिलान')}
          </p>
          <p className="mt-1 text-lg font-mono font-semibold tabular-nums text-status-positive">
            {formatNpr(pulse.statementMatchedAmount, true, language)}
          </p>
          <p className="text-xs text-ink-muted">
            {tx(language, `${pulse.statementMatchedCount} verified bill(s)`, `${pulse.statementMatchedCount} प्रमाणित बिल`)}
          </p>
        </div>
        <div className="bg-surface-panel border border-border-hairline rounded-lg p-3.5">
          <p className="text-xs font-medium text-ink-muted">
            {tx(language, 'PDC / Open Advances', 'PDC / खुला पेस्की')}
          </p>
          <p className="mt-1 text-lg font-mono font-semibold tabular-nums text-ink-primary">
            {formatNpr(pulse.pdcInHandAmount + pulse.pdcDepositedAmount, true, language)}
          </p>
          <p className="text-xs text-ink-muted">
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
              ? 'bg-emerald-50/70 dark:bg-emerald-950/40 border-status-positive-border'
              : 'bg-amber-50 dark:bg-amber-950/40 border-status-caution-border'
          }`}
        >
          <p className="text-xs font-medium text-ink-secondary flex items-center gap-1.5">
            {arInParity && apInParity ? (
              <CheckCircle2 className="w-3.5 h-3.5 text-status-positive" aria-hidden="true" />
            ) : (
              <AlertTriangle className="w-3.5 h-3.5 text-status-caution" aria-hidden="true" />
            )}
            {tx(language, 'GL ↔ Udharo Parity', 'GL ↔ उधारो मिलान')}
          </p>
          <p className="mt-1 text-xs font-mono tabular-nums text-ink-primary">
            1100 Δ: <strong>{formatNpr(pulse.arDelta, true, language)}</strong>
          </p>
          <p className="text-xs font-mono tabular-nums text-ink-primary">
            2010 Δ: <strong>{formatNpr(pulse.apDelta, true, language)}</strong>
          </p>
        </div>
      </section>

      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="inline-flex flex-wrap gap-1 p-1 bg-surface-muted rounded-md">
          <button
            type="button"
            onClick={() => setSection('pdc')}
            className={`inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium rounded min-h-10 ${
              section === 'pdc'
                ? 'bg-surface-panel text-ink-primary shadow-xs'
                : 'text-ink-secondary'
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
                ? 'bg-surface-panel text-ink-primary shadow-xs'
                : 'text-ink-secondary'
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
                ? 'bg-surface-panel text-ink-primary shadow-xs'
                : 'text-ink-secondary'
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
        <div className="flex items-center justify-between gap-2 px-3 py-2 text-xs text-status-critical bg-status-critical-soft border border-status-critical-border rounded-md">
          <span>{errorMsg}</span>
          <button type="button" onClick={() => setErrorMsg('')} aria-label="Dismiss error">
            <XCircle className="w-4 h-4" aria-hidden="true" />
          </button>
        </div>
      )}

      {section === 'pdc' && (
        <div className="space-y-4">
          {maturing.length > 0 && (
            <div className="flex items-start gap-2.5 p-3.5 bg-amber-50 dark:bg-amber-950/40 border border-status-caution-border rounded-lg text-xs text-status-caution">
              <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-status-caution" aria-hidden="true" />
              <div>
                <p className="font-semibold">
                  {tx(
                    language,
                    `${maturing.length} cheque(s) due or maturing within 7 days`,
                    `${maturing.length} चेकको म्याद ७ दिनभित्र पुग्दैछ`
                  )}
                </p>
                <p className="mt-0.5 text-status-caution">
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

          <div className="bg-surface-panel border border-border-hairline rounded-lg p-3 sm:p-4">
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
        <div className="bg-surface-panel border border-border-hairline rounded-lg p-3 sm:p-4">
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
        <MerchantQrVaultTab
          state={state}
          language={language}
          onError={setErrorMsg}
          onSaveMerchantQr={onSaveMerchantQr}
          onSaveMerchantEmvCo={onSaveMerchantEmvCo}
        />
      )}

      <PaymentsActionModals
        language={language}
        parties={state.parties}
        showPdcModal={showPdcModal}
        onClosePdcModal={() => setShowPdcModal(false)}
        pdcDirection={pdcDirection}
        onChangePdcDirection={setPdcDirection}
        pdcPartyId={pdcPartyId}
        onChangePdcPartyId={setPdcPartyId}
        pdcChequeNo={pdcChequeNo}
        onChangePdcChequeNo={setPdcChequeNo}
        pdcBankName={pdcBankName}
        onChangePdcBankName={setPdcBankName}
        pdcIssueDate={pdcIssueDate}
        onChangePdcIssueDate={setPdcIssueDate}
        pdcMaturityDate={pdcMaturityDate}
        onChangePdcMaturityDate={setPdcMaturityDate}
        pdcAmount={pdcAmount}
        onChangePdcAmount={setPdcAmount}
        pdcNote={pdcNote}
        onChangePdcNote={setPdcNote}
        onSubmitPdc={handleSubmitPdc}
        bounceTarget={bounceTarget}
        onCloseBounceModal={() => setBounceTarget(null)}
        bouncePenalty={bouncePenalty}
        onChangeBouncePenalty={setBouncePenalty}
        bounceReason={bounceReason}
        onChangeBounceReason={setBounceReason}
        onConfirmBounce={handleConfirmBounce}
        showAdvModal={showAdvModal}
        onCloseAdvModal={() => setShowAdvModal(false)}
        advDirection={advDirection}
        onChangeAdvDirection={setAdvDirection}
        advPartyId={advPartyId}
        onChangeAdvPartyId={setAdvPartyId}
        advDate={advDate}
        onChangeAdvDate={setAdvDate}
        advAmount={advAmount}
        onChangeAdvAmount={setAdvAmount}
        advChannel={advChannel}
        onChangeAdvChannel={setAdvChannel}
        advRef={advRef}
        onChangeAdvRef={setAdvRef}
        advNote={advNote}
        onChangeAdvNote={setAdvNote}
        onSubmitAdvance={handleSubmitAdvance}
        applyTarget={applyTarget}
        onCloseApplyModal={() => setApplyTarget(null)}
        applyAmount={applyAmount}
        onChangeApplyAmount={setApplyAmount}
        applyRef={applyRef}
        onChangeApplyRef={setApplyRef}
        onSubmitApplyAdvance={handleSubmitApplyAdvance}
      />
    </div>
  );
};
