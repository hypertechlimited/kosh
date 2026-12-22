import React, { useMemo, useState } from 'react';
import { ArrowRightLeft, Building2, Plus } from 'lucide-react';
import { formatNpr } from '../../core/bikramSambat';
import { tx } from '../../core/i18n';
import { getGodownList, getItemGodownStockMap } from '../../core/irdEngine';
import { parseStrictAmount } from '../../core/money';
import type { GodownKind, InventoryItem, KoshLedgerState, Language } from '../../core/types';
import { Button, DataTable, StatusLabel, type DataTableColumn } from '../ui';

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
}

export const GodownsPanel: React.FC<GodownsPanelProps> = ({
  state,
  language = 'en',
  readOnlyAuditor = false,
  onAddGodown,
  onTransferGodown,
  onIssueTransferChallan,
}) => {
  const godowns = useMemo(() => getGodownList(state), [state]);
  const activeDateAd = state.company.activeDateAd ?? '2026-12-17';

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
          <p className="font-medium text-slate-900 dark:text-slate-100">{item.name}</p>
          <p className="text-xs font-mono text-slate-500 dark:text-slate-400">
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
            <span className={qty > 0 ? 'font-mono font-medium text-slate-900 dark:text-slate-100' : 'font-mono text-slate-400 dark:text-slate-500'}>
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
        <span className="font-mono font-semibold text-teal-800 dark:text-teal-300">
          {item.stockQty} {item.unit}
        </span>
      ),
    },
  ];

  return (
    <section
      id="godown-management-card"
      className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg overflow-hidden"
    >
      <div className="px-5 py-3.5 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Building2 className="w-4 h-4 text-teal-700 dark:text-teal-400" aria-hidden="true" />
          <div>
            <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              {tx(
                language,
                'Multi-Godown / Warehouse Stock & Inter-Store Transfers',
                'बहु-गोदाम स्टक र आन्तरिक ट्रान्सफर'
              )}
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400">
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
        {/* Active Godowns Strip */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
          {godowns.map((g) => {
            const st = statsByGodown[g.id] ?? { units: 0, value: 0, skuCount: 0 };
            const kindMeta = g.kind ? GODOWN_KIND_LABELS[g.kind] : null;
            return (
              <div key={g.id} className="p-3 border border-slate-200 dark:border-slate-700 rounded-md bg-slate-50 dark:bg-slate-800/60 space-y-1">
                <div className="flex items-start justify-between gap-2">
                  <p className="text-xs font-semibold text-slate-900 dark:text-slate-100 truncate">{g.name}</p>
                  {g.code && <span className="text-xs font-mono text-slate-500 dark:text-slate-400 shrink-0">{g.code}</span>}
                </div>
                <p className="text-xs text-slate-500 dark:text-slate-400 truncate">
                  {[kindMeta ? tx(language, kindMeta.en, kindMeta.ne) : null, g.location || g.id]
                    .filter(Boolean)
                    .join(' · ')}
                </p>
                {g.managerName && (
                  <p className="text-xs text-slate-500 dark:text-slate-400 truncate">
                    {g.managerName}
                    {g.phone ? ` · ${g.phone}` : ''}
                  </p>
                )}
                <div className="pt-1 flex items-baseline justify-between gap-2">
                  <p className="text-sm font-semibold font-mono tabular-nums text-teal-800 dark:text-teal-300">
                    {st.units} {tx(language, 'units', 'एकाइ')}
                  </p>
                  <p className="text-xs font-mono tabular-nums text-slate-600 dark:text-slate-400">
                    {formatNpr(st.value, false, language)}
                  </p>
                </div>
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
                className="lg:col-span-5 p-4 border border-slate-200 dark:border-slate-800 rounded-md space-y-3 text-xs"
              >
                <div className="font-semibold text-slate-900 dark:text-slate-100 flex items-center gap-1.5">
                  <Plus className="w-3.5 h-3.5 text-teal-700 dark:text-teal-400" aria-hidden="true" />
                  {tx(language, 'Add New Godown / Branch Store', 'नयाँ गोदाम / शाखा थप्नुहोस्')}
                </div>
                {godownErr && (
                  <p className="p-2 bg-rose-50 dark:bg-rose-950/50 border border-rose-200 dark:border-rose-800 text-rose-800 dark:text-rose-200 rounded">{godownErr}</p>
                )}
                {godownMsg && (
                  <p className="p-2 bg-emerald-50 dark:bg-emerald-950/50 border border-emerald-200 dark:border-emerald-800 text-emerald-800 dark:text-emerald-200 rounded">{godownMsg}</p>
                )}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  <div>
                    <label htmlFor="gd-name" className="block font-medium text-slate-700 dark:text-slate-300 mb-1">
                      {tx(language, 'Godown Name', 'गोदामको नाम')}
                    </label>
                    <input
                      id="gd-name"
                      type="text"
                      value={newName}
                      disabled={readOnlyAuditor}
                      onChange={(e) => setNewName(e.target.value)}
                      placeholder={tx(language, 'e.g. Kalanki Depot', 'उदा. कलंकी गोदाम')}
                      className="w-full px-2.5 py-1.5 border border-slate-300 dark:border-slate-700 rounded bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 disabled:bg-slate-100 dark:disabled:bg-slate-800"
                    />
                  </div>
                  <div>
                    <label htmlFor="gd-loc" className="block font-medium text-slate-700 dark:text-slate-300 mb-1">
                      {tx(language, 'Location (Optional)', 'ठेगाना (ऐच्छिक)')}
                    </label>
                    <input
                      id="gd-loc"
                      type="text"
                      value={newLocation}
                      disabled={readOnlyAuditor}
                      onChange={(e) => setNewLocation(e.target.value)}
                      placeholder={tx(language, 'Ring Road, KTM', 'रिङरोड, काठमाडौँ')}
                      className="w-full px-2.5 py-1.5 border border-slate-300 dark:border-slate-700 rounded bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 disabled:bg-slate-100 dark:disabled:bg-slate-800"
                    />
                  </div>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  <div>
                    <label htmlFor="gd-kind" className="block font-medium text-slate-700 dark:text-slate-300 mb-1">
                      {tx(language, 'Location Type', 'प्रकार')}
                    </label>
                    <select
                      id="gd-kind"
                      value={newKind}
                      disabled={readOnlyAuditor}
                      onChange={(e) => setNewKind(e.target.value as GodownKind)}
                      className="w-full px-2.5 py-1.5 border border-slate-300 dark:border-slate-700 rounded bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 disabled:bg-slate-100 dark:disabled:bg-slate-800"
                    >
                      <option value="RETAIL_STORE">Retail Store / Counter</option>
                      <option value="MAIN_GODOWN">Main Godown / Warehouse</option>
                      <option value="BRANCH_DEPOT">Branch Depot</option>
                      <option value="TRANSIT_HOLD">Transit / Hold</option>
                    </select>
                  </div>
                  <div>
                    <label htmlFor="gd-code" className="block font-medium text-slate-700 dark:text-slate-300 mb-1">
                      {tx(language, 'Short Code', 'कोड')}
                    </label>
                    <input
                      id="gd-code"
                      type="text"
                      value={newCode}
                      disabled={readOnlyAuditor}
                      onChange={(e) => setNewCode(e.target.value)}
                      placeholder="KLK-01"
                      className="w-full px-2.5 py-1.5 border border-slate-300 dark:border-slate-700 rounded font-mono bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 disabled:bg-slate-100 dark:disabled:bg-slate-800"
                    />
                  </div>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  <div>
                    <label htmlFor="gd-mgr" className="block font-medium text-slate-700 dark:text-slate-300 mb-1">
                      {tx(language, 'Storekeeper (Optional)', 'स्टोरकिपर')}
                    </label>
                    <input
                      id="gd-mgr"
                      type="text"
                      value={newManager}
                      disabled={readOnlyAuditor}
                      onChange={(e) => setNewManager(e.target.value)}
                      placeholder="Sita Rai"
                      className="w-full px-2.5 py-1.5 border border-slate-300 dark:border-slate-700 rounded bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 disabled:bg-slate-100 dark:disabled:bg-slate-800"
                    />
                  </div>
                  <div>
                    <label htmlFor="gd-phone" className="block font-medium text-slate-700 dark:text-slate-300 mb-1">
                      {tx(language, 'Phone (Optional)', 'फोन')}
                    </label>
                    <input
                      id="gd-phone"
                      type="text"
                      value={newPhone}
                      disabled={readOnlyAuditor}
                      onChange={(e) => setNewPhone(e.target.value)}
                      placeholder="9841000000"
                      className="w-full px-2.5 py-1.5 border border-slate-300 dark:border-slate-700 rounded font-mono bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 disabled:bg-slate-100 dark:disabled:bg-slate-800"
                    />
                  </div>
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
                className="lg:col-span-7 p-4 border border-slate-200 dark:border-slate-800 rounded-md space-y-3 text-xs"
              >
                <div className="font-semibold text-slate-900 dark:text-slate-100 flex items-center gap-1.5">
                  <ArrowRightLeft className="w-3.5 h-3.5 text-teal-700 dark:text-teal-400" aria-hidden="true" />
                  {tx(language, 'Transfer Stock Between Godowns', 'गोदामहरू बीच स्टक ट्रान्सफर')}
                </div>
                {trErr && (
                  <p className="p-2 bg-rose-50 dark:bg-rose-950/50 border border-rose-200 dark:border-rose-800 text-rose-800 dark:text-rose-200 rounded">{trErr}</p>
                )}
                {trMsg && (
                  <div className="p-2 bg-emerald-50 dark:bg-emerald-950/50 border border-emerald-200 dark:border-emerald-800 text-emerald-800 dark:text-emerald-200 rounded flex flex-wrap items-center justify-between gap-2">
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
                    <label htmlFor="tr-item" className="block font-medium text-slate-700 dark:text-slate-300 mb-1">
                      {tx(language, 'Product SKU', 'सामान (SKU)')}
                    </label>
                    <select
                      id="tr-item"
                      value={effectiveItemId}
                      disabled={readOnlyAuditor}
                      onChange={(e) => setTrItemId(e.target.value)}
                      className="w-full px-2.5 py-1.5 border border-slate-300 dark:border-slate-700 rounded bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 disabled:bg-slate-100 dark:disabled:bg-slate-800"
                    >
                      {state.inventory.map((i) => (
                        <option key={i.id} value={i.id}>
                          {i.sku} · {i.name} ({i.stockQty} {i.unit})
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label htmlFor="tr-from" className="block font-medium text-slate-700 dark:text-slate-300 mb-1">
                      {tx(language, 'From Godown', 'कुन गोदामबाट')}
                    </label>
                    <select
                      id="tr-from"
                      value={effectiveFromId}
                      disabled={readOnlyAuditor}
                      onChange={(e) => setTrFromId(e.target.value)}
                      className="w-full px-2.5 py-1.5 border border-slate-300 dark:border-slate-700 rounded bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 disabled:bg-slate-100 dark:disabled:bg-slate-800"
                    >
                      {godowns.map((g) => (
                        <option key={g.id} value={g.id}>
                          {g.name}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label htmlFor="tr-to" className="block font-medium text-slate-700 dark:text-slate-300 mb-1">
                      {tx(language, 'To Godown', 'कुन गोदाममा')}
                    </label>
                    <select
                      id="tr-to"
                      value={effectiveToId}
                      disabled={readOnlyAuditor}
                      onChange={(e) => setTrToId(e.target.value)}
                      className="w-full px-2.5 py-1.5 border border-slate-300 dark:border-slate-700 rounded bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 disabled:bg-slate-100 dark:disabled:bg-slate-800"
                    >
                      {godowns.map((g) => (
                        <option key={g.id} value={g.id}>
                          {g.name}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-4 gap-2.5 items-end">
                  <div>
                    <label htmlFor="tr-qty" className="block font-medium text-slate-700 dark:text-slate-300 mb-1">
                      {tx(language, 'Transfer Qty', 'परिमाण')}
                    </label>
                    <input
                      id="tr-qty"
                      type="number"
                      min="0.01"
                      step="0.01"
                      value={trQty}
                      disabled={readOnlyAuditor}
                      onChange={(e) => setTrQty(e.target.value)}
                      className="w-full px-2.5 py-1.5 border border-slate-300 dark:border-slate-700 rounded font-mono bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 disabled:bg-slate-100 dark:disabled:bg-slate-800"
                    />
                  </div>
                  <div className="sm:col-span-2">
                    <label htmlFor="tr-note" className="block font-medium text-slate-700 dark:text-slate-300 mb-1">
                      {tx(language, 'Challan / Transfer Note', 'चलानी / टिप्पणी')}
                    </label>
                    <input
                      id="tr-note"
                      type="text"
                      value={trNote}
                      disabled={readOnlyAuditor}
                      onChange={(e) => setTrNote(e.target.value)}
                      placeholder={tx(language, 'e.g. Dispatch to counter', 'उदा. काउन्टरमा पठाइएको')}
                      className="w-full px-2.5 py-1.5 border border-slate-300 dark:border-slate-700 rounded bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 disabled:bg-slate-100 dark:disabled:bg-slate-800"
                    />
                  </div>
                  <Button
                    type="submit"
                    size="xs"
                    variant="primary"
                    disabled={readOnlyAuditor || godowns.length < 2 || state.inventory.length === 0}
                  >
                    <ArrowRightLeft className="w-3 h-3" aria-hidden="true" />
                    {tx(language, 'Transfer Stock', 'स्टक सार्नुहोस्')}
                  </Button>
                </div>
                {godowns.length < 2 && (
                  <p className="text-xs text-slate-500 dark:text-slate-400">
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
          rows={state.inventory}
          rowKey={(item) => item.id}
          emptyTitle={tx(language, 'No inventory items registered.', 'कुनै स्टक सामान दर्ता छैन।')}
          columns={matrixColumns}
        />
      </div>
    </section>
  );
};
