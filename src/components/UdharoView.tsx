import React, { useEffect, useMemo, useState } from 'react';
import {
  Plus,
  ArrowDownLeft,
  ArrowUpRight,
  Landmark,
  X,
  FileText,
  Pencil,
  Clock,
  Printer,
  Copy,
  Check,
  Banknote,
  ChevronDown,
  ChevronUp,
} from 'lucide-react';
import { adToBs, formatBsDisplay, formatNpr } from '../core/bikramSambat';
import {
  computeAccountLedger,
  computePartyStatement,
  computeUdharoAging,
  PartyUdharoBalance,
} from '../core/doubleEntry';
import { GuideTopicId } from '../core/navigation';
import {
  BankReconEntry,
  KoshLedgerState,
  Language,
  Party,
  UdharoSettlement,
} from '../core/types';
import { HowItWorksLink } from './HowItWorksLink';

interface UdharoViewProps {
  state: KoshLedgerState;
  partyBalances: PartyUdharoBalance[];
  language?: Language;
  requestedSubTab?: string;
  focusTarget?: string;
  onOpenGuide?: (topic: GuideTopicId) => void;
  onAddParty: (party: Omit<Party, 'id'>) => void;
  onUpdateParty?: (partyId: string, updates: Partial<Omit<Party, 'id'>>) => void;
  onSettleUdharo: (input: {
    dateAd: string;
    partyId: string;
    direction: UdharoSettlement['direction'];
    amount: number;
    method: UdharoSettlement['method'];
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
  onReconcileCashDrawer?: (input: {
    dateAd: string;
    physicalCashCount: number;
    depositToBankAmount?: number;
    note?: string;
  }) => void;
}

type UdharoSubTab = 'settlement' | 'parties' | 'bank';

function mapUdharoSubTab(req?: string): UdharoSubTab {
  if (req === 'parties') return 'parties';
  if (req === 'bank' || req === 'recon') return 'bank';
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
  onSettleUdharo,
  onRecordBankRecon,
  onReconcileCashDrawer,
}) => {
  const [subTab, setSubTab] = useState<UdharoSubTab>(mapUdharoSubTab(requestedSubTab));
  useEffect(() => {
    if (requestedSubTab) {
      setSubTab(mapUdharoSubTab(requestedSubTab));
    }
  }, [requestedSubTab]);

  const [showAging, setShowAging] = useState(false);
  const [copiedPartyId, setCopiedPartyId] = useState<string | null>(null);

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
  const [partyError, setPartyError] = useState('');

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
        label: `${i.billNo} · ${i.customerName} (${formatNpr(i.totalAmount)})`,
        amount: i.totalAmount,
      }));
    const settleDocs = state.udharoSettlements
      .filter((s) => s.method === 'BANK_QR' && !alreadyLinked.has(s.receiptNo))
      .map((s) => ({
        docNo: s.receiptNo,
        label: `${s.receiptNo} · ${s.partyName} (${formatNpr(s.amount)})`,
        amount: s.amount,
      }));
    return [...invDocs, ...settleDocs];
  }, [state.invoices, state.udharoSettlements, state.bankReconEntries]);

  const statementRows = useMemo(() => {
    if (!statementParty) return [];
    return computePartyStatement(statementParty.id, state);
  }, [statementParty, state]);

  const glCashInHand = useMemo(
    () => computeAccountLedger('1010', state.accounts, state.journalEntries).closingBalance,
    [state.accounts, state.journalEntries]
  );

  const physicalCashCount = useMemo(() => {
    const notesSum = [1000, 500, 100, 50, 20, 10, 5].reduce((sum, denom) => {
      const qty = Math.max(0, Number(noteCounts[denom]) || 0);
      return sum + denom * qty;
    }, 0);
    const coins = Math.max(0, Number(coinsAmount) || 0);
    return Math.round((notesSum + coins) * 100) / 100;
  }, [noteCounts, coinsAmount]);

  const cashVariance = Math.round((physicalCashCount - glCashInHand) * 100) / 100;

  const handleCopyReminder = async (row: PartyUdharoBalance) => {
    const formattedAmt = formatNpr(row.receivableBalance);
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
    try {
      onReconcileCashDrawer({
        dateAd: activeDateAd,
        physicalCashCount,
        depositToBankAmount: Math.max(0, Number(cashDepositAmt) || 0),
        note: cashReconNote,
      });
      setNoteCounts({ 1000: '', 500: '', 100: '', 50: '', 20: '', 10: '', 5: '' });
      setCoinsAmount('');
      setCashDepositAmt('');
      setCashReconNote('');
      setShowCashDrawer(false);
    } catch (err) {
      setCashReconError(err instanceof Error ? err.message : 'Unable to post cash drawer count.');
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
    setSettleNote('');
    setSettleError('');
  };

  const handleConfirmSettle = (e: React.FormEvent) => {
    e.preventDefault();
    if (!settleTarget) return;
    setSettleError('');
    const amt = Number(settleAmount);
    if (!amt || amt <= 0) {
      setSettleError('Enter a valid positive settlement amount.');
      return;
    }
    try {
      onSettleUdharo({
        dateAd: activeDateAd,
        partyId: settleTarget.party.id,
        direction: settleDirection,
        amount: amt,
        method: settleMethod,
        referenceNote: settleNote || 'Udharo settlement',
      });
      setSettleTarget(null);
    } catch (err) {
      setSettleError(err instanceof Error ? err.message : 'Unable to record settlement.');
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
    setPartyError('');
    setShowPartyModal(true);
  };

  const handleSaveParty = (e: React.FormEvent) => {
    e.preventDefault();
    setPartyError('');
    const parsedLimit = Math.max(0, Number(creditLimitNpr) || 0);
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
        });
      }
      setShowPartyModal(false);
    } catch (err) {
      setPartyError(err instanceof Error ? err.message : 'Invalid party details.');
    }
  };

  const handleConfirmRecon = (e: React.FormEvent) => {
    e.preventDefault();
    setReconError('');
    try {
      onRecordBankRecon({
        dateAd: activeDateAd,
        channel: reconChannel,
        referenceId: reconRef,
        grossSettlement: Number(reconGross) || 0,
        mdrFee: Number(reconMdr) || 0,
        linkedDocNo: reconLinkedDoc || undefined,
      });
      setReconRef('');
      setReconLinkedDoc('');
      setShowReconModal(false);
    } catch (err) {
      setReconError(
        err instanceof Error ? err.message : 'Invalid bank reconciliation details.'
      );
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-4">
        <div className="flex flex-wrap items-center gap-1 p-1 bg-slate-200/70 rounded-md w-fit">
          <button
            type="button"
            aria-pressed={subTab === 'settlement'}
            onClick={() => setSubTab('settlement')}
            className={`px-3 py-1.5 text-xs font-medium rounded whitespace-nowrap ${
              subTab === 'settlement'
                ? 'bg-white text-slate-900 shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            Udharo & Aging
          </button>
          <button
            type="button"
            aria-pressed={subTab === 'parties'}
            onClick={() => setSubTab('parties')}
            className={`px-3 py-1.5 text-xs font-medium rounded whitespace-nowrap ${
              subTab === 'parties'
                ? 'bg-white text-slate-900 shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            Parties & Statements ({state.parties.length})
          </button>
          <button
            type="button"
            aria-pressed={subTab === 'bank'}
            onClick={() => setSubTab('bank')}
            className={`px-3 py-1.5 text-xs font-medium rounded whitespace-nowrap ${
              subTab === 'bank'
                ? 'bg-white text-slate-900 shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            Bank & QR Recon ({(state.bankReconEntries ?? []).length})
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          {onOpenGuide && (
            <HowItWorksLink topic="udharo" language={language} onOpenGuide={onOpenGuide} />
          )}

          {subTab === 'settlement' && (
            <button
              type="button"
              onClick={() => setShowAging((v) => !v)}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-md hover:bg-slate-50"
            >
              <Clock className="w-3.5 h-3.5" aria-hidden="true" />
              {showAging ? 'Hide 30/60/90 Aging' : 'Show 30/60/90 Aging'}
            </button>
          )}

          {subTab === 'bank' ? (
            <button
              type="button"
              onClick={() => {
                setReconError('');
                setShowReconModal(true);
              }}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-white bg-teal-700 rounded-md hover:bg-teal-800 whitespace-nowrap w-fit"
            >
              <Landmark className="w-3.5 h-3.5" aria-hidden="true" />
              Log QR / Bank Settlement
            </button>
          ) : (
            <button
              type="button"
              onClick={openAddParty}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-white bg-teal-700 rounded-md hover:bg-teal-800 whitespace-nowrap w-fit"
            >
              <Plus className="w-3.5 h-3.5" aria-hidden="true" />
              Add Party
            </button>
          )}
        </div>
      </div>

      {/* Tab 1: Udharo Settlements & Aging */}
      {subTab === 'settlement' && (
        <>
          {showAging && (
            <section className="bg-white border border-slate-200 rounded-lg overflow-hidden">
              <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between">
                <div>
                  <h2 className="text-sm font-semibold text-slate-900">
                    Udharo Aging Schedule (FIFO as of {formatBsDisplay(asOfBs)})
                  </h2>
                  <p className="text-[11px] text-slate-500">
                    Groups unpaid UDHARO invoices & payable supplier bills into 0–30, 31–60, 61–90, and 90+ BS day buckets.
                  </p>
                </div>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="border-b border-slate-200 bg-slate-50/70 text-slate-500">
                      <th className="py-2.5 px-4">Party</th>
                      <th className="py-2.5 px-4">Side</th>
                      <th className="py-2.5 px-4 text-right">0–30 Days</th>
                      <th className="py-2.5 px-4 text-right">31–60 Days</th>
                      <th className="py-2.5 px-4 text-right">61–90 Days</th>
                      <th className="py-2.5 px-4 text-right">90+ Days</th>
                      <th className="py-2.5 px-4 text-right">Total Due</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {agingRows
                      .filter((r) => r.receivableTotal > 0 || r.payableTotal > 0)
                      .map((r) => (
                        <React.Fragment key={r.party.id}>
                          {r.receivableTotal > 0 && (
                            <tr>
                              <td className="py-2.5 px-4 font-medium text-slate-900">{r.party.name}</td>
                              <td className="py-2.5 px-4 text-teal-800">Receivable</td>
                              <td className="py-2.5 px-4 text-right font-mono tabular-nums">{formatNpr(r.rec0to30, false)}</td>
                              <td className="py-2.5 px-4 text-right font-mono tabular-nums">{formatNpr(r.rec31to60, false)}</td>
                              <td className="py-2.5 px-4 text-right font-mono tabular-nums">{formatNpr(r.rec61to90, false)}</td>
                              <td className={`py-2.5 px-4 text-right font-mono tabular-nums ${r.rec90Plus > 0 ? 'text-red-700 font-semibold' : ''}`}>
                                {formatNpr(r.rec90Plus, false)}
                              </td>
                              <td className="py-2.5 px-4 text-right font-mono tabular-nums font-semibold text-slate-900">
                                {formatNpr(r.receivableTotal, false)}
                              </td>
                            </tr>
                          )}
                          {r.payableTotal > 0 && (
                            <tr>
                              <td className="py-2.5 px-4 font-medium text-slate-900">{r.party.name}</td>
                              <td className="py-2.5 px-4 text-amber-800">Payable</td>
                              <td className="py-2.5 px-4 text-right font-mono tabular-nums">{formatNpr(r.pay0to30, false)}</td>
                              <td className="py-2.5 px-4 text-right font-mono tabular-nums">{formatNpr(r.pay31to60, false)}</td>
                              <td className="py-2.5 px-4 text-right font-mono tabular-nums">{formatNpr(r.pay61to90, false)}</td>
                              <td className={`py-2.5 px-4 text-right font-mono tabular-nums ${r.pay90Plus > 0 ? 'text-red-700 font-semibold' : ''}`}>
                                {formatNpr(r.pay90Plus, false)}
                              </td>
                              <td className="py-2.5 px-4 text-right font-mono tabular-nums font-semibold text-slate-900">
                                {formatNpr(r.payableTotal, false)}
                              </td>
                            </tr>
                          )}
                        </React.Fragment>
                      ))}
                  </tbody>
                </table>
              </div>
            </section>
          )}

          <section
            id="udharo-settlement-card"
            className={`bg-white border border-slate-200 rounded-lg overflow-hidden ${focusTarget === 'udharo-settlement-card' ? 'kosh-focus-highlight' : ''}`}
          >
            {/* Compact Mobile Card View */}
            <div className="md:hidden divide-y divide-slate-100">
              {partyBalances.map((row) => (
                <div key={row.party.id} className="p-4 space-y-2 text-xs">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <p className="font-semibold text-slate-900 truncate">{row.party.name}</p>
                      <p className="text-[11px] text-slate-500 font-mono">
                        PAN {row.party.panVatNo || 'Unregistered'} · {row.party.role}
                      </p>
                    </div>
                    <span className="text-[11px] text-slate-500 whitespace-nowrap">
                      {formatBsDisplay(row.lastActivityBs)}
                    </span>
                  </div>
                  <div className="grid grid-cols-2 gap-2 pt-1">
                    <div>
                      <span className="text-[11px] text-slate-500 block">To Receive (Udharo)</span>
                      <span className="font-mono tabular-nums font-semibold text-slate-900">
                        {row.receivableBalance > 0 ? formatNpr(row.receivableBalance, false) : '-'}
                      </span>
                    </div>
                    <div className="text-right">
                      <span className="text-[11px] text-slate-500 block">To Pay (Supplier)</span>
                      <span className="font-mono tabular-nums font-semibold text-slate-900">
                        {row.payableBalance > 0 ? formatNpr(row.payableBalance, false) : '-'}
                      </span>
                    </div>
                  </div>
                  <div className="flex flex-wrap justify-end gap-2 pt-1">
                    <button
                      type="button"
                      onClick={() => setStatementParty(row.party)}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded"
                    >
                      <FileText className="w-3 h-3" aria-hidden="true" />
                      Statement
                    </button>
                    {row.receivableBalance > 0 && (
                      <button
                        type="button"
                        onClick={() => handleCopyReminder(row)}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded hover:bg-slate-50"
                      >
                        {copiedPartyId === row.party.id ? (
                          <Check className="w-3 h-3 text-teal-700" aria-hidden="true" />
                        ) : (
                          <Copy className="w-3 h-3" aria-hidden="true" />
                        )}
                        {copiedPartyId === row.party.id ? 'Copied' : 'Remind'}
                      </button>
                    )}
                    {(row.party.role === 'CUSTOMER' || row.party.role === 'BOTH') && (
                      <button
                        type="button"
                        onClick={() => handleOpenSettle(row, 'RECEIPT_FROM_CUSTOMER')}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-teal-800 bg-white border border-teal-200 rounded hover:bg-teal-50"
                      >
                        <ArrowDownLeft className="w-3 h-3" aria-hidden="true" />
                        Collect
                      </button>
                    )}
                    {(row.party.role === 'SUPPLIER' || row.party.role === 'BOTH') && (
                      <button
                        type="button"
                        onClick={() => handleOpenSettle(row, 'PAYMENT_TO_SUPPLIER')}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded hover:bg-slate-50"
                      >
                        <ArrowUpRight className="w-3 h-3" aria-hidden="true" />
                        Pay
                      </button>
                    )}
                  </div>
                </div>
              ))}
            </div>

            {/* Desktop Table */}
            <div className="hidden md:block overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50/70 text-xs font-medium text-slate-500">
                    <th className="py-3 px-4">Party Name</th>
                    <th className="py-3 px-4">PAN / Credit Limit</th>
                    <th className="py-3 px-4">Last Activity (BS)</th>
                    <th className="py-3 px-4 text-right">To Receive (Udharo)</th>
                    <th className="py-3 px-4 text-right">To Pay (Supplier)</th>
                    <th className="py-3 px-4 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 text-xs">
                  {partyBalances.map((row) => {
                    const overLimit =
                      row.party.creditLimitNpr > 0 && row.receivableBalance > row.party.creditLimitNpr;
                    return (
                      <tr key={row.party.id} className="hover:bg-slate-50/80 transition-colors">
                        <td className="py-3 px-4">
                          <div className="font-medium text-slate-900">{row.party.name}</div>
                          <div className="text-[11px] text-slate-500">
                            {row.party.address} · {row.party.phone}
                          </div>
                        </td>
                        <td className="py-3 px-4 text-slate-600 font-mono">
                          <div>{row.party.panVatNo || 'Unregistered'} · {row.party.role}</div>
                          {row.party.creditLimitNpr > 0 && (
                            <div className={`text-[11px] ${overLimit ? 'text-red-700 font-medium' : 'text-slate-400'}`}>
                              Limit {formatNpr(row.party.creditLimitNpr, false)} {overLimit ? '(Over)' : ''}
                            </div>
                          )}
                        </td>
                        <td className="py-3 px-4 text-slate-600 whitespace-nowrap">
                          {formatBsDisplay(row.lastActivityBs)}
                        </td>
                        <td className="py-3 px-4 text-right font-mono tabular-nums font-medium text-slate-900 whitespace-nowrap">
                          {row.receivableBalance > 0 ? formatNpr(row.receivableBalance, false) : '-'}
                        </td>
                        <td className="py-3 px-4 text-right font-mono tabular-nums font-medium text-slate-900 whitespace-nowrap">
                          {row.payableBalance > 0 ? formatNpr(row.payableBalance, false) : '-'}
                        </td>
                        <td className="py-3 px-4 text-right whitespace-nowrap">
                          <div className="inline-flex items-center gap-2">
                            <button
                              type="button"
                              onClick={() => setStatementParty(row.party)}
                              className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded hover:bg-slate-50"
                            >
                              <FileText className="w-3 h-3" aria-hidden="true" />
                              Khata
                            </button>
                            {row.receivableBalance > 0 && (
                              <button
                                type="button"
                                onClick={() => handleCopyReminder(row)}
                                title={language === 'ne' ? 'उधारो रिमाइन्डर कपी गर्नुहोस्' : 'Copy SMS/WhatsApp payment reminder'}
                                className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded hover:bg-slate-50"
                              >
                                {copiedPartyId === row.party.id ? (
                                  <Check className="w-3 h-3 text-teal-700" aria-hidden="true" />
                                ) : (
                                  <Copy className="w-3 h-3" aria-hidden="true" />
                                )}
                                {copiedPartyId === row.party.id ? 'Copied' : 'Remind'}
                              </button>
                            )}
                            {(row.party.role === 'CUSTOMER' || row.party.role === 'BOTH') && (
                              <button
                                type="button"
                                onClick={() => handleOpenSettle(row, 'RECEIPT_FROM_CUSTOMER')}
                                className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-teal-800 bg-white border border-teal-200 rounded hover:bg-teal-50"
                              >
                                <ArrowDownLeft className="w-3 h-3" aria-hidden="true" />
                                Collect
                              </button>
                            )}
                            {(row.party.role === 'SUPPLIER' || row.party.role === 'BOTH') && (
                              <button
                                type="button"
                                onClick={() => handleOpenSettle(row, 'PAYMENT_TO_SUPPLIER')}
                                className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded hover:bg-slate-50"
                              >
                                <ArrowUpRight className="w-3 h-3" aria-hidden="true" />
                                Pay
                              </button>
                            )}
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </section>

          {state.udharoSettlements.length > 0 && (
            <section className="bg-white border border-slate-200 rounded-lg overflow-hidden">
              <div className="px-5 py-3.5 border-b border-slate-200">
                <h3 className="text-sm font-semibold text-slate-900">Recent Udharo Settlements</h3>
              </div>
              <div className="md:hidden divide-y divide-slate-100">
                {state.udharoSettlements.map((s) => (
                  <div key={s.id} className="p-4 space-y-1 text-xs">
                    <div className="flex items-center justify-between">
                      <span className="font-mono font-medium text-slate-900">{s.receiptNo}</span>
                      <span className="font-mono tabular-nums font-semibold text-slate-900">
                        {formatNpr(s.amount, false)}
                      </span>
                    </div>
                    <p className="font-medium text-slate-800">{s.partyName}</p>
                    <p className="text-slate-500">
                      {formatBsDisplay(s.dateBs)} · {s.method.replace('_', ' ')}
                    </p>
                  </div>
                ))}
              </div>
              <div className="hidden md:block overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="border-b border-slate-200 bg-slate-50/70 text-xs font-medium text-slate-500">
                      <th className="py-2.5 px-4">Receipt No</th>
                      <th className="py-2.5 px-4">Date (BS)</th>
                      <th className="py-2.5 px-4">Party</th>
                      <th className="py-2.5 px-4">Method & Note</th>
                      <th className="py-2.5 px-4 text-right">Amount (NPR)</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 text-xs">
                    {state.udharoSettlements.map((s) => (
                      <tr key={s.id}>
                        <td className="py-2.5 px-4 font-mono font-medium text-slate-900">
                          {s.receiptNo}
                        </td>
                        <td className="py-2.5 px-4 text-slate-600">{formatBsDisplay(s.dateBs)}</td>
                        <td className="py-2.5 px-4 text-slate-800">{s.partyName}</td>
                        <td className="py-2.5 px-4 text-slate-600">
                          {s.method.replace('_', ' ')} · {s.referenceNote}
                        </td>
                        <td className="py-2.5 px-4 text-right font-mono tabular-nums font-medium text-slate-900">
                          {formatNpr(s.amount, false)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </section>
          )}
        </>
      )}

      {/* Tab 2: Party Directory, Credit Limits & Statements */}
      {subTab === 'parties' && (
        <section
          id="party-directory-card"
          className={`bg-white border border-slate-200 rounded-lg overflow-hidden ${focusTarget === 'party-directory-card' ? 'kosh-focus-highlight' : ''}`}
        >
          <div className="px-5 py-3.5 border-b border-slate-200">
            <h2 className="text-sm font-semibold text-slate-900">
              Party Master Directory (PAN/VAT, Credit Limits & Statements)
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Edit customer/supplier details, set Udharo credit limits, or generate a full running Party Statement.
            </p>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50/70 text-slate-500">
                  <th className="py-2.5 px-4">Party Name</th>
                  <th className="py-2.5 px-4">PAN/VAT</th>
                  <th className="py-2.5 px-4">Role</th>
                  <th className="py-2.5 px-4">Contact</th>
                  <th className="py-2.5 px-4 text-right">Credit Limit</th>
                  <th className="py-2.5 px-4 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {state.parties.map((p) => (
                  <tr key={p.id} className="hover:bg-slate-50/80">
                    <td className="py-2.5 px-4 font-medium text-slate-900">{p.name}</td>
                    <td className="py-2.5 px-4 font-mono text-slate-700">
                      {p.panVatNo || 'Unregistered'}
                    </td>
                    <td className="py-2.5 px-4 text-slate-600">{p.role}</td>
                    <td className="py-2.5 px-4 text-slate-600">
                      {p.address} · {p.phone}
                    </td>
                    <td className="py-2.5 px-4 text-right font-mono tabular-nums text-slate-900">
                      {p.creditLimitNpr > 0 ? formatNpr(p.creditLimitNpr, false) : 'Unlimited'}
                    </td>
                    <td className="py-2.5 px-4 text-right whitespace-nowrap">
                      <div className="inline-flex items-center gap-2">
                        {onUpdateParty && (
                          <button
                            type="button"
                            onClick={() => openEditParty(p)}
                            className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded hover:bg-slate-50"
                          >
                            <Pencil className="w-3 h-3" aria-hidden="true" />
                            Edit
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => setStatementParty(p)}
                          className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-teal-800 bg-white border border-teal-200 rounded hover:bg-teal-50"
                        >
                          <FileText className="w-3 h-3" aria-hidden="true" />
                          Statement
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}

      {/* Tab 3: Bank & QR Recon */}
      {subTab === 'bank' && (
        <div
          id="bank-recon-card"
          className={`space-y-6 ${focusTarget === 'bank-recon-card' ? 'kosh-focus-highlight rounded-lg' : ''}`}
        >
          <section className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div className="bg-white border border-slate-200 rounded-lg p-4">
              <p className="text-xs font-medium text-slate-500">Gross QR / Bank Settled</p>
              <p className="mt-1.5 text-xl font-semibold text-slate-900 font-mono tabular-nums">
                {formatNpr(reconTotals.gross)}
              </p>
            </div>
            <div className="bg-white border border-slate-200 rounded-lg p-4">
              <p className="text-xs font-medium text-slate-500">MDR / Gateway Fees (GL 5080)</p>
              <p className="mt-1.5 text-xl font-semibold text-amber-700 font-mono tabular-nums">
                {formatNpr(reconTotals.mdr)}
              </p>
            </div>
            <div className="bg-white border border-slate-200 rounded-lg p-4">
              <p className="text-xs font-medium text-slate-500">Net Bank Credited</p>
              <p className="mt-1.5 text-xl font-semibold text-teal-800 font-mono tabular-nums">
                {formatNpr(reconTotals.net)}
              </p>
            </div>
          </section>

          {onReconcileCashDrawer && (
            <section className="bg-white border border-slate-200 rounded-lg overflow-hidden">
              <button
                type="button"
                onClick={() => {
                  setCashReconError('');
                  setShowCashDrawer((v) => !v);
                }}
                aria-expanded={showCashDrawer}
                className="w-full px-5 py-3.5 flex items-center justify-between text-left hover:bg-slate-50/70 transition-colors"
              >
                <div className="flex items-center gap-2.5 min-w-0">
                  <Banknote className="w-4 h-4 text-teal-700 shrink-0" aria-hidden="true" />
                  <div>
                    <h2 className="text-sm font-semibold text-slate-900">
                      Daily Cash Drawer Count &amp; Bank Deposit (GL 1010 → 1020)
                    </h2>
                    <p className="text-[11px] text-slate-500">
                      Live GL 1010 Cash in Hand: <span className="font-mono tabular-nums font-medium text-slate-800">{formatNpr(glCashInHand)}</span>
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
                <form onSubmit={handleSubmitCashRecon} className="px-5 pb-5 pt-2 border-t border-slate-100 space-y-4 text-xs">
                  {cashReconError && (
                    <div className="p-2.5 text-xs text-red-800 bg-red-50 border border-red-200 rounded">
                      {cashReconError}
                    </div>
                  )}

                  <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-8 gap-2.5">
                    {[1000, 500, 100, 50, 20, 10, 5].map((denom) => (
                      <div key={denom}>
                        <label htmlFor={`denom-${denom}`} className="block text-[11px] font-medium text-slate-600 mb-1">
                          NPR {denom}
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
                      <label htmlFor="denom-coins" className="block text-[11px] font-medium text-slate-600 mb-1">
                        Coins (NPR)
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
                      <p className="text-[11px] text-slate-500">Physical Cash Counted</p>
                      <p className="font-mono tabular-nums font-semibold text-slate-900 mt-0.5">
                        {formatNpr(physicalCashCount)}
                      </p>
                    </div>
                    <div>
                      <p className="text-[11px] text-slate-500">Drawer Variance vs GL 1010</p>
                      <p
                        className={`font-mono tabular-nums font-semibold mt-0.5 ${
                          Math.abs(cashVariance) < 0.01
                            ? 'text-teal-800'
                            : cashVariance < 0
                              ? 'text-red-700'
                              : 'text-amber-700'
                        }`}
                      >
                        {cashVariance >= 0 ? '+' : ''}
                        {formatNpr(cashVariance)}
                      </p>
                    </div>
                    <div>
                      <label htmlFor="cash-deposit-amt" className="block text-[11px] font-medium text-slate-600 mb-1">
                        Deposit Cash to Bank 1020 (NPR)
                      </label>
                      <input
                        id="cash-deposit-amt"
                        type="number"
                        min="0"
                        step="0.01"
                        value={cashDepositAmt}
                        onChange={(e) => setCashDepositAmt(e.target.value)}
                        placeholder="Optional deposit"
                        className="w-full px-2.5 py-1.5 bg-white border border-slate-300 rounded font-mono tabular-nums text-xs"
                      />
                    </div>
                  </div>

                  <div className="flex flex-col sm:flex-row sm:items-center gap-3 justify-between">
                    <input
                      type="text"
                      value={cashReconNote}
                      onChange={(e) => setCashReconNote(e.target.value)}
                      placeholder="Shift close note or bank deposit slip number"
                      className="flex-1 px-3 py-2 bg-white border border-slate-300 rounded-md text-xs"
                    />
                    <button
                      type="submit"
                      className="px-4 py-2 font-medium text-white bg-teal-700 rounded-md hover:bg-teal-800 whitespace-nowrap"
                    >
                      Post Cash Count / Deposit
                    </button>
                  </div>
                </form>
              )}
            </section>
          )}

          <section className="bg-white border border-slate-200 rounded-lg overflow-hidden">
            <div className="px-5 py-3.5 border-b border-slate-200">
              <h2 className="text-sm font-semibold text-slate-900">
                Fonepay, eSewa, ConnectIPS & Bank Reconciliation Log
              </h2>
            </div>
            <div className="md:hidden divide-y divide-slate-100">
              {(state.bankReconEntries ?? []).map((entry) => (
                <div key={entry.id} className="p-4 space-y-1 text-xs">
                  <div className="flex justify-between">
                    <span className="font-mono font-semibold text-slate-900">
                      {entry.referenceId}
                    </span>
                    <span className="font-mono tabular-nums font-semibold text-teal-800">
                      Net {formatNpr(entry.netCredited, false)}
                    </span>
                  </div>
                  <p className="text-slate-600">
                    {entry.channel.replace('_', ' ')} · {formatBsDisplay(entry.dateBs)}
                    {entry.linkedDocNo ? ` · Linked ${entry.linkedDocNo}` : ''}
                  </p>
                  <p className="text-[11px] text-slate-500 font-mono">
                    Gross {formatNpr(entry.grossSettlement, false)} · MDR{' '}
                    {formatNpr(entry.mdrFee, false)}
                  </p>
                </div>
              ))}
            </div>
            <div className="hidden md:block overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50/70 text-slate-500">
                    <th className="py-2.5 px-4">Date (BS)</th>
                    <th className="py-2.5 px-4">Channel</th>
                    <th className="py-2.5 px-4">Reference ID</th>
                    <th className="py-2.5 px-4">Linked Bill / UDH</th>
                    <th className="py-2.5 px-4 text-right">Gross (NPR)</th>
                    <th className="py-2.5 px-4 text-right">MDR Fee</th>
                    <th className="py-2.5 px-4 text-right">Net Credited</th>
                    <th className="py-2.5 px-4">Voucher</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {(state.bankReconEntries ?? []).map((entry) => (
                    <tr key={entry.id}>
                      <td className="py-2.5 px-4 text-slate-600">
                        {formatBsDisplay(entry.dateBs)}
                      </td>
                      <td className="py-2.5 px-4 font-medium text-slate-900">
                        {entry.channel.replace('_', ' ')}
                      </td>
                      <td className="py-2.5 px-4 font-mono text-slate-700">
                        {entry.referenceId}
                      </td>
                      <td className="py-2.5 px-4 font-mono text-teal-800">
                        {entry.linkedDocNo ?? '-'}
                      </td>
                      <td className="py-2.5 px-4 text-right font-mono tabular-nums">
                        {formatNpr(entry.grossSettlement, false)}
                      </td>
                      <td className="py-2.5 px-4 text-right font-mono tabular-nums text-amber-800">
                        {formatNpr(entry.mdrFee, false)}
                      </td>
                      <td className="py-2.5 px-4 text-right font-mono tabular-nums font-semibold text-teal-800">
                        {formatNpr(entry.netCredited, false)}
                      </td>
                      <td className="py-2.5 px-4 font-mono text-slate-500">
                        {entry.matchedVoucherNo ?? 'Matched'}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        </div>
      )}

      {/* Settle Modal */}
      {settleTarget && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/45 p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="settle-modal-title"
        >
          <div className="bg-white border border-slate-200 rounded-lg w-full max-w-md p-6 space-y-4">
            <div className="flex items-center justify-between">
              <h3 id="settle-modal-title" className="text-base font-semibold text-slate-900">
                {settleDirection === 'RECEIPT_FROM_CUSTOMER'
                  ? 'Collect Udharo Payment'
                  : 'Pay Supplier Balance'}
              </h3>
              <button
                type="button"
                onClick={() => setSettleTarget(null)}
                aria-label="Close settlement dialog"
                className="p-1 text-slate-500 hover:text-slate-800"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <p className="text-xs text-slate-600">Party: {settleTarget.party.name}</p>
            {settleError && (
              <div className="p-2.5 text-xs text-red-800 bg-red-50 border border-red-200 rounded">
                {settleError}
              </div>
            )}
            <form onSubmit={handleConfirmSettle} className="space-y-4">
              <div>
                <label htmlFor="settle-amt" className="block text-xs font-medium text-slate-700 mb-1">
                  Amount (NPR)
                </label>
                <input
                  id="settle-amt"
                  type="number"
                  step="0.01"
                  value={settleAmount}
                  onChange={(e) => setSettleAmount(e.target.value)}
                  className="w-full px-3 py-2 text-xs bg-white border border-slate-300 rounded-md font-mono"
                />
              </div>
              <div>
                <label htmlFor="settle-method" className="block text-xs font-medium text-slate-700 mb-1">
                  Payment Method
                </label>
                <select
                  id="settle-method"
                  value={settleMethod}
                  onChange={(e) =>
                    setSettleMethod(e.target.value as UdharoSettlement['method'])
                  }
                  className="w-full px-3 py-2 text-xs bg-white border border-slate-300 rounded-md"
                >
                  <option value="BANK_QR">Fonepay QR / Bank Transfer</option>
                  <option value="CASH">Cash</option>
                  <option value="CHEQUE">Cheque</option>
                </select>
              </div>
              <div>
                <label htmlFor="settle-note" className="block text-xs font-medium text-slate-700 mb-1">
                  Reference Note
                </label>
                <input
                  id="settle-note"
                  type="text"
                  value={settleNote}
                  onChange={(e) => setSettleNote(e.target.value)}
                  placeholder="e.g. Partial settlement via eSewa/QR"
                  className="w-full px-3 py-2 text-xs bg-white border border-slate-300 rounded-md"
                />
              </div>
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setSettleTarget(null)}
                  className="px-4 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-md"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 text-xs font-medium text-white bg-teal-700 rounded-md hover:bg-teal-800"
                >
                  Post Settlement
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Add / Edit Party Modal */}
      {showPartyModal && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/45 p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="add-party-title"
        >
          <div className="bg-white border border-slate-200 rounded-lg w-full max-w-md p-6 space-y-4">
            <div className="flex items-center justify-between">
              <h3 id="add-party-title" className="text-base font-semibold text-slate-900">
                {editingParty ? `Edit Party: ${editingParty.name}` : 'Add Customer or Supplier'}
              </h3>
              <button
                type="button"
                onClick={() => setShowPartyModal(false)}
                aria-label="Close party dialog"
                className="p-1 text-slate-500 hover:text-slate-800"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            {partyError && (
              <div className="p-2.5 text-xs text-red-800 bg-red-50 border border-red-200 rounded">
                {partyError}
              </div>
            )}
            <form onSubmit={handleSaveParty} className="space-y-3">
              <div>
                <label htmlFor="party-name" className="block text-xs font-medium text-slate-700 mb-1">
                  Business / Person Name
                </label>
                <input
                  id="party-name"
                  type="text"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="e.g. Lumbini Hardware Suppliers"
                  className="w-full px-3 py-2 text-xs bg-white border border-slate-300 rounded-md"
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label htmlFor="party-pan" className="block text-xs font-medium text-slate-700 mb-1">
                    9-Digit PAN / VAT (Optional)
                  </label>
                  <input
                    id="party-pan"
                    type="text"
                    maxLength={9}
                    value={panVatNo}
                    onChange={(e) => setPanVatNo(e.target.value)}
                    placeholder="601234567"
                    className="w-full px-3 py-2 text-xs bg-white border border-slate-300 rounded-md font-mono"
                  />
                </div>
                <div>
                  <label htmlFor="party-role" className="block text-xs font-medium text-slate-700 mb-1">
                    Account Role
                  </label>
                  <select
                    id="party-role"
                    value={role}
                    onChange={(e) => setRole(e.target.value as Party['role'])}
                    className="w-full px-3 py-2 text-xs bg-white border border-slate-300 rounded-md"
                  >
                    <option value="CUSTOMER">Customer</option>
                    <option value="SUPPLIER">Supplier</option>
                    <option value="BOTH">Both</option>
                  </select>
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label htmlFor="party-phone" className="block text-xs font-medium text-slate-700 mb-1">
                    Phone
                  </label>
                  <input
                    id="party-phone"
                    type="text"
                    value={phone}
                    onChange={(e) => setPhone(e.target.value)}
                    placeholder="98XXXXXXXX"
                    className="w-full px-3 py-2 text-xs bg-white border border-slate-300 rounded-md font-mono"
                  />
                </div>
                <div>
                  <label htmlFor="party-limit" className="block text-xs font-medium text-slate-700 mb-1">
                    Credit Limit (NPR, 0 = Unlimited)
                  </label>
                  <input
                    id="party-limit"
                    type="number"
                    min="0"
                    step="1000"
                    value={creditLimitNpr}
                    onChange={(e) => setCreditLimitNpr(e.target.value)}
                    className="w-full px-3 py-2 text-xs bg-white border border-slate-300 rounded-md font-mono"
                  />
                </div>
              </div>
              <div>
                <label htmlFor="party-addr" className="block text-xs font-medium text-slate-700 mb-1">
                  Address
                </label>
                <input
                  id="party-addr"
                  type="text"
                  value={address}
                  onChange={(e) => setAddress(e.target.value)}
                  placeholder="City / District"
                  className="w-full px-3 py-2 text-xs bg-white border border-slate-300 rounded-md"
                />
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setShowPartyModal(false)}
                  className="px-4 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-md"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 text-xs font-medium text-white bg-teal-700 rounded-md hover:bg-teal-800"
                >
                  {editingParty ? 'Save Changes' : 'Save Party'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Printable Party Statement Modal */}
      {statementParty && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/45 p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="party-stmt-title"
        >
          <div className="bg-white border border-slate-200 rounded-lg w-full max-w-3xl max-h-[90vh] flex flex-col overflow-hidden">
            <div className="px-6 py-4 border-b border-slate-200 flex items-start justify-between">
              <div>
                <h3 id="party-stmt-title" className="text-base font-semibold text-slate-900">
                  Party Statement (Khata): {statementParty.name}
                </h3>
                <p className="text-xs text-slate-500 font-mono mt-0.5">
                  PAN/VAT: {statementParty.panVatNo || 'Retail'} · {statementParty.address} · Statement by {state.company.legalName}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setStatementParty(null)}
                aria-label="Close statement dialog"
                className="p-1 text-slate-500 hover:text-slate-800 no-print"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-6 overflow-y-auto space-y-4">
              {statementRows.length === 0 ? (
                <p className="text-xs text-slate-500 py-8 text-center">
                  No Udharo, invoice, purchase, or settlement transactions recorded for this party yet.
                </p>
              ) : (
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="border-b border-slate-200 bg-slate-50 text-slate-600">
                      <th className="py-2 px-3">Date (BS)</th>
                      <th className="py-2 px-3">Doc No</th>
                      <th className="py-2 px-3">Particulars</th>
                      <th className="py-2 px-3 text-right">Dr (+)</th>
                      <th className="py-2 px-3 text-right">Cr (-)</th>
                      <th className="py-2 px-3 text-right">Running Balance</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {statementRows.map((row) => (
                      <tr key={row.id}>
                        <td className="py-2 px-3 whitespace-nowrap text-slate-600">
                          {formatBsDisplay(row.dateBs)}
                        </td>
                        <td className="py-2 px-3 font-mono text-slate-900">{row.docNo}</td>
                        <td className="py-2 px-3 text-slate-700">{row.description}</td>
                        <td className="py-2 px-3 text-right font-mono tabular-nums">
                          {row.debitReceivableOrPayableChange > 0
                            ? formatNpr(row.debitReceivableOrPayableChange, false)
                            : '-'}
                        </td>
                        <td className="py-2 px-3 text-right font-mono tabular-nums">
                          {row.creditReceivableOrPayableChange > 0
                            ? formatNpr(row.creditReceivableOrPayableChange, false)
                            : '-'}
                        </td>
                        <td className="py-2 px-3 text-right font-mono tabular-nums font-semibold text-slate-900">
                          {formatNpr(Math.abs(row.runningNetReceivable), false)}{' '}
                          <span className="text-[10px] font-normal text-slate-500">
                            {row.runningNetReceivable >= 0 ? 'Dr' : 'Cr'}
                          </span>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
              <div className="flex justify-end gap-2 pt-2 border-t border-slate-200 no-print">
                <button
                  type="button"
                  onClick={() => window.print()}
                  className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-white bg-teal-700 rounded-md hover:bg-teal-800"
                >
                  <Printer className="w-3.5 h-3.5" aria-hidden="true" />
                  Print Statement
                </button>
                <button
                  type="button"
                  onClick={() => setStatementParty(null)}
                  className="px-4 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-md"
                >
                  Close
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Bank & QR Recon Modal */}
      {showReconModal && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/45 p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="recon-modal-title"
        >
          <div className="bg-white border border-slate-200 rounded-lg w-full max-w-md p-6 space-y-4">
            <div className="flex items-center justify-between">
              <h3 id="recon-modal-title" className="text-base font-semibold text-slate-900">
                Log Bank / QR Settlement
              </h3>
              <button
                type="button"
                onClick={() => setShowReconModal(false)}
                aria-label="Close bank reconciliation dialog"
                className="p-1 text-slate-500"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <p className="text-xs text-slate-600">
              Records gateway settlement and posts any MDR fee cleanly (Dr 5080 / Cr 1020) so your bank book matches statement net credits.
            </p>
            {reconError && (
              <div className="p-2.5 text-xs text-red-800 bg-red-50 border border-red-200 rounded">
                {reconError}
              </div>
            )}
            <form onSubmit={handleConfirmRecon} className="space-y-3 text-xs">
              <div>
                <label htmlFor="recon-link" className="block font-medium text-slate-700 mb-1">
                  Link to Unmatched Bill / Udharo QR Receipt (Optional)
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
                  className="w-full px-3 py-2 border border-slate-300 rounded-md"
                >
                  <option value="">General Batch / No Specific Document</option>
                  {unmatchedBankQrDocs.map((d) => (
                    <option key={d.docNo} value={d.docNo}>
                      {d.label}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label htmlFor="recon-channel" className="block font-medium text-slate-700 mb-1">
                  Settlement Channel
                </label>
                <select
                  id="recon-channel"
                  value={reconChannel}
                  onChange={(e) =>
                    setReconChannel(e.target.value as BankReconEntry['channel'])
                  }
                  className="w-full px-3 py-2 border border-slate-300 rounded-md"
                >
                  <option value="FONEPAY_QR">Fonepay QR</option>
                  <option value="ESEWA">eSewa Merchant</option>
                  <option value="CONNECTIPS">ConnectIPS</option>
                  <option value="BANK_DEPOSIT">Bank Deposit / Cheque Clearing</option>
                </select>
              </div>
              <div>
                <label htmlFor="recon-ref" className="block font-medium text-slate-700 mb-1">
                  Statement Reference ID
                </label>
                <input
                  id="recon-ref"
                  type="text"
                  value={reconRef}
                  onChange={(e) => setReconRef(e.target.value)}
                  placeholder="FP-830902-119"
                  className="w-full px-3 py-2 border border-slate-300 rounded-md font-mono"
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label htmlFor="recon-gross" className="block font-medium text-slate-700 mb-1">
                    Gross Settlement (NPR)
                  </label>
                  <input
                    id="recon-gross"
                    type="number"
                    step="0.01"
                    value={reconGross}
                    onChange={(e) => setReconGross(e.target.value)}
                    className="w-full px-3 py-2 border border-slate-300 rounded-md font-mono"
                  />
                </div>
                <div>
                  <label htmlFor="recon-mdr" className="block font-medium text-slate-700 mb-1">
                    MDR / Gateway Fee
                  </label>
                  <input
                    id="recon-mdr"
                    type="number"
                    step="0.01"
                    value={reconMdr}
                    onChange={(e) => setReconMdr(e.target.value)}
                    className="w-full px-3 py-2 border border-slate-300 rounded-md font-mono"
                  />
                </div>
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setShowReconModal(false)}
                  className="px-4 py-2 font-medium text-slate-700 border border-slate-300 rounded-md"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 font-medium text-white bg-teal-700 rounded-md hover:bg-teal-800"
                >
                  Reconcile Entry
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
