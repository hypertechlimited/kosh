import React, { useMemo, useState } from 'react';
import { ArrowRightLeft, Building2, Plus } from 'lucide-react';
import { tx } from '../../core/i18n';
import { getGodownList, getItemGodownStockMap } from '../../core/irdEngine';
import { parseStrictAmount } from '../../core/money';
import type { InventoryItem, KoshLedgerState, Language } from '../../core/types';
import { Button, DataTable, StatusLabel, type DataTableColumn } from '../ui';

interface GodownsPanelProps {
  state: KoshLedgerState;
  language?: Language;
  readOnlyAuditor?: boolean;
  onAddGodown?: (input: { name: string; location?: string }) => void;
  onTransferGodown?: (input: {
    itemId: string;
    fromGodownId: string;
    toGodownId: string;
    qty: number;
    dateAd: string;
    note?: string;
  }) => void;
}

export const GodownsPanel: React.FC<GodownsPanelProps> = ({
  state,
  language = 'en',
  readOnlyAuditor = false,
  onAddGodown,
  onTransferGodown,
}) => {
  const godowns = useMemo(() => getGodownList(state), [state]);
  const activeDateAd = state.company.activeDateAd ?? '2026-12-17';

  const [newName, setNewName] = useState('');
  const [newLocation, setNewLocation] = useState('');
  const [godownErr, setGodownErr] = useState('');
  const [godownMsg, setGodownMsg] = useState('');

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

  const totalsByGodown = useMemo(() => {
    const totals: Record<string, number> = {};
    for (const g of godowns) totals[g.id] = 0;
    for (const item of state.inventory) {
      const map = getItemGodownStockMap(item, godowns);
      for (const g of godowns) {
        totals[g.id] = (totals[g.id] ?? 0) + (map[g.id] ?? 0);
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
      onAddGodown({ name: createdName, location: newLocation.trim() || undefined });
      setNewName('');
      setNewLocation('');
      setGodownMsg(
        tx(
          language,
          `Added godown "${createdName}".`,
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
      onTransferGodown({
        itemId: effectiveItemId,
        fromGodownId: effectiveFromId,
        toGodownId: effectiveToId,
        qty: parsedQty.value,
        dateAd: activeDateAd,
        note: trNote.trim() || undefined,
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
          <p className="font-medium text-slate-900">{item.name}</p>
          <p className="text-xs font-mono text-slate-500">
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
            <span className={qty > 0 ? 'font-mono font-medium text-slate-900' : 'font-mono text-slate-400'}>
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
        <span className="font-mono font-semibold text-teal-800">
          {item.stockQty} {item.unit}
        </span>
      ),
    },
  ];

  return (
    <section
      id="godown-management-card"
      className="bg-white border border-slate-200 rounded-lg overflow-hidden"
    >
      <div className="px-5 py-3.5 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Building2 className="w-4 h-4 text-teal-700" aria-hidden="true" />
          <div>
            <h3 className="text-sm font-semibold text-slate-900">
              {tx(
                language,
                'Multi-Godown / Warehouse Stock & Inter-Store Transfers',
                'बहु-गोदाम स्टक र आन्तरिक ट्रान्सफर'
              )}
            </h3>
            <p className="text-xs text-slate-500">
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
          {godowns.map((g) => (
            <div key={g.id} className="p-3 border border-slate-200 rounded-md bg-slate-50">
              <p className="text-xs font-semibold text-slate-900 truncate">{g.name}</p>
              <p className="text-xs text-slate-500 truncate mt-0.5">
                {g.location || g.id}
              </p>
              <p className="mt-1.5 text-sm font-semibold font-mono tabular-nums text-teal-800">
                {totalsByGodown[g.id] ?? 0} {tx(language, 'units', 'एकाइ')}
              </p>
            </div>
          ))}
        </div>

        {/* Add Godown + Stock Transfer Forms */}
        {(onAddGodown || onTransferGodown) && (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
            {onAddGodown && (
              <form
                onSubmit={handleCreateGodown}
                className="lg:col-span-5 p-4 border border-slate-200 rounded-md space-y-3 text-xs"
              >
                <div className="font-semibold text-slate-900 flex items-center gap-1.5">
                  <Plus className="w-3.5 h-3.5 text-teal-700" aria-hidden="true" />
                  {tx(language, 'Add New Godown / Branch Store', 'नयाँ गोदाम / शाखा थप्नुहोस्')}
                </div>
                {godownErr && (
                  <p className="p-2 bg-rose-50 border border-rose-200 text-rose-800 rounded">{godownErr}</p>
                )}
                {godownMsg && (
                  <p className="p-2 bg-emerald-50 border border-emerald-200 text-emerald-800 rounded">{godownMsg}</p>
                )}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  <div>
                    <label htmlFor="gd-name" className="block font-medium text-slate-700 mb-1">
                      {tx(language, 'Godown Name', 'गोदामको नाम')}
                    </label>
                    <input
                      id="gd-name"
                      type="text"
                      value={newName}
                      disabled={readOnlyAuditor}
                      onChange={(e) => setNewName(e.target.value)}
                      placeholder={tx(language, 'e.g. Kalanki Depot', 'उदा. कलंकी गोदाम')}
                      className="w-full px-2.5 py-1.5 border border-slate-300 rounded bg-white disabled:bg-slate-100"
                    />
                  </div>
                  <div>
                    <label htmlFor="gd-loc" className="block font-medium text-slate-700 mb-1">
                      {tx(language, 'Location (Optional)', 'ठेगाना (ऐच्छिक)')}
                    </label>
                    <input
                      id="gd-loc"
                      type="text"
                      value={newLocation}
                      disabled={readOnlyAuditor}
                      onChange={(e) => setNewLocation(e.target.value)}
                      placeholder={tx(language, 'Ring Road, KTM', 'रिङरोड, काठमाडौँ')}
                      className="w-full px-2.5 py-1.5 border border-slate-300 rounded bg-white disabled:bg-slate-100"
                    />
                  </div>
                </div>
                <Button type="submit" size="xs" variant="secondary" disabled={readOnlyAuditor}>
                  <Plus className="w-3 h-3" aria-hidden="true" />
                  {tx(language, 'Add Godown', 'गोदाम थप्नुहोस्')}
                </Button>
              </form>
            )}

            {onTransferGodown && (
              <form
                onSubmit={handleTransfer}
                className="lg:col-span-7 p-4 border border-slate-200 rounded-md space-y-3 text-xs"
              >
                <div className="font-semibold text-slate-900 flex items-center gap-1.5">
                  <ArrowRightLeft className="w-3.5 h-3.5 text-teal-700" aria-hidden="true" />
                  {tx(language, 'Transfer Stock Between Godowns', 'गोदामहरू बीच स्टक ट्रान्सफर')}
                </div>
                {trErr && (
                  <p className="p-2 bg-rose-50 border border-rose-200 text-rose-800 rounded">{trErr}</p>
                )}
                {trMsg && (
                  <p className="p-2 bg-emerald-50 border border-emerald-200 text-emerald-800 rounded">{trMsg}</p>
                )}
                <div className="grid grid-cols-1 sm:grid-cols-4 gap-2.5">
                  <div className="sm:col-span-2">
                    <label htmlFor="tr-item" className="block font-medium text-slate-700 mb-1">
                      {tx(language, 'Product SKU', 'सामान (SKU)')}
                    </label>
                    <select
                      id="tr-item"
                      value={effectiveItemId}
                      disabled={readOnlyAuditor}
                      onChange={(e) => setTrItemId(e.target.value)}
                      className="w-full px-2.5 py-1.5 border border-slate-300 rounded bg-white disabled:bg-slate-100"
                    >
                      {state.inventory.map((i) => (
                        <option key={i.id} value={i.id}>
                          {i.sku} · {i.name} ({i.stockQty} {i.unit})
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label htmlFor="tr-from" className="block font-medium text-slate-700 mb-1">
                      {tx(language, 'From Godown', 'कुन गोदामबाट')}
                    </label>
                    <select
                      id="tr-from"
                      value={effectiveFromId}
                      disabled={readOnlyAuditor}
                      onChange={(e) => setTrFromId(e.target.value)}
                      className="w-full px-2.5 py-1.5 border border-slate-300 rounded bg-white disabled:bg-slate-100"
                    >
                      {godowns.map((g) => (
                        <option key={g.id} value={g.id}>
                          {g.name}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label htmlFor="tr-to" className="block font-medium text-slate-700 mb-1">
                      {tx(language, 'To Godown', 'कुन गोदाममा')}
                    </label>
                    <select
                      id="tr-to"
                      value={effectiveToId}
                      disabled={readOnlyAuditor}
                      onChange={(e) => setTrToId(e.target.value)}
                      className="w-full px-2.5 py-1.5 border border-slate-300 rounded bg-white disabled:bg-slate-100"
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
                    <label htmlFor="tr-qty" className="block font-medium text-slate-700 mb-1">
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
                      className="w-full px-2.5 py-1.5 border border-slate-300 rounded font-mono bg-white disabled:bg-slate-100"
                    />
                  </div>
                  <div className="sm:col-span-2">
                    <label htmlFor="tr-note" className="block font-medium text-slate-700 mb-1">
                      {tx(language, 'Challan / Transfer Note', 'चलानी / टिप्पणी')}
                    </label>
                    <input
                      id="tr-note"
                      type="text"
                      value={trNote}
                      disabled={readOnlyAuditor}
                      onChange={(e) => setTrNote(e.target.value)}
                      placeholder={tx(language, 'e.g. Dispatch to counter', 'उदा. काउन्टरमा पठाइएको')}
                      className="w-full px-2.5 py-1.5 border border-slate-300 rounded bg-white disabled:bg-slate-100"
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
                  <p className="text-xs text-slate-500">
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
