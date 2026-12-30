import React, { useMemo, useState } from 'react';
import { ArrowRightLeft, Building2, Plus } from 'lucide-react';
import { formatNpr, resolveActiveDateAd } from '../../core/bikramSambat';
import { tx } from '../../core/i18n';
import {
  computeBranchStockSummary,
  getGodownList,
  getItemGodownStockMap,
  type DispatchTransferVoucherInput,
  type ReceiveTransferVoucherInput,
} from '../../core/irdEngine';
import { parseStrictAmount } from '../../core/money';
import type { GodownKind, InventoryItem, KoshLedgerState, Language, StockTransferVoucher } from '../../core/types';
import { Button, DataTable, SelectField, StatusLabel, TextField, type DataTableColumn } from '../ui';
import { TransferVoucherSection } from './TransferVoucherSection';

const GODOWN_KIND_LABELS: Record<GodownKind, { en: string; ne: string }> = {
  RETAIL_STORE: { en: 'Retail Store', ne: 'खुद्रा पसल' },
  MAIN_GODOWN: { en: 'Main Godown', ne: 'मुख्य गोदाम' },
  BRANCH_DEPOT: { en: 'Branch Depot', ne: 'शाखा गोदाम' },
  TRANSIT_HOLD: { en: 'Transit / Hold', ne: 'ट्रान्जिट' },
};

interface GodownsPanelProps {
  state: KoshLedgerState;
  language?: Language;
  readOnlyAuditor?: boolean;
  onAddGodown?: (input: {
    name: string;
    location?: string;
    code?: string;
    kind?: GodownKind;
    managerName?: string;
    phone?: string;
  }) => void;
  onTransferGodown?: (input: {
    itemId: string;
    fromGodownId: string;
    toGodownId: string;
    qty: number;
    dateAd: string;
    note?: string;
  }) => string | void;
  onIssueTransferChallan?: (input: {
    itemId: string;
    fromGodownId: string;
    toGodownId: string;
    qty: number;
    note?: string;
  }) => void;
  onDispatchTransferVoucher?: (input: DispatchTransferVoucherInput) => StockTransferVoucher | void;
  onReceiveTransferVoucher?: (input: ReceiveTransferVoucherInput) => StockTransferVoucher | void;
  onCancelTransferVoucher?: (voucherId: string, reason?: string) => StockTransferVoucher | void;
}

export const GodownsPanel: React.FC<GodownsPanelProps> = ({
  state,
  language = 'en',
  readOnlyAuditor = false,
  onAddGodown,
  onTransferGodown,
  onIssueTransferChallan,
  onDispatchTransferVoucher,
  onReceiveTransferVoucher,
  onCancelTransferVoucher,
}) => {
  const godowns = useMemo(() => getGodownList(state), [state]);
  const branchSummary = useMemo(() => computeBranchStockSummary(state), [state]);
  const [branchLensId, setBranchLensId] = useState<string>('ALL');
  const activeDateAd = resolveActiveDateAd(state.company.activeDateAd);

  const [newName, setNewName] = useState('');
  const [newLocation, setNewLocation] = useState('');
  const [newCode, setNewCode] = useState('');
  const [newKind, setNewKind] = useState<GodownKind>('BRANCH_DEPOT');
  const [newManager, setNewManager] = useState('');
  const [newPhone, setNewPhone] = useState('');
  const [godownErr, setGodownErr] = useState('');
  const [godownMsg, setGodownMsg] = useState('');
  const [lastTransfer, setLastTransfer] = useState<{
    itemId: string;
    fromGodownId: string;
    toGodownId: string;
    qty: number;
    note?: string;
    ref?: string;
  } | null>(null);

  const [trItemId, setTrItemId] = useState(state.inventory[0]?.id ?? '');
  const [trFromId, setTrFromId] = useState(godowns[0]?.id ?? 'MAIN');
  const [trToId, setTrToId] = useState(godowns[1]?.id ?? godowns[0]?.id ?? 'MAIN');
  const [trQty, setTrQty] = useState('1');
  const [trNote, setTrNote] = useState('');
  const [trErr, setTrErr] = useState('');
  const [trMsg, setTrMsg] = useState('');

  const effectiveItemId = state.inventory.some((i) => i.id === trItemId)
    ? trItemId
    : state.inventory[0]?.id ?? '';
  const effectiveFromId = godowns.some((g) => g.id === trFromId)
    ? trFromId
    : godowns[0]?.id ?? 'MAIN';
  const effectiveToId = godowns.some((g) => g.id === trToId)
    ? trToId
    : godowns.find((g) => g.id !== effectiveFromId)?.id ?? effectiveFromId;

  const statsByGodown = useMemo(() => {
    const totals: Record<string, { units: number; value: number; skuCount: number }> = {};
    for (const g of godowns) totals[g.id] = { units: 0, value: 0, skuCount: 0 };
    for (const item of state.inventory) {
      const map = getItemGodownStockMap(item, godowns);
      for (const g of godowns) {
        const q = map[g.id] ?? 0;
        totals[g.id].units += q;
        totals[g.id].value += q * item.weightedAvgCost;
        if (q > 0) totals[g.id].skuCount += 1;
      }
    }
    return totals;
  }, [state.inventory, godowns]);

  const handleCreateGodown = (e: React.FormEvent) => {
    e.preventDefault();
    if (!onAddGodown) return;
    setGodownErr('');
    setGodownMsg('');
    try {
      const createdName = newName.trim();
      onAddGodown({
        name: createdName,
        location: newLocation.trim() || undefined,
        code: newCode.trim() || undefined,
        kind: newKind,
        managerName: newManager.trim() || undefined,
        phone: newPhone.trim() || undefined,
      });
      setNewName('');
      setNewLocation('');
      setNewCode('');
      setNewManager('');
      setNewPhone('');
      setGodownMsg(
        tx(
          language,
          `Added store/godown "${createdName}".`,
          `गोदाम "${createdName}" थपियो।`
        )
      );
    } catch (err) {
      setGodownErr(
        err instanceof Error
          ? err.message
          : tx(language, 'Unable to add godown.', 'गोदाम थप्न सकिएन।')
      );
    }
  };

  const handleTransfer = (e: React.FormEvent) => {
    e.preventDefault();
    if (!onTransferGodown) return;
    setTrErr('');
    setTrMsg('');
    const parsedQty = parseStrictAmount(trQty, { allowZero: false, maxDecimals: 4 });
    if (!parsedQty.ok) {
      setTrErr(tx(language, `Transfer quantity: ${parsedQty.error}`, `ट्रान्सफर परिमाण: ${parsedQty.error}`));
      return;
    }
    try {
      const transferNote = trNote.trim() || undefined;
      const ref = onTransferGodown({
        itemId: effectiveItemId,
        fromGodownId: effectiveFromId,
        toGodownId: effectiveToId,
        qty: parsedQty.value,
        dateAd: activeDateAd,
        note: transferNote,
      });
      setLastTransfer({
        itemId: effectiveItemId,
        fromGodownId: effectiveFromId,
        toGodownId: effectiveToId,
        qty: parsedQty.value,
        note: transferNote,
        ref: typeof ref === 'string' ? ref : undefined,
      });
      setTrQty('1');
      setTrNote('');
      setTrMsg(
        tx(
          language,
          'Stock transferred cleanly (GL 1300 valuation unchanged).',
          'गोदाम स्टक ट्रान्सफर सफल भयो (GL 1300 मूल्य यथावत छ)।'
        )
      );
    } catch (err) {
      setTrErr(
        err instanceof Error
          ? err.message
          : tx(language, 'Unable to transfer stock.', 'स्टक ट्रान्सफर गर्न सकिएन।')
      );
    }
  };

  const matrixColumns: DataTableColumn<InventoryItem>[] = [
    {
      key: 'sku',
      header: tx(language, 'SKU & Item', 'SKU र सामान'),
      primary: true,
        cell: (item) => (
        <div>
          <p className="font-medium text-ink-primary">{item.name}</p>
          <p className="text-xs font-mono text-ink-muted">
            {item.sku} · {item.unit}
          </p>
        </div>
      ),
    },
    ...godowns.map(
      (g): DataTableColumn<InventoryItem> => ({
        key: `gd_${g.id}`,
        header: g.name,
        align: 'right',
        numeric: true,
        cell: (item) => {
          const map = getItemGodownStockMap(item, godowns);
          const qty = map[g.id] ?? 0;
          return (
            <span className={qty > 0 ? 'font-mono font-medium text-ink-primary' : 'font-mono text-ink-muted'}>
              {qty}
            </span>
          );
        },
      })
    ),
    {
      key: 'total',
      header: tx(language, 'Total Qty', 'जम्मा मौज्दात'),
      align: 'right',
      numeric: true,
      cell: (item) => (
        <span className="font-mono font-semibold text-ink-primary">
          {item.stockQty} {item.unit}
        </span>
      ),
    },
  ];

  return (
    <section
      id="godown-management-card"
      className="bg-surface-panel border border-border-hairline rounded-lg overflow-hidden"
    >
      <div className="px-5 py-3.5 border-b border-border-hairline flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Building2 className="w-4 h-4 text-ink-muted" aria-hidden="true" />
          <div>
            <h3 className="text-sm font-semibold text-ink-primary">
              {tx(
                language,
                'Multi-Godown / Warehouse Stock & Inter-Store Transfers',
                'बहु-गोदाम स्टक र आन्तरिक ट्रान्सफर'
              )}
            </h3>
            <p className="text-xs text-ink-muted">
              {tx(
                language,
                'Track physical stock across shops and warehouses; inter-godown transfers preserve total Inventory GL 1300 valuation.',
                'पसल र गोदाम अनुसार भौतिक मौज्दात ट्र्याक गर्नुहोस्; आन्तरिक ट्रान्सफरले कुल मौज्दात मूल्य (GL 1300) परिवर्तन गर्दैन।'
              )}
            </p>
          </div>
        </div>
        <StatusLabel tone="neutral" showIcon={false}>
          {godowns.length} {tx(language, 'Godowns Active', 'गोदाम सक्रिय')}
        </StatusLabel>
      </div>

      <div className="p-4 sm:p-5 space-y-5">
        {/* Branch Stock Lens Filter */}
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-1.5">
            <Button
              type="button"
              size="xs"
              variant={branchLensId === 'ALL' ? 'primary' : 'subtle'}
              onClick={() => setBranchLensId('ALL')}
            >
              {tx(language, 'All Branches', 'सबै शाखा')}
            </Button>
            {godowns.map((g) => (
              <Button
                key={g.id}
                type="button"
                size="xs"
                variant={branchLensId === g.id ? 'primary' : 'subtle'}
                onClick={() => setBranchLensId(g.id)}
              >
                {g.name}
              </Button>
            ))}
          </div>
        </div>

        {/* Active Godowns Strip */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
          {godowns
            .filter((g) => branchLensId === 'ALL' || g.id === branchLensId)
            .map((g) => {
            const bSummary = branchSummary.find((b) => b.godownId === g.id);
            const st = statsByGodown[g.id] ?? { units: 0, value: 0, skuCount: 0 };
            const kindMeta = g.kind ? GODOWN_KIND_LABELS[g.kind] : null;
            return (
              <div key={g.id} className="p-3 border border-border-hairline rounded-md bg-surface-muted space-y-1">
                <div className="flex items-start justify-between gap-2">
                  <p className="text-xs font-semibold text-ink-primary truncate">{g.name}</p>
                  {g.code && <span className="text-xs font-mono text-ink-muted shrink-0">{g.code}</span>}
                </div>
                <p className="text-xs text-ink-muted truncate">
                  {[kindMeta ? tx(language, kindMeta.en, kindMeta.ne) : null, g.location || g.id]
                    .filter(Boolean)
                    .join(' · ')}
                </p>
                {g.managerName && (
                  <p className="text-xs text-ink-muted truncate">
                    {g.managerName}
                    {g.phone ? ` · ${g.phone}` : ''}
                  </p>
                )}
                <div className="pt-1 flex items-baseline justify-between gap-2">
                  <p className="text-sm font-semibold font-mono tabular-nums text-ink-primary">
                    {st.units} {tx(language, 'units', 'एकाइ')}
                  </p>
                  <p className="text-xs font-mono tabular-nums text-ink-secondary">
                    {formatNpr(st.value, false, language)}
                  </p>
                </div>
                {bSummary && (bSummary.inTransitInboundUnits > 0 || bSummary.inTransitOutboundUnits > 0) && (
                  <p className="text-xs font-mono text-status-caution">
                    {bSummary.inTransitInboundUnits > 0 ? `+${bSummary.inTransitInboundUnits} in ` : ''}
                    {bSummary.inTransitOutboundUnits > 0 ? `${bSummary.inTransitOutboundUnits} out (transit)` : ''}
                  </p>
                )}
              </div>
            );
          })}
        </div>

        {/* Add Godown + Stock Transfer Forms */}
        {(onAddGodown || onTransferGodown) && (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
            {onAddGodown && (
              <form
                onSubmit={handleCreateGodown}
                className="lg:col-span-5 p-4 border border-border-hairline rounded-md space-y-3 text-xs"
              >
                <div className="font-semibold text-ink-primary flex items-center gap-1.5">
                  <Plus className="w-3.5 h-3.5 text-ink-muted" aria-hidden="true" />
                  {tx(language, 'Add New Godown / Branch Store', 'नयाँ गोदाम / शाखा थप्नुहोस्')}
                </div>
                {godownErr && (
                  <p className="p-2 bg-status-critical-soft border border-status-critical-border text-status-critical rounded">{godownErr}</p>
                )}
                {godownMsg && (
                  <p className="p-2 bg-status-positive-soft border border-status-positive-border text-status-positive rounded">{godownMsg}</p>
                )}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  <TextField
                    id="gd-name"
                    label={tx(language, 'Godown Name', 'गोदामको नाम')}
                    type="text"
                    value={newName}
                    disabled={readOnlyAuditor}
                    onChange={(e) => setNewName(e.target.value)}
                    placeholder={tx(language, 'e.g. Kalanki Depot', 'उदा. कलंकी गोदाम')}
                  />
                  <TextField
                    id="gd-loc"
                    label={tx(language, 'Location (Optional)', 'ठेगाना (ऐच्छिक)')}
                    type="text"
                    value={newLocation}
                    disabled={readOnlyAuditor}
                    onChange={(e) => setNewLocation(e.target.value)}
                    placeholder={tx(language, 'Ring Road, KTM', 'रिङरोड, काठमाडौँ')}
                  />
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  <SelectField
                    id="gd-kind"
                    label={tx(language, 'Location Type', 'प्रकार')}
                    value={newKind}
                    disabled={readOnlyAuditor}
                    onChange={(e) => setNewKind(e.target.value as GodownKind)}
                  >
                    <option value="RETAIL_STORE">Retail Store / Counter</option>
                    <option value="MAIN_GODOWN">Main Godown / Warehouse</option>
                    <option value="BRANCH_DEPOT">Branch Depot</option>
                    <option value="TRANSIT_HOLD">Transit / Hold</option>
                  </SelectField>
                  <TextField
                    id="gd-code"
                    label={tx(language, 'Short Code', 'कोड')}
                    type="text"
                    value={newCode}
                    disabled={readOnlyAuditor}
                    onChange={(e) => setNewCode(e.target.value)}
                    placeholder="KLK-01"
                    className="font-mono"
                  />
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  <TextField
                    id="gd-mgr"
                    label={tx(language, 'Storekeeper (Optional)', 'स्टोरकिपर')}
                    type="text"
                    value={newManager}
                    disabled={readOnlyAuditor}
                    onChange={(e) => setNewManager(e.target.value)}
                    placeholder="Sita Rai"
                  />
                  <TextField
                    id="gd-phone"
                    label={tx(language, 'Phone (Optional)', 'फोन')}
                    type="text"
                    value={newPhone}
                    disabled={readOnlyAuditor}
                    onChange={(e) => setNewPhone(e.target.value)}
                    placeholder="9841000000"
                    className="font-mono"
                  />
                </div>
                <Button type="submit" size="xs" variant="secondary" disabled={readOnlyAuditor}>
                  <Plus className="w-3 h-3" aria-hidden="true" />
                  {tx(language, 'Add Store / Godown', 'गोदाम थप्नुहोस्')}
                </Button>
              </form>
            )}

            {onTransferGodown && (
              <form
                onSubmit={handleTransfer}
                className="lg:col-span-7 p-4 border border-border-hairline rounded-md space-y-3 text-xs"
              >
                <div className="font-semibold text-ink-primary flex items-center gap-1.5">
                  <ArrowRightLeft className="w-3.5 h-3.5 text-ink-muted" aria-hidden="true" />
                  {tx(language, 'Transfer Stock Between Godowns', 'गोदामहरू बीच स्टक ट्रान्सफर')}
                </div>
                {trErr && (
                  <p className="p-2 bg-status-critical-soft border border-status-critical-border text-status-critical rounded">{trErr}</p>
                )}
                {trMsg && (
                  <div className="p-2 bg-status-positive-soft border border-status-positive-border text-status-positive rounded flex flex-wrap items-center justify-between gap-2">
                    <span>{trMsg}</span>
                    {onIssueTransferChallan && lastTransfer && (
                      <Button
                        type="button"
                        size="xs"
                        variant="secondary"
                        onClick={() => onIssueTransferChallan(lastTransfer)}
                      >
                        {tx(language, 'Issue Transfer Challan', 'ट्रान्सफर चलानी बनाउनुहोस्')}
                      </Button>
                    )}
                  </div>
                )}
                <div className="grid grid-cols-1 sm:grid-cols-4 gap-2.5">
                  <div className="sm:col-span-2">
                    <SelectField
                      id="tr-item"
                      label={tx(language, 'Product SKU', 'सामान (SKU)')}
                      value={effectiveItemId}
                      disabled={readOnlyAuditor}
                      onChange={(e) => setTrItemId(e.target.value)}
                    >
                      {state.inventory.map((i) => (
                        <option key={i.id} value={i.id}>
                          {i.sku} · {i.name} ({i.stockQty} {i.unit})
                        </option>
                      ))}
                    </SelectField>
                  </div>
                  <SelectField
                    id="tr-from"
                    label={tx(language, 'From Godown', 'कुन गोदामबाट')}
                    value={effectiveFromId}
                    disabled={readOnlyAuditor}
                    onChange={(e) => setTrFromId(e.target.value)}
                  >
                    {godowns.map((g) => (
                      <option key={g.id} value={g.id}>
                        {g.name}
                      </option>
                    ))}
                  </SelectField>
                  <SelectField
                    id="tr-to"
                    label={tx(language, 'To Godown', 'कुन गोदाममा')}
                    value={effectiveToId}
                    disabled={readOnlyAuditor}
                    onChange={(e) => setTrToId(e.target.value)}
                  >
                    {godowns.map((g) => (
                      <option key={g.id} value={g.id}>
                        {g.name}
                      </option>
                    ))}
                  </SelectField>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-4 gap-2.5 items-end">
                  <TextField
                    id="tr-qty"
                    label={tx(language, 'Transfer Qty', 'परिमाण')}
                    type="number"
                    min="0.01"
                    step="0.01"
                    value={trQty}
                    disabled={readOnlyAuditor}
                    onChange={(e) => setTrQty(e.target.value)}
                    className="font-mono"
                  />
                  <div className="sm:col-span-2">
                    <TextField
                      id="tr-note"
                      label={tx(language, 'Challan / Transfer Note', 'चलानी / टिप्पणी')}
                      type="text"
                      value={trNote}
                      disabled={readOnlyAuditor}
                      onChange={(e) => setTrNote(e.target.value)}
                      placeholder={tx(language, 'e.g. Dispatch to counter', 'उदा. काउन्टरमा पठाइएको')}
                    />
                  </div>
                  <Button
                    type="submit"
                    size="sm"
                    variant="primary"
                    disabled={readOnlyAuditor || godowns.length < 2 || state.inventory.length === 0}
                    className="min-h-11 w-full whitespace-nowrap"
                  >
                    <ArrowRightLeft className="w-3.5 h-3.5" aria-hidden="true" />
                    {tx(language, 'Transfer Stock', 'स्टक सार्नुहोस्')}
                  </Button>
                </div>
                {godowns.length < 2 && (
                  <p className="text-xs text-ink-muted">
                    {tx(
                      language,
                      'Add at least one second godown to move stock between storage locations.',
                      'गोदामहरू बीच स्टक सार्न कम्तीमा एक अर्को गोदाम थप्नुहोस्।'
                    )}
                  </p>
                )}
              </form>
            )}
          </div>
        )}

        {/* Per-SKU Godown Breakdown Matrix */}
        <DataTable
          size="xs"
          caption={tx(language, 'Stock breakdown by godown', 'गोदाम अनुसार स्टक विवरण')}
          rows={
            branchLensId === 'ALL'
              ? state.inventory
              : state.inventory.filter(
                  (item) => (getItemGodownStockMap(item, godowns)[branchLensId] ?? 0) > 0
                )
          }
          rowKey={(item) => item.id}
          emptyTitle={tx(language, 'No inventory items in this branch filter.', 'यस शाखामा कुनै स्टक सामान भेटिएन।')}
          columns={matrixColumns}
        />

        <TransferVoucherSection
          state={state}
          language={language}
          readOnlyAuditor={readOnlyAuditor}
          onDispatchTransferVoucher={onDispatchTransferVoucher}
          onReceiveTransferVoucher={onReceiveTransferVoucher}
          onCancelTransferVoucher={onCancelTransferVoucher}
        />
      </div>
    </section>
  );
};
