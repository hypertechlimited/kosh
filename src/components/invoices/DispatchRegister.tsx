import React, { useState } from 'react';
import { CheckCircle2, FileCheck2, Plus, Printer, Truck } from 'lucide-react';
import { formatBsDisplay } from '../../core/bikramSambat';
import { tx } from '../../core/i18n';
import { getGodownList } from '../../core/irdEngine';
import type {
  ChallanPurpose,
  DeliveryChallan,
  GatePass,
  KoshLedgerState,
  Language,
} from '../../core/types';
import { Button, DataTable, EmptyState, Modal, SegmentedTabs, StatusLabel } from '../ui';
import { DispatchPrintModal } from './DispatchPrintModal';

export interface DispatchRegisterProps {
  state: KoshLedgerState;
  language: Language;
  readOnlyAuditor?: boolean;
  onCreateChallan?: (input: {
    dateAd: string;
    purpose: ChallanPurpose;
    linkedInvoiceId?: string;
    partyName: string;
    partyAddress?: string;
    partyPhone?: string;
    fromGodownId?: string;
    toGodownId?: string;
    vehicleNo?: string;
    driverName?: string;
    driverPhone?: string;
    transporterName?: string;
    totalPackages?: number;
    lines: Array<{
      itemId?: string;
      itemCode: string;
      description: string;
      unit: string;
      quantity: number;
      estimatedValue?: number;
    }>;
  }) => DeliveryChallan | void;
  onUpdateChallanStatus?: (input: {
    challanId: string;
    status: DeliveryChallan['status'];
    receivedByName?: string;
    receivedNote?: string;
  }) => void;
  onCreateGatePass?: (input: {
    dateAd: string;
    exitTime?: string;
    purpose: ChallanPurpose;
    returnable: boolean;
    linkedChallanId?: string;
    partyName: string;
    fromGodownId?: string;
    destination: string;
    vehicleNo?: string;
    driverName?: string;
    driverPhone?: string;
    totalPackages?: number;
    securityRemark?: string;
    lines: Array<{
      itemCode: string;
      description: string;
      unit: string;
      quantity: number;
    }>;
  }) => GatePass | void;
  onUpdateGatePassStatus?: (input: {
    gatePassId: string;
    status: GatePass['status'];
    securityRemark?: string;
  }) => void;
}

export const DispatchRegister: React.FC<DispatchRegisterProps> = ({
  state,
  language,
  readOnlyAuditor = false,
  onCreateChallan,
  onUpdateChallanStatus,
  onCreateGatePass,
  onUpdateGatePassStatus,
}) => {
  const godowns = getGodownList(state);
  const activeDateAd = state.company.activeDateAd ?? new Date().toISOString().slice(0, 10);
  const [subTab, setSubTab] = useState<'challans' | 'gatepasses'>('challans');
  const [printingChallan, setPrintingChallan] = useState<DeliveryChallan | null>(null);
  const [printingGatePass, setPrintingGatePass] = useState<GatePass | null>(null);

  // Create Challan modal state
  const [showNewChallan, setShowNewChallan] = useState(false);
  const [purpose, setPurpose] = useState<ChallanPurpose>('SALES_DISPATCH');
  const [partyName, setPartyName] = useState('');
  const [destination, setDestination] = useState('');
  const [phone, setPhone] = useState('');
  const [fromGodownId, setFromGodownId] = useState(godowns[0]?.id ?? 'MAIN');
  const [toGodownId, setToGodownId] = useState(godowns[1]?.id ?? '');
  const [vehicleNo, setVehicleNo] = useState('');
  const [driverName, setDriverName] = useState('');
  const [driverPhone, setDriverPhone] = useState('');
  const [transporter, setTransporter] = useState('');
  const [packages, setPackages] = useState('');
  const [itemDesc, setItemDesc] = useState('');
  const [itemQty, setItemQty] = useState('1');
  const [itemUnit, setItemUnit] = useState('Pcs');
  const [formErr, setFormErr] = useState('');

  // Mark Delivered modal state
  const [deliverTarget, setDeliverTarget] = useState<DeliveryChallan | null>(null);
  const [receiverName, setReceiverName] = useState('');
  const [receiverNote, setReceiverNote] = useState('');

  const challans = state.challans ?? [];
  const gatePasses = state.gatePasses ?? [];

  const handleSubmitChallan = (e: React.FormEvent) => {
    e.preventDefault();
    if (!onCreateChallan) return;
    setFormErr('');
    if (!partyName.trim()) {
      setFormErr(tx(language, 'Party / receiver name is required.', 'प्राप्तकर्ताको नाम आवश्यक छ।'));
      return;
    }
    const qty = Number(itemQty);
    if (!itemDesc.trim() || !Number.isFinite(qty) || qty <= 0) {
      setFormErr(tx(language, 'Enter item description and a positive quantity.', 'सामान विवरण र सही परिमाण राख्नुहोस्।'));
      return;
    }
    try {
      const created = onCreateChallan({
        dateAd: activeDateAd,
        purpose,
        partyName: partyName.trim(),
        partyAddress: destination.trim() || undefined,
        partyPhone: phone.trim() || undefined,
        fromGodownId: fromGodownId || undefined,
        toGodownId: purpose === 'STOCK_TRANSFER' ? toGodownId || undefined : undefined,
        vehicleNo: vehicleNo.trim() || undefined,
        driverName: driverName.trim() || undefined,
        driverPhone: driverPhone.trim() || undefined,
        transporterName: transporter.trim() || undefined,
        totalPackages: Number(packages) > 0 ? Number(packages) : undefined,
        lines: [
          {
            itemCode: 'ITEM-01',
            description: itemDesc.trim(),
            unit: itemUnit.trim() || 'Pcs',
            quantity: qty,
          },
        ],
      });
      setShowNewChallan(false);
      setPartyName('');
      setDestination('');
      setPhone('');
      setVehicleNo('');
      setDriverName('');
      setDriverPhone('');
      setTransporter('');
      setPackages('');
      setItemDesc('');
      setItemQty('1');
      if (created) setPrintingChallan(created);
    } catch (err) {
      setFormErr(err instanceof Error ? err.message : 'Unable to issue challan.');
    }
  };

  const handleIssueGpFromChallan = (dc: DeliveryChallan) => {
    if (!onCreateGatePass) return;
    const gp = onCreateGatePass({
      dateAd: activeDateAd,
      exitTime: new Date().toTimeString().slice(0, 5),
      purpose: dc.purpose,
      returnable: dc.purpose === 'RETURNABLE_SAMPLE',
      linkedChallanId: dc.id,
      partyName: dc.partyName,
      fromGodownId: dc.fromGodownId,
      destination: dc.deliveryInfo.destinationAddress || dc.partyAddress || dc.toGodownName || dc.partyName,
      vehicleNo: dc.deliveryInfo.vehicleNo,
      driverName: dc.deliveryInfo.driverName,
      driverPhone: dc.deliveryInfo.driverPhone,
      totalPackages: dc.totalPackages,
      lines: dc.lines.map((l) => ({
        itemCode: l.itemCode,
        description: l.description,
        unit: l.unit,
        quantity: l.quantity,
      })),
    });
    if (gp) setPrintingGatePass(gp);
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <SegmentedTabs
          value={subTab}
          onChange={setSubTab}
          ariaLabel={tx(language, 'Dispatch document views', 'चलानी र गेटपास')}
          items={[
            { id: 'challans', label: `${tx(language, 'Delivery Challans', 'डेलिभरी चलानी')} (${challans.length})` },
            { id: 'gatepasses', label: `${tx(language, 'Gate Passes', 'गेटपास')} (${gatePasses.length})` },
          ]}
        />
        {!readOnlyAuditor && onCreateChallan && (
          <Button size="sm" variant="primary" onClick={() => setShowNewChallan(true)}>
            <Plus className="w-3.5 h-3.5" aria-hidden="true" />
            {tx(language, 'New Challan', 'नयाँ चलानी')}
          </Button>
        )}
      </div>

      {subTab === 'challans' ? (
        <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg overflow-hidden">
          {challans.length === 0 ? (
            <EmptyState
              title={tx(language, 'No delivery challans issued yet.', 'हालसम्म कुनै चलानी बनाइएको छैन।')}
              description={tx(
                language,
                'Issue a challan directly from any Tax Invoice print preview, from an inter-godown transfer, or create a standalone dispatch challan.',
                'कर बीजक प्रिन्ट, गोदाम ट्रान्सफर, वा नयाँ चलानी बटनबाट डेलिभरी चलानी जारी गर्नुहोस्।'
              )}
              action={
                !readOnlyAuditor && onCreateChallan ? (
                  <Button size="sm" variant="primary" onClick={() => setShowNewChallan(true)}>
                    <Plus className="w-3.5 h-3.5" aria-hidden="true" />
                    {tx(language, 'Create Challan', 'चलानी बनाउनुहोस्')}
                  </Button>
                ) : undefined
              }
            />
          ) : (
            <div className="p-3 md:p-0">
              <DataTable
                caption={tx(language, 'Delivery challans', 'डेलिभरी चलानीहरू')}
                rows={challans}
                rowKey={(dc) => dc.id}
                emptyTitle={tx(language, 'No challans found.', 'कुनै चलानी भेटिएन।')}
                columns={[
                  {
                    key: 'no',
                    header: tx(language, 'Challan No', 'चलानी नं.'),
                    primary: true,
                    cell: (dc) => (
                      <div>
                        <p className="font-mono font-medium text-slate-900 dark:text-slate-100 whitespace-nowrap">{dc.challanNo}</p>
                        {dc.linkedBillNo && (
                          <p className="text-xs font-mono text-slate-500 dark:text-slate-400">{dc.linkedBillNo}</p>
                        )}
                      </div>
                    ),
                  },
                  {
                    key: 'date',
                    header: tx(language, 'Date (BS)', 'मिति'),
                    muted: true,
                    cell: (dc) => <span className="whitespace-nowrap">{formatBsDisplay(dc.dateBs, language)}</span>,
                  },
                  {
                    key: 'party',
                    header: tx(language, 'Receiver / Route', 'प्राप्तकर्ता / मार्ग'),
                    cell: (dc) => (
                      <div>
                        <p className="font-medium text-slate-900 dark:text-slate-100">{dc.partyName}</p>
                        <p className="text-xs text-slate-500 dark:text-slate-400">
                          {[dc.fromGodownName, dc.toGodownName || dc.deliveryInfo.destinationAddress]
                            .filter(Boolean)
                            .join(' → ')}
                        </p>
                      </div>
                    ),
                  },
                  {
                    key: 'vehicle',
                    header: tx(language, 'Vehicle / Driver', 'गाडी / चालक'),
                    hideOnMobile: true,
                    cell: (dc) => (
                      <div className="text-xs">
                        <p className="font-mono text-slate-800 dark:text-slate-200">{dc.deliveryInfo.vehicleNo || '-'}</p>
                        <p className="text-slate-500 dark:text-slate-400">{dc.deliveryInfo.driverName || '-'}</p>
                      </div>
                    ),
                  },
                  {
                    key: 'status',
                    header: tx(language, 'Status', 'अवस्था'),
                    cell: (dc) => (
                      <StatusLabel
                        tone={
                          dc.status === 'DELIVERED'
                            ? 'positive'
                            : dc.status === 'CANCELLED'
                              ? 'critical'
                              : 'caution'
                        }
                      >
                        {dc.status}
                      </StatusLabel>
                    ),
                  },
                  {
                    key: 'actions',
                    header: tx(language, 'Actions', 'कार्य'),
                    align: 'right',
                    cell: (dc) => (
                      <div className="inline-flex flex-wrap items-center justify-end gap-1.5">
                        <Button size="xs" variant="secondary" onClick={() => setPrintingChallan(dc)}>
                          <Printer className="w-3 h-3" aria-hidden="true" />
                          {tx(language, 'Print', 'प्रिन्ट')}
                        </Button>
                        {!readOnlyAuditor && onCreateGatePass && !dc.gatePassNo && dc.status !== 'CANCELLED' && (
                          <Button size="xs" variant="ghost" onClick={() => handleIssueGpFromChallan(dc)}>
                            <FileCheck2 className="w-3 h-3" aria-hidden="true" />
                            {tx(language, 'Gate Pass', 'गेटपास')}
                          </Button>
                        )}
                        {!readOnlyAuditor && onUpdateChallanStatus && dc.status !== 'DELIVERED' && dc.status !== 'CANCELLED' && (
                          <Button
                            size="xs"
                            variant="ghost"
                            onClick={() => {
                              setDeliverTarget(dc);
                              setReceiverName('');
                              setReceiverNote('');
                            }}
                          >
                            <CheckCircle2 className="w-3 h-3" aria-hidden="true" />
                            {tx(language, 'Delivered', 'डेलिभर्ड')}
                          </Button>
                        )}
                      </div>
                    ),
                  },
                ]}
              />
            </div>
          )}
        </section>
      ) : (
        <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg overflow-hidden">
          {gatePasses.length === 0 ? (
            <EmptyState
              title={tx(language, 'No gate passes issued yet.', 'हालसम्म कुनै गेटपास जारी भएको छैन।')}
              description={tx(
                language,
                'Issue a security gate pass from any Tax Invoice, Delivery Challan, or inter-godown stock transfer.',
                'कर बीजक, चलानी वा गोदाम ट्रान्सफरबाट सुरक्षा गेटपास जारी गर्नुहोस्।'
              )}
            />
          ) : (
            <div className="p-3 md:p-0">
              <DataTable
                caption={tx(language, 'Security gate passes', 'गेटपास सूची')}
                rows={gatePasses}
                rowKey={(gp) => gp.id}
                emptyTitle={tx(language, 'No gate passes found.', 'कुनै गेटपास भेटिएन।')}
                columns={[
                  {
                    key: 'no',
                    header: tx(language, 'Gate Pass', 'गेटपास नं.'),
                    primary: true,
                    cell: (gp) => (
                      <div>
                        <p className="font-mono font-medium text-slate-900 dark:text-slate-100 whitespace-nowrap">{gp.gatePassNo}</p>
                        <p className="text-xs font-mono text-slate-500 dark:text-slate-400">
                          {[gp.linkedBillNo, gp.linkedChallanNo].filter(Boolean).join(' · ') || gp.purpose}
                        </p>
                      </div>
                    ),
                  },
                  {
                    key: 'date',
                    header: tx(language, 'Date / Exit', 'मिति / समय'),
                    muted: true,
                    cell: (gp) => (
                      <span className="whitespace-nowrap">
                        {formatBsDisplay(gp.dateBs, language)}
                        {gp.exitTime ? ` · ${gp.exitTime}` : ''}
                      </span>
                    ),
                  },
                  {
                    key: 'dest',
                    header: tx(language, 'Party & Destination', 'पार्टी र गन्तव्य'),
                    cell: (gp) => (
                      <div>
                        <p className="font-medium text-slate-900 dark:text-slate-100">{gp.partyName}</p>
                        <p className="text-xs text-slate-500 dark:text-slate-400">{gp.destination}</p>
                      </div>
                    ),
                  },
                  {
                    key: 'type',
                    header: tx(language, 'Type', 'प्रकार'),
                    hideOnMobile: true,
                    cell: (gp) => (
                      <span className="text-xs text-slate-700 dark:text-slate-300">
                        {gp.returnable ? tx(language, 'Returnable', 'फिर्ता हुने') : tx(language, 'Non-Returnable', 'फिर्ता नहुने')}
                      </span>
                    ),
                  },
                  {
                    key: 'status',
                    header: tx(language, 'Status', 'अवस्था'),
                    cell: (gp) => (
                      <StatusLabel tone={gp.status === 'EXITED' || gp.status === 'RETURNED' ? 'positive' : 'caution'}>
                        {gp.status}
                      </StatusLabel>
                    ),
                  },
                  {
                    key: 'actions',
                    header: tx(language, 'Actions', 'कार्य'),
                    align: 'right',
                    cell: (gp) => (
                      <div className="inline-flex items-center gap-1.5">
                        <Button size="xs" variant="secondary" onClick={() => setPrintingGatePass(gp)}>
                          <Printer className="w-3 h-3" aria-hidden="true" />
                          {tx(language, 'Print', 'प्रिन्ट')}
                        </Button>
                        {!readOnlyAuditor && onUpdateGatePassStatus && gp.status === 'ISSUED' && (
                          <Button
                            size="xs"
                            variant="ghost"
                            onClick={() => onUpdateGatePassStatus({ gatePassId: gp.id, status: 'EXITED' })}
                          >
                            <Truck className="w-3 h-3" aria-hidden="true" />
                            {tx(language, 'Mark Exit', 'बाहिरियो')}
                          </Button>
                        )}
                      </div>
                    ),
                  },
                ]}
              />
            </div>
          )}
        </section>
      )}

      {/* Standalone Challan Composer Modal */}
      <Modal
        open={showNewChallan}
        onClose={() => setShowNewChallan(false)}
        labelledBy="new-challan-title"
        title={tx(language, 'Issue Delivery Challan', 'नयाँ डेलिभरी चलानी')}
      >
        <form onSubmit={handleSubmitChallan} className="space-y-3 text-xs">
          {formErr && (
            <p className="p-2 bg-rose-50 dark:bg-rose-950/50 border border-rose-200 dark:border-rose-800 text-rose-800 dark:text-rose-200 rounded">{formErr}</p>
          )}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            <div>
              <label htmlFor="dc-purpose" className="block font-medium text-slate-700 dark:text-slate-300 mb-1">
                {tx(language, 'Purpose', 'प्रयोजन')}
              </label>
              <select
                id="dc-purpose"
                value={purpose}
                onChange={(e) => setPurpose(e.target.value as ChallanPurpose)}
                className="w-full px-2.5 py-2 border border-slate-300 dark:border-slate-700 rounded bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100"
              >
                <option value="SALES_DISPATCH">Sales Dispatch</option>
                <option value="STOCK_TRANSFER">Inter-Godown Transfer</option>
                <option value="RETURNABLE_SAMPLE">Returnable Sample</option>
                <option value="JOB_WORK">Job Work / Repair</option>
              </select>
            </div>
            <div>
              <label htmlFor="dc-from" className="block font-medium text-slate-700 dark:text-slate-300 mb-1">
                {tx(language, 'From Store / Godown', 'कुन गोदामबाट')}
              </label>
              <select
                id="dc-from"
                value={fromGodownId}
                onChange={(e) => setFromGodownId(e.target.value)}
                className="w-full px-2.5 py-2 border border-slate-300 dark:border-slate-700 rounded bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100"
              >
                {godowns.map((g) => (
                  <option key={g.id} value={g.id}>{g.name}</option>
                ))}
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            <div>
              <label htmlFor="dc-party" className="block font-medium text-slate-700 dark:text-slate-300 mb-1">
                {tx(language, 'Receiver / Party Name', 'प्राप्तकर्ताको नाम')}
              </label>
              <input
                id="dc-party"
                value={partyName}
                onChange={(e) => setPartyName(e.target.value)}
                placeholder="e.g. Pokhara Branch Depot"
                className="w-full px-2.5 py-2 border border-slate-300 dark:border-slate-700 rounded bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100"
              />
            </div>
            <div>
              <label htmlFor="dc-dest" className="block font-medium text-slate-700 dark:text-slate-300 mb-1">
                {tx(language, 'Destination Address', 'ठेगाना / गन्तव्य')}
              </label>
              <input
                id="dc-dest"
                value={destination}
                onChange={(e) => setDestination(e.target.value)}
                placeholder="e.g. Prithvi Chowk, Pokhara"
                className="w-full px-2.5 py-2 border border-slate-300 dark:border-slate-700 rounded bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100"
              />
            </div>
          </div>

          {purpose === 'STOCK_TRANSFER' && godowns.length > 1 && (
            <div>
              <label htmlFor="dc-to" className="block font-medium text-slate-700 dark:text-slate-300 mb-1">
                {tx(language, 'To Godown', 'कुन गोदाममा')}
              </label>
              <select
                id="dc-to"
                value={toGodownId}
                onChange={(e) => setToGodownId(e.target.value)}
                className="w-full px-2.5 py-2 border border-slate-300 dark:border-slate-700 rounded bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100"
              >
                {godowns.map((g) => (
                  <option key={g.id} value={g.id}>{g.name}</option>
                ))}
              </select>
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
            <div>
              <label htmlFor="dc-veh" className="block font-medium text-slate-700 dark:text-slate-300 mb-1">
                {tx(language, 'Vehicle No', 'गाडी नं.')}
              </label>
              <input
                id="dc-veh"
                value={vehicleNo}
                onChange={(e) => setVehicleNo(e.target.value)}
                placeholder="Ba 2 Kha 4412"
                className="w-full px-2.5 py-2 border border-slate-300 dark:border-slate-700 rounded font-mono bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100"
              />
            </div>
            <div>
              <label htmlFor="dc-drv" className="block font-medium text-slate-700 dark:text-slate-300 mb-1">
                {tx(language, 'Driver Name', 'चालक')}
              </label>
              <input
                id="dc-drv"
                value={driverName}
                onChange={(e) => setDriverName(e.target.value)}
                placeholder="Ram Bahadur"
                className="w-full px-2.5 py-2 border border-slate-300 dark:border-slate-700 rounded bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100"
              />
            </div>
            <div>
              <label htmlFor="dc-pkg" className="block font-medium text-slate-700 dark:text-slate-300 mb-1">
                {tx(language, 'Packages / Cartons', 'पोका संख्या')}
              </label>
              <input
                id="dc-pkg"
                type="number"
                min="1"
                value={packages}
                onChange={(e) => setPackages(e.target.value)}
                placeholder="10"
                className="w-full px-2.5 py-2 border border-slate-300 dark:border-slate-700 rounded font-mono bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-4 gap-2.5">
            <div className="sm:col-span-2">
              <label htmlFor="dc-item" className="block font-medium text-slate-700 dark:text-slate-300 mb-1">
                {tx(language, 'Item Description', 'सामान विवरण')}
              </label>
              <input
                id="dc-item"
                value={itemDesc}
                onChange={(e) => setItemDesc(e.target.value)}
                placeholder="e.g. Basmati Rice 25kg Sacks"
                className="w-full px-2.5 py-2 border border-slate-300 dark:border-slate-700 rounded bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100"
              />
            </div>
            <div>
              <label htmlFor="dc-qty" className="block font-medium text-slate-700 dark:text-slate-300 mb-1">
                {tx(language, 'Qty', 'परिमाण')}
              </label>
              <input
                id="dc-qty"
                type="number"
                min="0.01"
                step="0.01"
                value={itemQty}
                onChange={(e) => setItemQty(e.target.value)}
                className="w-full px-2.5 py-2 border border-slate-300 dark:border-slate-700 rounded font-mono bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100"
              />
            </div>
            <div>
              <label htmlFor="dc-unit" className="block font-medium text-slate-700 dark:text-slate-300 mb-1">
                {tx(language, 'Unit', 'एकाइ')}
              </label>
              <input
                id="dc-unit"
                value={itemUnit}
                onChange={(e) => setItemUnit(e.target.value)}
                className="w-full px-2.5 py-2 border border-slate-300 dark:border-slate-700 rounded bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100"
              />
            </div>
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" size="sm" variant="secondary" onClick={() => setShowNewChallan(false)}>
              {tx(language, 'Cancel', 'रद्द')}
            </Button>
            <Button type="submit" size="sm" variant="primary">
              {tx(language, 'Issue & Print', 'जारी र प्रिन्ट')}
            </Button>
          </div>
        </form>
      </Modal>

      {/* Mark Delivered Modal */}
      <Modal
        open={Boolean(deliverTarget)}
        onClose={() => setDeliverTarget(null)}
        labelledBy="mark-delivered-title"
        title={tx(language, 'Confirm Delivery Receipt', 'डेलिभरी प्राप्त पुष्टि')}
      >
        <div className="space-y-3 text-xs">
          <p className="text-slate-600 dark:text-slate-400">
            {deliverTarget?.challanNo} — {deliverTarget?.partyName}
          </p>
          <div>
            <label htmlFor="dc-recv-name" className="block font-medium text-slate-700 dark:text-slate-300 mb-1">
              {tx(language, 'Received By Name', 'प्राप्त गर्नेको नाम')}
            </label>
            <input
              id="dc-recv-name"
              value={receiverName}
              onChange={(e) => setReceiverName(e.target.value)}
              placeholder="e.g. Hari Sharma"
              className="w-full px-2.5 py-2 border border-slate-300 dark:border-slate-700 rounded bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100"
            />
          </div>
          <div>
            <label htmlFor="dc-recv-note" className="block font-medium text-slate-700 dark:text-slate-300 mb-1">
              {tx(language, 'Delivery Remark (Optional)', 'टिप्पणी (ऐच्छिक)')}
            </label>
            <input
              id="dc-recv-note"
              value={receiverNote}
              onChange={(e) => setReceiverNote(e.target.value)}
              placeholder="Received intact"
              className="w-full px-2.5 py-2 border border-slate-300 dark:border-slate-700 rounded bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100"
            />
          </div>
          <div className="flex justify-end gap-2 pt-1">
            <Button size="sm" variant="secondary" onClick={() => setDeliverTarget(null)}>
              {tx(language, 'Cancel', 'रद्द')}
            </Button>
            <Button
              size="sm"
              variant="primary"
              onClick={() => {
                if (deliverTarget && onUpdateChallanStatus) {
                  onUpdateChallanStatus({
                    challanId: deliverTarget.id,
                    status: 'DELIVERED',
                    receivedByName: receiverName.trim() || undefined,
                    receivedNote: receiverNote.trim() || undefined,
                  });
                }
                setDeliverTarget(null);
              }}
            >
              {tx(language, 'Confirm Delivered', 'डेलिभर्ड पुष्टि')}
            </Button>
          </div>
        </div>
      </Modal>

      <DispatchPrintModal
        company={state.company}
        challan={printingChallan}
        gatePass={printingGatePass}
        language={language}
        onClose={() => {
          setPrintingChallan(null);
          setPrintingGatePass(null);
        }}
      />
    </div>
  );
};
