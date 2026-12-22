import React, { lazy, Suspense, useEffect, useMemo, useState } from 'react';
import {
  Plus,
  ArrowDownLeft,
  ArrowUpRight,
  Landmark,
  FileText,
  Pencil,
  Clock,
  Copy,
  Check,
  Upload,
  MessageCircle,
} from 'lucide-react';
import { adToBs, formatBsDisplay, formatNpr } from '../core/bikramSambat';
import { CsvImportSkippedRow, SAMPLE_PARTY_CSV } from '../core/csvImport';
import {
  computeAccountLedger,
  computeUdharoAging,
  PartyUdharoBalance,
} from '../core/doubleEntry';
import {
  getCustomFieldsForEntity,
  PRICE_TIER_OPTIONS,
  sanitizeCustomFieldValues,
} from '../core/customization';
import {
  buildUdharoReminderMessage,
  buildWhatsAppHref,
  normalizeNepalPhoneForShare,
} from '../core/shareTemplates';
import { tx } from '../core/i18n';
import { parseStrictAmount } from '../core/money';
import { GuideTopicId } from '../core/navigation';
import {
  BankReconEntry,
  KoshLedgerState,
  Language,
  MerchantQrChannel,
  Party,
  PaymentChannel,
  PriceTier,
  UdharoSettlement,
} from '../core/types';
import { PAYMENT_CHANNELS } from '../core/paymentsEngine';
import { HowItWorksLink } from './HowItWorksLink';
import { Button, DataTable, Modal, SegmentedTabs, Skeleton } from './ui';

const CsvImportModal = lazy(() =>
  import('./CsvImportModal').then((m) => ({ default: m.CsvImportModal }))
);
const PaymentsToolsPanel = lazy(() =>
  import('./PaymentsToolsPanel').then((m) => ({ default: m.PaymentsToolsPanel }))
);
const BankQrReconSection = lazy(() =>
  import('./udharo/BankQrReconSection').then((m) => ({ default: m.BankQrReconSection }))
);
const PartyStatementModal = lazy(() =>
  import('./udharo/PartyStatementModal').then((m) => ({ default: m.PartyStatementModal }))
);

interface UdharoViewProps {
  state: KoshLedgerState;
  partyBalances: PartyUdharoBalance[];
  language?: Language;
  requestedSubTab?: string;
  focusTarget?: string;
  onOpenGuide?: (topic: GuideTopicId) => void;
  onAddParty: (party: Omit<Party, 'id'>) => void;
  onUpdateParty?: (partyId: string, updates: Partial<Omit<Party, 'id'>>) => void;
  onBulkImportParties?: (csvText: string) => { importedCount: number; skippedRows: CsvImportSkippedRow[] };
  onSettleUdharo: (input: {
    dateAd: string;
    partyId: string;
    direction: UdharoSettlement['direction'];
    amount: number;
    method: UdharoSettlement['method'];
    paymentChannel?: PaymentChannel;
    referenceId?: string;
    referenceNote: string;
  }) => void;
  onRecordBankRecon: (input: {
    dateAd: string;
    channel: BankReconEntry['channel'];
    referenceId: string;
    grossSettlement: number;
    mdrFee: number;
    linkedDocNo?: string;
  }) => void;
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
  onRecordPdc?: (input: {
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
  onDepositPdc?: (pdcId: string, dateAd: string) => void;
  onClearPdc?: (pdcId: string, dateAd: string) => void;
  onBouncePdc?: (pdcId: string, dateAd: string, penaltyNpr: number, reason: string) => void;
  onRecordAdvance?: (input: {
    dateAd: string;
    partyId: string;
    direction: 'CUSTOMER_ADVANCE' | 'SUPPLIER_ADVANCE';
    amount: number;
    channel: PaymentChannel;
    referenceId?: string;
    note?: string;
  }) => void;
  onApplyAdvance?: (input: {
    advanceId: string;
    dateAd: string;
    applyAmount: number;
    linkedRef?: string;
  }) => void;
  onSaveMerchantQr?: (channel: MerchantQrChannel, dataUrl: string | null) => void;
  onSaveMerchantEmvCo?: (channel: MerchantQrChannel, payload: string | null) => void;
}

type UdharoSubTab = 'settlement' | 'parties' | 'bank' | 'payments';

function mapUdharoSubTab(req?: string): UdharoSubTab {
  if (req === 'parties') return 'parties';
  if (req === 'bank' || req === 'recon') return 'bank';
  if (req === 'payments' || req === 'pdc' || req === 'advances' || req === 'qr') return 'payments';
  return 'settlement';
}

export const UdharoView: React.FC<UdharoViewProps> = ({
  state,
  partyBalances,
  language = 'en',
  requestedSubTab,
  focusTarget,
  onOpenGuide,
  onAddParty,
  onUpdateParty,
  onBulkImportParties,
  onSettleUdharo,
  onRecordBankRecon,
  onBatchBankRecon,
  onReconcileCashDrawer,
  onRecordPdc,
  onDepositPdc,
  onClearPdc,
  onBouncePdc,
  onRecordAdvance,
  onApplyAdvance,
  onSaveMerchantQr,
  onSaveMerchantEmvCo,
}) => {
  const [subTab, setSubTab] = useState<UdharoSubTab>(mapUdharoSubTab(requestedSubTab));
  useEffect(() => {
    if (requestedSubTab) {
      setSubTab(mapUdharoSubTab(requestedSubTab));
    }
  }, [requestedSubTab]);

  const [showAging, setShowAging] = useState(false);
  const [copiedPartyId, setCopiedPartyId] = useState<string | null>(null);
  const [showImportPartyCsv, setShowImportPartyCsv] = useState(false);

  // Cash drawer denomination reconciliation state
  const [showCashDrawer, setShowCashDrawer] = useState(false);
  const [noteCounts, setNoteCounts] = useState<Record<number, string>>({
    1000: '',
    500: '',
    100: '',
    50: '',
    20: '',
    10: '',
    5: '',
  });
  const [coinsAmount, setCoinsAmount] = useState('');
  const [cashDepositAmt, setCashDepositAmt] = useState('');
  const [cashReconNote, setCashReconNote] = useState('');
  const [cashReconError, setCashReconError] = useState('');

  // Settle modal state
  const [settleTarget, setSettleTarget] = useState<PartyUdharoBalance | null>(null);
  const [settleDirection, setSettleDirection] =
    useState<UdharoSettlement['direction']>('RECEIPT_FROM_CUSTOMER');
  const [settleAmount, setSettleAmount] = useState('');
  const [settleMethod, setSettleMethod] = useState<UdharoSettlement['method']>('BANK_QR');
  const [settleChannel, setSettleChannel] = useState<PaymentChannel>('FONEPAY_QR');
  const [settleRefId, setSettleRefId] = useState('');
  const [settleNote, setSettleNote] = useState('');
  const [settleError, setSettleError] = useState('');

  // Add / Edit Party modal state
  const [showPartyModal, setShowPartyModal] = useState(false);
  const [editingParty, setEditingParty] = useState<Party | null>(null);
  const [name, setName] = useState('');
  const [panVatNo, setPanVatNo] = useState('');
  const [role, setRole] = useState<Party['role']>('CUSTOMER');
  const [phone, setPhone] = useState('');
  const [address, setAddress] = useState('');
  const [creditLimitNpr, setCreditLimitNpr] = useState('100000');
  const [priceTier, setPriceTier] = useState<PriceTier>('RETAIL');
  const [partySalesman, setPartySalesman] = useState('');
  const [partyArea, setPartyArea] = useState('');
  const [partyCustomFields, setPartyCustomFields] = useState<Record<string, string>>({});
  const [partyError, setPartyError] = useState('');
  const customPartyFieldsDef = useMemo(
    () => getCustomFieldsForEntity(state.company, 'PARTY'),
    [state.company]
  );

  // Statement modal state
  const [statementParty, setStatementParty] = useState<Party | null>(null);

  // Bank/QR recon state
  const [showReconModal, setShowReconModal] = useState(false);
  const [reconChannel, setReconChannel] = useState<BankReconEntry['channel']>('FONEPAY_QR');
  const [reconRef, setReconRef] = useState('');
  const [reconGross, setReconGross] = useState('25000');
  const [reconMdr, setReconMdr] = useState('200');
  const [reconLinkedDoc, setReconLinkedDoc] = useState('');
  const [reconError, setReconError] = useState('');

  const activeDateAd = state.company.activeDateAd ?? '2026-12-17';
  const asOfBs = useMemo(() => adToBs(activeDateAd).formatted, [activeDateAd]);

  const agingRows = useMemo(
    () => computeUdharoAging(state, asOfBs),
    [state, asOfBs]
  );

  const agingFlatRows = useMemo(
    () =>
      agingRows
        .filter((r) => r.receivableTotal > 0 || r.payableTotal > 0)
        .flatMap((r) => [
          ...(r.receivableTotal > 0
            ? [
                {
                  key: `${r.party.id}-rec`,
                  partyName: r.party.name,
                  side: 'RECEIVABLE' as const,
                  d30: r.rec0to30,
                  d60: r.rec31to60,
                  d90: r.rec61to90,
                  d90Plus: r.rec90Plus,
                  total: r.receivableTotal,
                },
              ]
            : []),
          ...(r.payableTotal > 0
            ? [
                {
                  key: `${r.party.id}-pay`,
                  partyName: r.party.name,
                  side: 'PAYABLE' as const,
                  d30: r.pay0to30,
                  d60: r.pay31to60,
                  d90: r.pay61to90,
                  d90Plus: r.pay90Plus,
                  total: r.payableTotal,
                },
              ]
            : []),
        ]),
    [agingRows]
  );

  const reconTotals = useMemo(() => {
    const entries = state.bankReconEntries ?? [];
    return entries.reduce(
      (acc, e) => ({
        gross: acc.gross + e.grossSettlement,
        mdr: acc.mdr + e.mdrFee,
        net: acc.net + e.netCredited,
      }),
      { gross: 0, mdr: 0, net: 0 }
    );
  }, [state.bankReconEntries]);

  const unmatchedBankQrDocs = useMemo(() => {
    const alreadyLinked = new Set(
      (state.bankReconEntries ?? []).map((e) => e.linkedDocNo).filter(Boolean)
    );
    const invDocs = state.invoices
      .filter((i) => i.paymentMode === 'BANK_QR' && !alreadyLinked.has(i.billNo))
      .map((i) => ({
        docNo: i.billNo,
        label: `${i.billNo} · ${i.customerName} (${formatNpr(i.totalAmount, true, language)})`,
        amount: i.totalAmount,
      }));
    const settleDocs = state.udharoSettlements
      .filter((s) => s.method === 'BANK_QR' && !alreadyLinked.has(s.receiptNo))
      .map((s) => ({
        docNo: s.receiptNo,
        label: `${s.receiptNo} · ${s.partyName} (${formatNpr(s.amount, true, language)})`,
        amount: s.amount,
      }));
    return [...invDocs, ...settleDocs];
  }, [state.invoices, state.udharoSettlements, state.bankReconEntries, language]);

  const glCashInHand = useMemo(
    () => computeAccountLedger('1010', state.accounts, state.journalEntries).closingBalance,
    [state.accounts, state.journalEntries]
  );

  const physicalCashCount = useMemo(() => {
    const notesSum = [1000, 500, 100, 50, 20, 10, 5].reduce((sum, denom) => {
      const parsed = parseStrictAmount(noteCounts[denom] ?? '', { allowEmpty: true, emptyValue: 0, allowZero: true, maxDecimals: 0 });
      return sum + denom * (parsed.ok ? parsed.value : 0);
    }, 0);
    const coinsParsed = parseStrictAmount(coinsAmount, { allowEmpty: true, emptyValue: 0, allowZero: true });
    const coins = coinsParsed.ok ? coinsParsed.value : 0;
    return Math.round((notesSum + coins) * 100) / 100;
  }, [noteCounts, coinsAmount]);

  const cashVariance = Math.round((physicalCashCount - glCashInHand) * 100) / 100;

  const handleCopyReminder = async (row: PartyUdharoBalance) => {
    const formattedAmt = formatNpr(row.receivableBalance, true, language);
    const msg =
      language === 'ne'
        ? `नमस्ते ${row.party.name}, ${state.company.legalName} (PAN ${state.company.panVatNo}) बाट विनम्र अनुरोध: तपाईंको बाँकी उधारो रकम ${formattedAmt} छ। कृपया नगद वा क्यूआर मार्फत भुक्तानी गरिदिनुहुन अनुरोध छ। धन्यवाद!`
        : `Namaste ${row.party.name}, gentle payment reminder from ${state.company.legalName} (PAN ${state.company.panVatNo}): Your pending Udharo balance is ${formattedAmt}. Kindly settle via cash or Fonepay QR. Thank you!`;
    try {
      await navigator.clipboard.writeText(msg);
      setCopiedPartyId(row.party.id);
      window.setTimeout(() => {
        setCopiedPartyId((curr) => (curr === row.party.id ? null : curr));
      }, 2000);
    } catch {
      // Fallback ignored if clipboard permissions are blocked in iframe
    }
  };

  const handleSubmitCashRecon = (e: React.FormEvent) => {
    e.preventDefault();
    if (!onReconcileCashDrawer) return;
    setCashReconError('');
    const badDenom = [1000, 500, 100, 50, 20, 10, 5].find(
      (d) => !parseStrictAmount(noteCounts[d] ?? '', { allowEmpty: true, emptyValue: 0, allowZero: true, maxDecimals: 0 }).ok
    );
    if (badDenom !== undefined) {
      setCashReconError(tx(language, `Enter a valid whole count for Rs ${badDenom} notes.`, `रु ${badDenom} नोटको मान्य पूर्ण संख्या राख्नुहोस्।`));
      return;
    }
    const parsedCoins = parseStrictAmount(coinsAmount, { allowEmpty: true, emptyValue: 0, allowZero: true });
    if (!parsedCoins.ok) {
      setCashReconError(tx(language, `Coins amount: ${parsedCoins.error}`, `सिक्का रकम: ${parsedCoins.error}`));
      return;
    }
    const parsedDeposit = parseStrictAmount(cashDepositAmt, { allowEmpty: true, emptyValue: 0, allowZero: true });
    if (!parsedDeposit.ok) {
      setCashReconError(tx(language, `Bank deposit: ${parsedDeposit.error}`, `बैंक जम्मा: ${parsedDeposit.error}`));
      return;
    }
    try {
      onReconcileCashDrawer({
        dateAd: activeDateAd,
        physicalCashCount,
        depositToBankAmount: parsedDeposit.value,
        note: cashReconNote,
      });
      setNoteCounts({ 1000: '', 500: '', 100: '', 50: '', 20: '', 10: '', 5: '' });
      setCoinsAmount('');
      setCashDepositAmt('');
      setCashReconNote('');
      setShowCashDrawer(false);
    } catch (err) {
      setCashReconError(err instanceof Error ? err.message : tx(language, 'Unable to post cash drawer count.', 'नगद मिलान प्रविष्ट गर्न सकिएन।'));
    }
  };

  const handleOpenSettle = (
    row: PartyUdharoBalance,
    direction: UdharoSettlement['direction']
  ) => {
    setSettleTarget(row);
    setSettleDirection(direction);
    const defaultAmt =
      direction === 'RECEIPT_FROM_CUSTOMER' ? row.receivableBalance : row.payableBalance;
    setSettleAmount(defaultAmt > 0 ? String(defaultAmt) : '');
    setSettleRefId('');
    setSettleNote('');
    setSettleError('');
  };

  const handleConfirmSettle = (e: React.FormEvent) => {
    e.preventDefault();
    if (!settleTarget) return;
    setSettleError('');
    const amt = Number(settleAmount);
    if (!amt || amt <= 0) {
      setSettleError(tx(language, 'Enter a valid positive settlement amount.', 'मान्य भुक्तानी रकम प्रविष्ट गर्नुहोस्।'));
      return;
    }
    try {
      onSettleUdharo({
        dateAd: activeDateAd,
        partyId: settleTarget.party.id,
        direction: settleDirection,
        amount: amt,
        method: settleMethod,
        paymentChannel: settleMethod === 'BANK_QR' ? settleChannel : settleMethod === 'CASH' ? 'CASH' : 'CHEQUE',
        referenceId: settleRefId.trim() || undefined,
        referenceNote: settleNote || 'Udharo settlement',
      });
      setSettleTarget(null);
      setSettleRefId('');
    } catch (err) {
      setSettleError(err instanceof Error ? err.message : tx(language, 'Unable to record settlement.', 'भुक्तानी दर्ता गर्न सकिएन।'));
    }
  };

  const openAddParty = () => {
    setEditingParty(null);
    setName('');
    setPanVatNo('');
    setRole('CUSTOMER');
    setPhone('');
    setAddress('');
    setCreditLimitNpr('100000');
    setPriceTier('RETAIL');
    setPartySalesman('');
    setPartyArea('');
    setPartyCustomFields({});
    setPartyError('');
    setShowPartyModal(true);
  };

  const openEditParty = (party: Party) => {
    setEditingParty(party);
    setName(party.name);
    setPanVatNo(party.panVatNo);
    setRole(party.role);
    setPhone(party.phone);
    setAddress(party.address);
    setCreditLimitNpr(String(party.creditLimitNpr ?? 0));
    setPriceTier(party.priceTier ?? 'RETAIL');
    setPartySalesman(party.salesman ?? '');
    setPartyArea(party.area ?? '');
    setPartyCustomFields(party.customFields ? { ...party.customFields } : {});
    setPartyError('');
    setShowPartyModal(true);
  };

  const handleSaveParty = (e: React.FormEvent) => {
    e.preventDefault();
    setPartyError('');
    const parsedLimitRes = parseStrictAmount(creditLimitNpr, { allowEmpty: true, emptyValue: 0, allowZero: true });
    if (!parsedLimitRes.ok) {
      setPartyError(tx(language, `Credit limit: ${parsedLimitRes.error}`, `उधारो सीमा: ${parsedLimitRes.error}`));
      return;
    }
    const parsedLimit = parsedLimitRes.value;
    const extraMeta = {
      priceTier,
      salesman: partySalesman.trim() || undefined,
      area: partyArea.trim() || undefined,
      customFields: sanitizeCustomFieldValues(partyCustomFields),
    };
    try {
      if (editingParty && onUpdateParty) {
        onUpdateParty(editingParty.id, {
          name,
          panVatNo,
          isVatRegistered: panVatNo.trim().length === 9,
          role,
          phone: phone || '-',
          address: address || 'Nepal',
          creditLimitNpr: parsedLimit,
          ...extraMeta,
        });
      } else {
        onAddParty({
          name,
          panVatNo,
          isVatRegistered: panVatNo.trim().length === 9,
          role,
          phone: phone || '-',
          address: address || 'Nepal',
          creditLimitNpr: parsedLimit,
          ...extraMeta,
        });
      }
      setShowPartyModal(false);
    } catch (err) {
      setPartyError(err instanceof Error ? err.message : tx(language, 'Invalid party details.', 'अमान्य असामी विवरण।'));
    }
  };

  const handleConfirmRecon = (e: React.FormEvent) => {
    e.preventDefault();
    setReconError('');
    const parsedGross = parseStrictAmount(reconGross, { allowZero: false });
    if (!parsedGross.ok) {
      setReconError(tx(language, `Gross settlement: ${parsedGross.error}`, `कुल मिलान रकम: ${parsedGross.error}`));
      return;
    }
    const parsedMdr = parseStrictAmount(reconMdr, { allowEmpty: true, emptyValue: 0, allowZero: true });
    if (!parsedMdr.ok) {
      setReconError(tx(language, `MDR fee: ${parsedMdr.error}`, `MDR शुल्क: ${parsedMdr.error}`));
      return;
    }
    if (parsedMdr.value >= parsedGross.value) {
      setReconError(tx(language, 'MDR fee must be less than gross settlement.', 'MDR शुल्क कुल रकमभन्दा कम हुनुपर्छ।'));
      return;
    }
    try {
      onRecordBankRecon({
        dateAd: activeDateAd,
        channel: reconChannel,
        referenceId: reconRef,
        grossSettlement: parsedGross.value,
        mdrFee: parsedMdr.value,
        linkedDocNo: reconLinkedDoc || undefined,
      });
      setReconRef('');
      setReconLinkedDoc('');
      setShowReconModal(false);
    } catch (err) {
      setReconError(
        err instanceof Error ? err.message : tx(language, 'Invalid bank reconciliation details.', 'अमान्य बैंक मिलान विवरण।')
      );
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-4">
        <SegmentedTabs
          value={subTab}
          onChange={setSubTab}
          ariaLabel={tx(language, 'Udharo and parties sections', 'उधारो र असामी खण्डहरू')}
          items={[
            { id: 'settlement', label: tx(language, 'Udharo & Aging', 'उधारो र म्याद तालिका') },
            {
              id: 'parties',
              label: tx(language, `Parties & Statements (${state.parties.length})`, `असामी र खाता (${state.parties.length})`),
            },
            {
              id: 'bank',
              label: tx(language, `Bank & QR Recon (${(state.bankReconEntries ?? []).length})`, `बैंक र QR मिलान (${(state.bankReconEntries ?? []).length})`),
            },
            {
              id: 'payments',
              label: tx(
                language,
                `Payments, PDC & Advances (${(state.pdcCheques ?? []).length + (state.advances ?? []).length})`,
                `भुक्तानी, PDC र पेस्की (${(state.pdcCheques ?? []).length + (state.advances ?? []).length})`
              ),
            },
          ]}
        />

        <div className="flex flex-wrap items-center gap-3">
          {onOpenGuide && (
            <HowItWorksLink topic="udharo" language={language} onOpenGuide={onOpenGuide} />
          )}

          {subTab === 'settlement' && (
            <Button
              size="sm"
              variant="secondary"
              onClick={() => setShowAging((v) => !v)}
            >
              <Clock className="w-3.5 h-3.5" aria-hidden="true" />
              {showAging
                ? tx(language, 'Hide 30/60/90 Aging', '३०/६०/९० म्याद लुकाउनुहोस्')
                : tx(language, 'Show 30/60/90 Aging', '३०/६०/९० म्याद हेर्नुहोस्')}
            </Button>
          )}

          {subTab === 'bank' ? (
            <Button
              size="sm"
              variant="primary"
              onClick={() => {
                setReconError('');
                setShowReconModal(true);
              }}
              className="whitespace-nowrap w-fit"
            >
              <Landmark className="w-3.5 h-3.5" aria-hidden="true" />
              {tx(language, 'Log QR / Bank Settlement', 'QR / बैंक मिलान दर्ता')}
            </Button>
          ) : (
            <>
              {onBulkImportParties && (
                <Button
                  size="sm"
                  variant="secondary"
                  onClick={() => setShowImportPartyCsv(true)}
                  className="whitespace-nowrap w-fit"
                >
                  <Upload className="w-3.5 h-3.5" aria-hidden="true" />
                  {tx(language, 'Import CSV', 'CSV आयात')}
                </Button>
              )}
              <Button
                size="sm"
                variant="primary"
                onClick={openAddParty}
                className="whitespace-nowrap w-fit"
              >
                <Plus className="w-3.5 h-3.5" aria-hidden="true" />
                {tx(language, 'Add Party', 'नयाँ असामी')}
              </Button>
            </>
          )}
        </div>
      </div>

      {/* Tab 1: Udharo Settlements & Aging */}
      {subTab === 'settlement' && (
        <>
          {showAging && (
            <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg overflow-hidden">
              <div className="px-5 py-3.5 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
                <div>
                  <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                    {tx(
                      language,
                      `Udharo Aging Schedule (FIFO as of ${formatBsDisplay(asOfBs, language)})`,
                      `उधारो म्याद तालिका (FIFO · ${formatBsDisplay(asOfBs, language)} सम्म)`
                    )}
                  </h2>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    {tx(
                      language,
                      'Groups unpaid UDHARO invoices & payable supplier bills into 0–30, 31–60, 61–90, and 90+ BS day buckets.',
                      'तिर्न/उठ्न बाँकी उधारो बिलहरूलाई ०–३०, ३१–६०, ६१–९० र ९०+ दिनमा वर्गीकरण गर्छ।'
                    )}
                  </p>
                </div>
              </div>
              <DataTable
                caption={tx(language, 'Udharo aging buckets', 'उधारो अवधि वर्गीकरण')}
                rows={agingFlatRows}
                rowKey={(row) => row.key}
                emptyTitle={tx(language, 'No outstanding udharo balances.', 'उधारो बाँकी छैन।')}
                columns={[
                  {
                    key: 'party',
                    header: tx(language, 'Party', 'असामी'),
                    primary: true,
                    cell: (row) => <span className="font-medium text-slate-900 dark:text-slate-100">{row.partyName}</span>,
                  },
                  {
                    key: 'side',
                    header: tx(language, 'Side', 'पक्ष'),
                    muted: true,
                    cell: (row) =>
                      row.side === 'RECEIVABLE' ? (
                        <span className="text-teal-800 dark:text-teal-400">{tx(language, 'Receivable', 'उठ्नुपर्ने')}</span>
                      ) : (
                        <span className="text-amber-800 dark:text-amber-400">{tx(language, 'Payable', 'तिर्नुपर्ने')}</span>
                      ),
                  },
                  {
                    key: 'd30',
                    header: tx(language, '0–30 Days', '०–३० दिन'),
                    align: 'right',
                    numeric: true,
                    cell: (row) => formatNpr(row.d30, false, language),
                  },
                  {
                    key: 'd60',
                    header: tx(language, '31–60 Days', '३१–६० दिन'),
                    align: 'right',
                    numeric: true,
                    cell: (row) => formatNpr(row.d60, false, language),
                  },
                  {
                    key: 'd90',
                    header: tx(language, '61–90 Days', '६१–९० दिन'),
                    align: 'right',
                    numeric: true,
                    hideOnMobile: true,
                    cell: (row) => formatNpr(row.d90, false, language),
                  },
                  {
                    key: 'd90Plus',
                    header: tx(language, '90+ Days', '९०+ दिन'),
                    align: 'right',
                    numeric: true,
                    cell: (row) => (
                      <span className={row.d90Plus > 0 ? 'text-rose-700 dark:text-rose-400 font-semibold' : ''}>
                        {formatNpr(row.d90Plus, false, language)}
                      </span>
                    ),
                  },
                  {
                    key: 'total',
                    header: tx(language, 'Total Due', 'जम्मा बाँकी'),
                    align: 'right',
                    numeric: true,
                    cell: (row) => <span className="font-semibold">{formatNpr(row.total, false, language)}</span>,
                  },
                ]}
              />
            </section>
          )}

          <section
            id="udharo-settlement-card"
            className={`bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg overflow-hidden ${focusTarget === 'udharo-settlement-card' ? 'kosh-focus-highlight' : ''}`}
          >
            {/* Compact Mobile Card View */}
            <div className="md:hidden divide-y divide-slate-100 dark:divide-slate-800">
              {partyBalances.map((row) => (
                <div key={row.party.id} className="p-4 space-y-2 text-xs">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <p className="font-semibold text-slate-900 dark:text-slate-100 truncate">{row.party.name}</p>
                      <p className="text-xs text-slate-500 dark:text-slate-400 font-mono">
                        PAN {row.party.panVatNo || tx(language, 'Unregistered', 'गैर-भ्याट')} · {row.party.role}
                      </p>
                    </div>
                    <span className="text-xs text-slate-500 dark:text-slate-400 whitespace-nowrap">
                      {formatBsDisplay(row.lastActivityBs, language)}
                    </span>
                  </div>
                  <div className="grid grid-cols-2 gap-2 pt-1">
                    <div>
                      <span className="text-xs text-slate-500 dark:text-slate-400 block">{tx(language, 'To Receive (Udharo)', 'उठ्नुपर्ने (उधारो)')}</span>
                      <span className="font-mono tabular-nums font-semibold text-slate-900 dark:text-slate-100">
                        {row.receivableBalance > 0 ? formatNpr(row.receivableBalance, false, language) : '-'}
                      </span>
                    </div>
                    <div className="text-right">
                      <span className="text-xs text-slate-500 dark:text-slate-400 block">{tx(language, 'To Pay (Supplier)', 'तिर्नुपर्ने (आपूर्तिकर्ता)')}</span>
                      <span className="font-mono tabular-nums font-semibold text-slate-900 dark:text-slate-100">
                        {row.payableBalance > 0 ? formatNpr(row.payableBalance, false, language) : '-'}
                      </span>
                    </div>
                  </div>
                  <div className="flex flex-wrap justify-end gap-2 pt-1">
                    <Button
                      size="xs"
                      variant="secondary"
                      onClick={() => setStatementParty(row.party)}
                    >
                      <FileText className="w-3 h-3" aria-hidden="true" />
                      {tx(language, 'Statement', 'खाता')}
                    </Button>
                    {row.receivableBalance > 0 && (
                      <Button
                        size="xs"
                        variant="secondary"
                        onClick={() => handleCopyReminder(row)}
                      >
                        {copiedPartyId === row.party.id ? (
                          <Check className="w-3 h-3 text-teal-700" aria-hidden="true" />
                        ) : (
                          <Copy className="w-3 h-3" aria-hidden="true" />
                        )}
                        {copiedPartyId === row.party.id
                          ? tx(language, 'Copied', 'कपी भयो')
                          : tx(language, 'Remind', 'सन्देश')}
                      </Button>
                    )}
                    {(row.party.role === 'CUSTOMER' || row.party.role === 'BOTH') && (
                      <Button
                        size="xs"
                        variant="subtle"
                        onClick={() => handleOpenSettle(row, 'RECEIPT_FROM_CUSTOMER')}
                      >
                        <ArrowDownLeft className="w-3 h-3" aria-hidden="true" />
                        {tx(language, 'Collect', 'असुली')}
                      </Button>
                    )}
                    {(row.party.role === 'SUPPLIER' || row.party.role === 'BOTH') && (
                      <Button
                        size="xs"
                        variant="secondary"
                        onClick={() => handleOpenSettle(row, 'PAYMENT_TO_SUPPLIER')}
                      >
                        <ArrowUpRight className="w-3 h-3" aria-hidden="true" />
                        {tx(language, 'Pay', 'भुक्तानी')}
                      </Button>
                    )}
                  </div>
                </div>
              ))}
            </div>

            {/* Desktop Table */}
            <div className="hidden md:block">
              <DataTable
                caption={tx(language, 'Party udharo balances', 'असामी उधारो मौज्दात')}
                rows={partyBalances}
                rowKey={(row) => row.party.id}
                emptyTitle={tx(language, 'No parties registered yet.', 'कुनै असामी दर्ता छैन।')}
                columns={[
                  {
                    key: 'party',
                    header: tx(language, 'Party Name', 'असामीको नाम'),
                    primary: true,
                    cell: (row) => (
                      <div>
                        <div className="font-medium text-slate-900 dark:text-slate-100">{row.party.name}</div>
                        <div className="text-xs text-slate-500 dark:text-slate-400">
                          {row.party.address} · {row.party.phone}
                        </div>
                      </div>
                    ),
                  },
                  {
                    key: 'pan',
                    header: tx(language, 'PAN / Credit Limit', 'PAN / उधारो सीमा'),
                    cell: (row) => {
                      const overLimit =
                        row.party.creditLimitNpr > 0 && row.receivableBalance > row.party.creditLimitNpr;
                      return (
                        <div className="text-slate-600 dark:text-slate-300 font-mono">
                          <div>{row.party.panVatNo || tx(language, 'Unregistered', 'गैर-भ्याट')} · {row.party.role}</div>
                          {row.party.creditLimitNpr > 0 ? (
                            <div className={`text-xs ${overLimit ? 'text-rose-700 dark:text-rose-400 font-medium' : 'text-slate-500 dark:text-slate-400'}`}>
                              {tx(language, 'Limit', 'सीमा')} {formatNpr(row.party.creditLimitNpr, false, language)}{' '}
                              {overLimit ? tx(language, '(Over)', '(नाघेको)') : ''}
                            </div>
                          ) : null}
                        </div>
                      );
                    },
                  },
                  {
                    key: 'last',
                    header: tx(language, 'Last Activity (BS)', 'पछिल्लो कारोबार'),
                    muted: true,
                    cell: (row) => <span className="whitespace-nowrap">{formatBsDisplay(row.lastActivityBs, language)}</span>,
                  },
                  {
                    key: 'receivable',
                    header: tx(language, 'To Receive (Udharo)', 'उठ्नुपर्ने (उधारो)'),
                    align: 'right',
                    numeric: true,
                    cell: (row) => (
                      <span className="font-medium text-slate-900 dark:text-slate-100 whitespace-nowrap">
                        {row.receivableBalance > 0 ? formatNpr(row.receivableBalance, false, language) : '-'}
                      </span>
                    ),
                  },
                  {
                    key: 'payable',
                    header: tx(language, 'To Pay (Supplier)', 'तिर्नुपर्ने (आपूर्तिकर्ता)'),
                    align: 'right',
                    numeric: true,
                    cell: (row) => (
                      <span className="font-medium text-slate-900 dark:text-slate-100 whitespace-nowrap">
                        {row.payableBalance > 0 ? formatNpr(row.payableBalance, false, language) : '-'}
                      </span>
                    ),
                  },
                  {
                    key: 'actions',
                    header: tx(language, 'Actions', 'कार्यहरू'),
                    align: 'right',
                    cell: (row) => (
                      <div className="inline-flex items-center gap-2 whitespace-nowrap">
                        <Button
                          size="xs"
                          variant="secondary"
                          onClick={() => setStatementParty(row.party)}
                        >
                          <FileText className="w-3.5 h-3.5" aria-hidden="true" />
                          {tx(language, 'Khata', 'खाता')}
                        </Button>
                        {row.receivableBalance > 0 ? (
                          <>
                            <Button
                              size="xs"
                              variant="secondary"
                              onClick={() => handleCopyReminder(row)}
                              title={tx(language, 'Copy SMS/WhatsApp payment reminder', 'उधारो रिमाइन्डर कपी गर्नुहोस्')}
                            >
                              {copiedPartyId === row.party.id ? (
                                <Check className="w-3.5 h-3.5 text-teal-700" aria-hidden="true" />
                              ) : (
                                <Copy className="w-3.5 h-3.5" aria-hidden="true" />
                              )}
                              {copiedPartyId === row.party.id
                                ? tx(language, 'Copied', 'कपी भयो')
                                : tx(language, 'Remind', 'सन्देश')}
                            </Button>
                            {normalizeNepalPhoneForShare(row.party.phone) ? (
                              <a
                                href={buildWhatsAppHref(
                                  row.party.phone,
                                  buildUdharoReminderMessage(
                                    state,
                                    row.party,
                                    row.receivableBalance,
                                    language
                                  )
                                )}
                                target="_blank"
                                rel="noopener noreferrer"
                                title={tx(language, 'Send Udharo reminder on WhatsApp', 'WhatsApp मा उधारो रिमाइन्डर पठाउनुहोस्')}
                                aria-label={tx(language, `WhatsApp reminder to ${row.party.name}`, `${row.party.name} लाई WhatsApp सन्देश`)}
                                className="inline-flex items-center justify-center min-h-7 px-2 py-1 text-xs font-medium text-emerald-800 dark:text-emerald-300 bg-white dark:bg-slate-900 border border-emerald-200 dark:border-emerald-800/60 rounded-md hover:bg-emerald-50 dark:hover:bg-emerald-950/40 transition-colors duration-(--duration-fast)"
                              >
                                <MessageCircle className="w-3.5 h-3.5" aria-hidden="true" />
                              </a>
                            ) : null}
                          </>
                        ) : null}
                        {row.party.role === 'CUSTOMER' || row.party.role === 'BOTH' ? (
                          <Button
                            size="xs"
                            variant="subtle"
                            onClick={() => handleOpenSettle(row, 'RECEIPT_FROM_CUSTOMER')}
                          >
                            <ArrowDownLeft className="w-3.5 h-3.5" aria-hidden="true" />
                            {tx(language, 'Collect', 'असुली')}
                          </Button>
                        ) : null}
                        {row.party.role === 'SUPPLIER' || row.party.role === 'BOTH' ? (
                          <Button
                            size="xs"
                            variant="secondary"
                            onClick={() => handleOpenSettle(row, 'PAYMENT_TO_SUPPLIER')}
                          >
                            <ArrowUpRight className="w-3.5 h-3.5" aria-hidden="true" />
                            {tx(language, 'Pay', 'भुक्तानी')}
                          </Button>
                        ) : null}
                      </div>
                    ),
                  },
                ]}
              />
            </div>
          </section>

          {state.udharoSettlements.length > 0 && (
            <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg overflow-hidden">
              <div className="px-5 py-3.5 border-b border-slate-200 dark:border-slate-800">
                <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                  {tx(language, 'Recent Udharo Settlements', 'हालैका उधारो भुक्तानी र असुली')}
                </h3>
              </div>
              <div className="p-3 md:p-0">
                <DataTable
                  caption={tx(language, 'Recent Udharo Settlements', 'हालैका उधारो भुक्तानी र असुली')}
                  rows={state.udharoSettlements}
                  rowKey={(s) => s.id}
                  columns={[
                    {
                      key: 'receiptNo',
                      header: tx(language, 'Receipt No', 'रसिद नं.'),
                      primary: true,
                      cell: (s) => <span className="font-mono font-medium text-slate-900 dark:text-slate-100">{s.receiptNo}</span>,
                    },
                    {
                      key: 'date',
                      header: tx(language, 'Date (BS)', 'मिति (बि.सं.)'),
                      muted: true,
                      cell: (s) => formatBsDisplay(s.dateBs, language),
                    },
                    {
                      key: 'party',
                      header: tx(language, 'Party', 'असामी'),
                      cell: (s) => <span className="text-slate-800 dark:text-slate-200">{s.partyName}</span>,
                    },
                    {
                      key: 'method',
                      header: tx(language, 'Method & Note', 'माध्यम र कैफियत'),
                      muted: true,
                      cell: (s) => `${s.method.replace('_', ' ')} · ${s.referenceNote}`,
                    },
                    {
                      key: 'amount',
                      header: tx(language, 'Amount (NPR)', 'रकम (रु)'),
                      align: 'right',
                      numeric: true,
                      cell: (s) => <span className="font-medium text-slate-900 dark:text-slate-100">{formatNpr(s.amount, false, language)}</span>,
                    },
                  ]}
                />
              </div>
            </section>
          )}
        </>
      )}

      {/* Tab 2: Party Directory, Credit Limits & Statements */}
      {subTab === 'parties' && (
        <section
          id="party-directory-card"
          className={`bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg overflow-hidden ${focusTarget === 'party-directory-card' ? 'kosh-focus-highlight' : ''}`}
        >
          <div className="px-5 py-3.5 border-b border-slate-200 dark:border-slate-800">
            <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              {tx(language, 'Party Master Directory (PAN/VAT, Credit Limits & Statements)', 'असामी निर्देशिका (PAN/VAT, उधारो सीमा र खाता विवरण)')}
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              {tx(
                language,
                'Edit customer/supplier details, set Udharo credit limits, or generate a full running Party Statement.',
                'ग्राहक वा आपूर्तिकर्ताको विवरण अद्यावधिक गर्नुहोस्, उधारो सीमा तोक्नुहोस्, वा पूरा खाता निकाल्नुहोस्।'
              )}
            </p>
          </div>
          <div className="p-3 md:p-0">
            <DataTable
              caption={tx(language, 'Party master directory', 'असामी निर्देशिका')}
              rows={state.parties}
              rowKey={(p) => p.id}
              columns={[
                {
                  key: 'name',
                  header: tx(language, 'Party Name', 'असामीको नाम'),
                  primary: true,
                  cell: (p) => <span className="font-medium text-slate-900 dark:text-slate-100">{p.name}</span>,
                },
                {
                  key: 'pan',
                  header: 'PAN/VAT',
                  cell: (p) => (
                    <span className="font-mono text-slate-700 dark:text-slate-300">
                      {p.panVatNo || tx(language, 'Unregistered', 'दर्ता नभएको')}
                    </span>
                  ),
                },
                {
                  key: 'role',
                  header: tx(language, 'Role / Tier', 'भूमिका / दर'),
                  muted: true,
                  cell: (p) => (
                    <span>
                      {p.role}
                      {p.priceTier && p.priceTier !== 'RETAIL' ? ` · ${p.priceTier}` : ''}
                    </span>
                  ),
                },
                {
                  key: 'contact',
                  header: tx(language, 'Contact', 'सम्पर्क'),
                  muted: true,
                  cell: (p) => `${p.address} · ${p.phone}`,
                },
                {
                  key: 'limit',
                  header: tx(language, 'Credit Limit', 'उधारो सीमा'),
                  align: 'right',
                  numeric: true,
                  cell: (p) => (
                    <span className="text-slate-900 dark:text-slate-100">
                      {p.creditLimitNpr > 0 ? formatNpr(p.creditLimitNpr, false, language) : tx(language, 'Unlimited', 'असीमित')}
                    </span>
                  ),
                },
                {
                  key: 'actions',
                  header: tx(language, 'Actions', 'कार्यहरू'),
                  align: 'right',
                  cell: (p) => (
                    <div className="inline-flex items-center gap-2 whitespace-nowrap">
                      {onUpdateParty ? (
                        <Button
                          size="xs"
                          variant="secondary"
                          onClick={() => openEditParty(p)}
                        >
                          <Pencil className="w-3.5 h-3.5" aria-hidden="true" />
                          {tx(language, 'Edit', 'सम्पादन')}
                        </Button>
                      ) : null}
                      <Button
                        size="xs"
                        variant="subtle"
                        onClick={() => setStatementParty(p)}
                      >
                        <FileText className="w-3.5 h-3.5" aria-hidden="true" />
                        {tx(language, 'Statement', 'खाता')}
                      </Button>
                    </div>
                  ),
                },
              ]}
            />
          </div>
        </section>
      )}

      {/* Tab 4: Payments, PDC Cheques, Advances & Merchant QR Vault */}
      {/* Tab 4: Payments, PDC Cheques, Advances & Merchant QR Vault */}
      {subTab === 'payments' &&
        onRecordPdc &&
        onDepositPdc &&
        onClearPdc &&
        onBouncePdc &&
        onRecordAdvance &&
        onApplyAdvance &&
        onSaveMerchantQr && (
          <Suspense fallback={<Skeleton className="h-64 w-full" />}>
            <PaymentsToolsPanel
              state={state}
              language={language}
              onRecordPdc={onRecordPdc}
              onDepositPdc={onDepositPdc}
              onClearPdc={onClearPdc}
              onBouncePdc={onBouncePdc}
              onRecordAdvance={onRecordAdvance}
              onApplyAdvance={onApplyAdvance}
              onSaveMerchantQr={onSaveMerchantQr}
              onSaveMerchantEmvCo={onSaveMerchantEmvCo}
            />
          </Suspense>
        )}

      {/* Tab 3: Bank & QR Recon */}
      {subTab === 'bank' && (
        <Suspense fallback={<Skeleton className="h-64 w-full" />}>
          <BankQrReconSection
            state={state}
            language={language}
            focusTarget={focusTarget}
            reconTotals={reconTotals}
            onBatchBankRecon={onBatchBankRecon}
            onReconcileCashDrawer={onReconcileCashDrawer}
            showCashDrawer={showCashDrawer}
            setShowCashDrawer={setShowCashDrawer}
            glCashInHand={glCashInHand}
            cashReconError={cashReconError}
            setCashReconError={setCashReconError}
            noteCounts={noteCounts}
            setNoteCounts={setNoteCounts}
            coinsAmount={coinsAmount}
            setCoinsAmount={setCoinsAmount}
            physicalCashCount={physicalCashCount}
            cashVariance={cashVariance}
            cashDepositAmt={cashDepositAmt}
            setCashDepositAmt={setCashDepositAmt}
            cashReconNote={cashReconNote}
            setCashReconNote={setCashReconNote}
            onSubmitCashRecon={handleSubmitCashRecon}
          />
        </Suspense>
      )}

      {/* Settle Modal */}
      <Modal
        open={!!settleTarget}
        onClose={() => setSettleTarget(null)}
        labelledBy="settle-modal-title"
        title={
          settleDirection === 'RECEIPT_FROM_CUSTOMER'
            ? tx(language, 'Collect Udharo Payment', 'उधारो रकम असुली')
            : tx(language, 'Pay Supplier Balance', 'आपूर्तिकर्तालाई भुक्तानी')
        }
      >
        <p className="text-xs text-slate-600 dark:text-slate-400">
          {tx(language, 'Party:', 'असामी:')} {settleTarget?.party.name}
        </p>
        {settleError && (
          <div className="p-2.5 text-xs text-rose-800 dark:text-rose-200 bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800/60 rounded">
            {settleError}
          </div>
        )}
        <form onSubmit={handleConfirmSettle} className="space-y-4">
              <div>
                <label htmlFor="settle-amt" className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                  {tx(language, 'Amount (NPR)', 'रकम (रू)')}
                </label>
                <input
                  id="settle-amt"
                  type="number"
                  step="0.01"
                  value={settleAmount}
                  onChange={(e) => setSettleAmount(e.target.value)}
                  className="w-full px-3 py-2 text-xs bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 border border-slate-300 dark:border-slate-700 rounded-md font-mono"
                />
              </div>
              <div>
                <label htmlFor="settle-method" className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                  {tx(language, 'Payment Method', 'भुक्तानी माध्यम')}
                </label>
                <select
                  id="settle-method"
                  value={settleMethod}
                  onChange={(e) =>
                    setSettleMethod(e.target.value as UdharoSettlement['method'])
                  }
                  className="w-full px-3 py-2 text-xs bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 border border-slate-300 dark:border-slate-700 rounded-md"
                >
                  <option value="BANK_QR">{tx(language, 'QR / Wallet / Bank Transfer', 'QR / वालेट / बैंक ट्रान्सफर')}</option>
                  <option value="CASH">{tx(language, 'Cash', 'नगद')}</option>
                  <option value="CHEQUE">{tx(language, 'Cheque', 'चेक')}</option>
                </select>
              </div>
              {settleMethod === 'BANK_QR' && (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label htmlFor="settle-channel" className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                      {tx(language, 'Nepal Payment Channel', 'भुक्तानी च्यानल')}
                    </label>
                    <select
                      id="settle-channel"
                      value={settleChannel}
                      onChange={(e) => setSettleChannel(e.target.value as PaymentChannel)}
                      className="w-full px-3 py-2 text-xs bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 border border-slate-300 dark:border-slate-700 rounded-md"
                    >
                      {PAYMENT_CHANNELS.filter((c) => c.settlementAccountCode === '1020').map((c) => (
                        <option key={c.code} value={c.code}>
                          {language === 'ne' ? c.labelNe : c.labelEn}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label htmlFor="settle-ref-id" className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                      {tx(language, 'PRN / Txn ID (Optional)', 'PRN / कारोबार नं. (ऐच्छिक)')}
                    </label>
                    <input
                      id="settle-ref-id"
                      type="text"
                      value={settleRefId}
                      onChange={(e) => setSettleRefId(e.target.value)}
                      placeholder="e.g. FP-830912-04"
                      className="w-full px-3 py-2 text-xs bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 border border-slate-300 dark:border-slate-700 rounded-md font-mono"
                    />
                  </div>
                </div>
              )}
              <div>
                <label htmlFor="settle-note" className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                  {tx(language, 'Reference Note', 'कैफियत / सन्दर्भ')}
                </label>
                <input
                  id="settle-note"
                  type="text"
                  value={settleNote}
                  onChange={(e) => setSettleNote(e.target.value)}
                  placeholder={tx(language, 'e.g. Partial settlement via eSewa/QR', 'उदा. इसेवा/QR मार्फत आंशिक भुक्तानी')}
                  className="w-full px-3 py-2 text-xs bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 border border-slate-300 dark:border-slate-700 rounded-md"
                />
              </div>
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setSettleTarget(null)}
                  className="px-4 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-md hover:bg-slate-50 dark:hover:bg-slate-700"
                >
                  {tx(language, 'Cancel', 'रद्द')}
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 text-xs font-medium text-white bg-teal-700 rounded-md hover:bg-teal-800"
                >
                  {tx(language, 'Post Settlement', 'भुक्तानी प्रविष्ट गर्नुहोस्')}
                </button>
              </div>
            </form>
      </Modal>

      {/* Add / Edit Party Modal */}
      <Modal
        open={showPartyModal}
        onClose={() => setShowPartyModal(false)}
        labelledBy="add-party-title"
        title={
          editingParty
            ? tx(language, `Edit Party: ${editingParty.name}`, `असामी सम्पादन: ${editingParty.name}`)
            : tx(language, 'Add Customer or Supplier', 'नयाँ ग्राहक वा आपूर्तिकर्ता थप्नुहोस्')
        }
      >
        {partyError && (
          <div className="p-2.5 text-xs text-rose-800 dark:text-rose-200 bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800/60 rounded">
            {partyError}
          </div>
        )}
        <form onSubmit={handleSaveParty} className="space-y-3">
              <div>
                <label htmlFor="party-name" className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                  {tx(language, 'Business / Person Name', 'व्यवसाय वा व्यक्तिको नाम')}
                </label>
                <input
                  id="party-name"
                  type="text"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="e.g. Lumbini Hardware Suppliers"
                  className="w-full px-3 py-2 text-xs bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 border border-slate-300 dark:border-slate-700 rounded-md"
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label htmlFor="party-pan" className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                    {tx(language, '9-Digit PAN / VAT (Optional)', '९-अङ्के PAN / VAT (ऐच्छिक)')}
                  </label>
                  <input
                    id="party-pan"
                    type="text"
                    maxLength={9}
                    value={panVatNo}
                    onChange={(e) => setPanVatNo(e.target.value)}
                    placeholder="601234567"
                    className="w-full px-3 py-2 text-xs bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 border border-slate-300 dark:border-slate-700 rounded-md font-mono"
                  />
                </div>
                <div>
                  <label htmlFor="party-role" className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                    {tx(language, 'Account Role', 'खाताको प्रकार')}
                  </label>
                  <select
                    id="party-role"
                    value={role}
                    onChange={(e) => setRole(e.target.value as Party['role'])}
                    className="w-full px-3 py-2 text-xs bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 border border-slate-300 dark:border-slate-700 rounded-md"
                  >
                    <option value="CUSTOMER">{tx(language, 'Customer', 'ग्राहक')}</option>
                    <option value="SUPPLIER">{tx(language, 'Supplier', 'आपूर्तिकर्ता')}</option>
                    <option value="BOTH">{tx(language, 'Both', 'दुवै')}</option>
                  </select>
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label htmlFor="party-phone" className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                    {tx(language, 'Phone', 'फोन नम्बर')}
                  </label>
                  <input
                    id="party-phone"
                    type="text"
                    value={phone}
                    onChange={(e) => setPhone(e.target.value)}
                    placeholder="98XXXXXXXX"
                    className="w-full px-3 py-2 text-xs bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 border border-slate-300 dark:border-slate-700 rounded-md font-mono"
                  />
                </div>
                <div>
                  <label htmlFor="party-limit" className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                    {tx(language, 'Credit Limit (NPR, 0 = Unlimited)', 'उधारो सीमा (रू, ० = असीमित)')}
                  </label>
                  <input
                    id="party-limit"
                    type="number"
                    min="0"
                    step="1000"
                    value={creditLimitNpr}
                    onChange={(e) => setCreditLimitNpr(e.target.value)}
                    className="w-full px-3 py-2 text-xs bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 border border-slate-300 dark:border-slate-700 rounded-md font-mono"
                  />
                </div>
              </div>
              <div>
                <label htmlFor="party-addr" className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                  {tx(language, 'Address', 'ठेगाना')}
                </label>
                <input
                  id="party-addr"
                  type="text"
                  value={address}
                  onChange={(e) => setAddress(e.target.value)}
                  placeholder={tx(language, 'City / District', 'शहर / जिल्ला')}
                  className="w-full px-3 py-2 text-xs bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 border border-slate-300 dark:border-slate-700 rounded-md"
                />
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                <div>
                  <label htmlFor="party-tier" className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                    {tx(language, 'Price Tier', 'मूल्य श्रेणी')}
                  </label>
                  <select
                    id="party-tier"
                    value={priceTier}
                    onChange={(e) => setPriceTier(e.target.value as PriceTier)}
                    className="w-full px-2.5 py-2 text-xs bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 border border-slate-300 dark:border-slate-700 rounded-md"
                  >
                    {PRICE_TIER_OPTIONS.map((opt) => (
                      <option key={opt.value} value={opt.value}>
                        {language === 'ne' ? opt.labelNe : opt.labelEn}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label htmlFor="party-salesman" className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                    {tx(language, 'Salesman', 'बिक्रीकर्ता')}
                  </label>
                  <input
                    id="party-salesman"
                    type="text"
                    value={partySalesman}
                    onChange={(e) => setPartySalesman(e.target.value)}
                    placeholder={tx(language, 'Optional', 'ऐच्छिक')}
                    className="w-full px-2.5 py-2 text-xs bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 border border-slate-300 dark:border-slate-700 rounded-md"
                  />
                </div>
                <div>
                  <label htmlFor="party-area" className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                    {tx(language, 'Area / Route', 'क्षेत्र / रुट')}
                  </label>
                  <input
                    id="party-area"
                    type="text"
                    value={partyArea}
                    onChange={(e) => setPartyArea(e.target.value)}
                    placeholder={tx(language, 'Optional', 'ऐच्छिक')}
                    className="w-full px-2.5 py-2 text-xs bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 border border-slate-300 dark:border-slate-700 rounded-md"
                  />
                </div>
              </div>
              {customPartyFieldsDef.length > 0 && (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  {customPartyFieldsDef.map((cf) => (
                    <div key={cf.id}>
                      <label htmlFor={`party-cf-${cf.id}`} className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                        {language === 'ne' && cf.labelNe ? cf.labelNe : cf.label}
                      </label>
                      <input
                        id={`party-cf-${cf.id}`}
                        type="text"
                        value={partyCustomFields[cf.id] ?? ''}
                        onChange={(e) =>
                          setPartyCustomFields({ ...partyCustomFields, [cf.id]: e.target.value })
                        }
                        placeholder={cf.placeholder ?? ''}
                        className="w-full px-2.5 py-2 text-xs bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 border border-slate-300 dark:border-slate-700 rounded-md"
                      />
                    </div>
                  ))}
                </div>
              )}
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setShowPartyModal(false)}
                  className="px-4 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-md hover:bg-slate-50 dark:hover:bg-slate-700"
                >
                  {tx(language, 'Cancel', 'रद्द')}
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 text-xs font-medium text-white bg-teal-700 rounded-md hover:bg-teal-800"
                >
                  {editingParty ? tx(language, 'Save Changes', 'परिवर्तन सुरक्षित गर्नुहोस्') : tx(language, 'Save Party', 'असामी सुरक्षित गर्नुहोस्')}
                </button>
              </div>
            </form>
      </Modal>

      {/* Bulk CSV Import Modal for Party Contacts */}
      {onBulkImportParties && showImportPartyCsv && (
        <Suspense fallback={null}>
          <CsvImportModal
            isOpen={showImportPartyCsv}
            onClose={() => setShowImportPartyCsv(false)}
            language={language}
            titleEn="Bulk Import Party Contacts via CSV"
            titleNe="CSV बाट एकमुष्ट असामी (ग्राहक/आपूर्तिकर्ता) आयात गर्नुहोस्"
            descriptionEn="Import customers and suppliers in bulk. Validates 9-digit Nepal PAN/VAT and skips duplicates safely."
            descriptionNe="ग्राहक र आपूर्तिकर्ता एकैपटक आयात गर्नुहोस्। ९-अङ्के PAN/VAT जाँच गरी दोहोरिएका नाम स्वतः छोड्छ।"
            sampleCsv={SAMPLE_PARTY_CSV}
            sampleFilename="kosh-sample-parties.csv"
            onImportCsv={onBulkImportParties}
          />
        </Suspense>
      )}

      {/* Printable Party Statement & Balance Confirmation Modal */}
      {statementParty && (
        <Suspense fallback={null}>
          <PartyStatementModal
            party={statementParty}
            state={state}
            language={language}
            onClose={() => setStatementParty(null)}
          />
        </Suspense>
      )}

      {/* Bank & QR Recon Modal */}
      <Modal
        open={showReconModal}
        onClose={() => setShowReconModal(false)}
        labelledBy="recon-modal-title"
        title={tx(language, 'Log Bank / QR Settlement', 'बैंक / QR राफसाफ दर्ता')}
      >
        <p className="text-xs text-slate-600 dark:text-slate-400">
          {tx(
            language,
            'Records gateway settlement and posts any MDR fee cleanly (Dr 5080 / Cr 1020) so your bank book matches statement net credits.',
            'बैंक/गेटवे राफसाफ र शुल्क (Dr 5080 / Cr 1020) दर्ता गरी बैंक खाता र स्टेटमेन्ट मिलाउँछ।'
          )}
        </p>
        {reconError && (
          <div className="p-2.5 text-xs text-rose-800 dark:text-rose-200 bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800/60 rounded">
            {reconError}
          </div>
        )}
            <form onSubmit={handleConfirmRecon} className="space-y-3 text-xs">
              <div>
                <label htmlFor="recon-link" className="block font-medium text-slate-700 dark:text-slate-300 mb-1">
                  {tx(language, 'Link to Unmatched Bill / Udharo QR Receipt (Optional)', 'मिलान नभएको बिल / QR रसिद लिङ्क (ऐच्छिक)')}
                </label>
                <select
                  id="recon-link"
                  value={reconLinkedDoc}
                  onChange={(e) => {
                    const val = e.target.value;
                    setReconLinkedDoc(val);
                    const match = unmatchedBankQrDocs.find((d) => d.docNo === val);
                    if (match) {
                      setReconGross(String(match.amount));
                    }
                  }}
                  className="w-full px-3 py-2 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 border border-slate-300 dark:border-slate-700 rounded-md"
                >
                  <option value="">{tx(language, 'General Batch / No Specific Document', 'सामान्य ब्याच / विशेष बिल छैन')}</option>
                  {unmatchedBankQrDocs.map((d) => (
                    <option key={d.docNo} value={d.docNo}>
                      {d.label}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label htmlFor="recon-channel" className="block font-medium text-slate-700 dark:text-slate-300 mb-1">
                  {tx(language, 'Settlement Channel', 'भुक्तानी माध्यम')}
                </label>
                <select
                  id="recon-channel"
                  value={reconChannel}
                  onChange={(e) =>
                    setReconChannel(e.target.value as BankReconEntry['channel'])
                  }
                  className="w-full px-3 py-2 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 border border-slate-300 dark:border-slate-700 rounded-md"
                >
                  <option value="FONEPAY_QR">Fonepay QR</option>
                  <option value="ESEWA">eSewa Merchant</option>
                  <option value="KHALTI">Khalti Merchant</option>
                  <option value="IME_PAY">IME Pay</option>
                  <option value="CONNECTIPS">connectIPS</option>
                  <option value="CARD_POS">Card / POS Terminal</option>
                  <option value="BANK_TRANSFER">Bank Transfer / IPS</option>
                  <option value="BANK_DEPOSIT">{tx(language, 'Bank Deposit / Cheque Clearing', 'बैंक जम्मा / चेक क्लियरिङ')}</option>
                </select>
              </div>
              <div>
                <label htmlFor="recon-ref" className="block font-medium text-slate-700 dark:text-slate-300 mb-1">
                  {tx(language, 'Statement Reference ID', 'स्टेटमेन्ट सन्दर्भ नं.')}
                </label>
                <input
                  id="recon-ref"
                  type="text"
                  value={reconRef}
                  onChange={(e) => setReconRef(e.target.value)}
                  placeholder="FP-830902-119"
                  className="w-full px-3 py-2 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 border border-slate-300 dark:border-slate-700 rounded-md font-mono"
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label htmlFor="recon-gross" className="block font-medium text-slate-700 dark:text-slate-300 mb-1">
                    {tx(language, 'Gross Settlement (NPR)', 'कुल राफसाफ (रू)')}
                  </label>
                  <input
                    id="recon-gross"
                    type="number"
                    step="0.01"
                    value={reconGross}
                    onChange={(e) => setReconGross(e.target.value)}
                    className="w-full px-3 py-2 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 border border-slate-300 dark:border-slate-700 rounded-md font-mono"
                  />
                </div>
                <div>
                  <label htmlFor="recon-mdr" className="block font-medium text-slate-700 dark:text-slate-300 mb-1">
                    {tx(language, 'MDR / Gateway Fee', 'गेटवे शुल्क (MDR)')}
                  </label>
                  <input
                    id="recon-mdr"
                    type="number"
                    step="0.01"
                    value={reconMdr}
                    onChange={(e) => setReconMdr(e.target.value)}
                    className="w-full px-3 py-2 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 border border-slate-300 dark:border-slate-700 rounded-md font-mono"
                  />
                </div>
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setShowReconModal(false)}
                  className="px-4 py-2 font-medium text-slate-700 dark:text-slate-200 bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-md hover:bg-slate-50 dark:hover:bg-slate-700"
                >
                  {tx(language, 'Cancel', 'रद्द')}
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 font-medium text-white bg-teal-700 rounded-md hover:bg-teal-800"
                >
                  {tx(language, 'Reconcile Entry', 'मिलान प्रविष्ट गर्नुहोस्')}
                </button>
              </div>
            </form>
      </Modal>
    </div>
  );
};
