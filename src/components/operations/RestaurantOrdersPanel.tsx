import React, { useMemo, useState } from 'react';
import { Plus, Trash2, UtensilsCrossed } from 'lucide-react';
import { formatNpr } from '../../core/bikramSambat';
import { roundNpr } from '../../core/money';
import { tx } from '../../core/i18n';
import type {
  Language,
  RestaurantOrder,
  RestaurantOrderChannel,
  RestaurantOrderStatus,
} from '../../core/types';
import {
  summarizeRestaurantOrders,
  type CreateRestaurantOrderInput,
} from '../../core/verticals/restaurantEngine';
import {
  Button,
  DataTable,
  SelectField,
  StatusLabel,
  TextField,
  type DataTableColumn,
} from '../ui';

interface RestaurantOrdersPanelProps {
  orders: readonly RestaurantOrder[];
  language: Language;
  readOnly: boolean;
  onCreateOrder: (input: CreateRestaurantOrderInput) => void;
  onAdvanceOrder: (input: {
    orderId: string;
    nextStatus: RestaurantOrderStatus;
    paymentMode?: 'CASH' | 'BANK_QR' | 'UDHARO_CREDIT';
  }) => void;
}

interface DraftLine {
  id: string;
  name: string;
  qty: string;
  unitPrice: string;
}

function nextActionForStatus(status: RestaurantOrderStatus): RestaurantOrderStatus | null {
  if (status === 'OPEN') return 'PREPARING';
  if (status === 'PREPARING') return 'READY';
  if (status === 'READY') return 'SERVED';
  if (status === 'SERVED') return 'BILLED';
  return null;
}

function toneForStatus(status: RestaurantOrderStatus): 'positive' | 'caution' | 'critical' | 'neutral' {
  if (status === 'BILLED') return 'positive';
  if (status === 'CANCELLED') return 'critical';
  if (status === 'OPEN' || status === 'PREPARING') return 'caution';
  return 'neutral';
}

export const RestaurantOrdersPanel: React.FC<RestaurantOrdersPanelProps> = ({
  orders,
  language,
  readOnly,
  onCreateOrder,
  onAdvanceOrder,
}) => {
  const [channel, setChannel] = useState<RestaurantOrderChannel>('DINE_IN');
  const [tableLabel, setTableLabel] = useState('Table 4');
  const [customerName, setCustomerName] = useState('');
  const [applyServiceCharge, setApplyServiceCharge] = useState(true);
  const [applyVat, setApplyVat] = useState(true);
  const [lines, setLines] = useState<DraftLine[]>([
    { id: '1', name: 'Buff Momo (Steam)', qty: '2', unitPrice: '180' },
  ]);
  const [error, setError] = useState<string | null>(null);

  const summary = useMemo(() => summarizeRestaurantOrders(orders), [orders]);

  const liveSubtotal = useMemo(
    () =>
      roundNpr(
        lines.reduce((acc, l) => acc + Math.max(0, Number(l.qty) || 0) * Math.max(0, Number(l.unitPrice) || 0), 0)
      ),
    [lines]
  );
  const liveSc = applyServiceCharge ? roundNpr(liveSubtotal * 0.1) : 0;
  const liveVat = applyVat ? roundNpr((liveSubtotal + liveSc) * 0.13) : 0;
  const liveTotal = roundNpr(liveSubtotal + liveSc + liveVat);

  const addLine = () => {
    setLines((prev) => [...prev, { id: String(Date.now()), name: '', qty: '1', unitPrice: '0' }]);
  };

  const removeLine = (id: string) => {
    setLines((prev) => (prev.length > 1 ? prev.filter((l) => l.id !== id) : prev));
  };

  const updateLine = (id: string, patch: Partial<DraftLine>) => {
    setLines((prev) => prev.map((l) => (l.id === id ? { ...l, ...patch } : l)));
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    try {
      onCreateOrder({
        channel,
        tableLabel,
        customerName: customerName || undefined,
        applyServiceCharge,
        applyVat,
        items: lines.map((l) => ({
          name: l.name,
          qty: Number(l.qty),
          unitPrice: Number(l.unitPrice),
        })),
      });
      setCustomerName('');
      setLines([{ id: String(Date.now()), name: '', qty: '1', unitPrice: '0' }]);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not create order.');
    }
  };

  const columns: DataTableColumn<RestaurantOrder>[] = [
    {
      key: 'order',
      header: tx(language, 'Order / KOT', 'अर्डर / KOT'),
      primary: true,
      cell: (o) => (
        <div className="space-y-0.5">
          <div className="font-mono font-semibold text-ink-primary">{o.orderNo} · {o.kotNo}</div>
          <div className="text-xs text-ink-muted">{o.channel} · {o.tableLabel} · {o.items.length} {tx(language, 'item(s)', 'आइटम')}</div>
        </div>
      ),
    },
    {
      key: 'total',
      header: tx(language, 'Total NPR', 'जम्मा रकम'),
      align: 'right',
      numeric: true,
      cell: (o) => formatNpr(o.totalAmount),
    },
    {
      key: 'status',
      header: tx(language, 'Status', 'स्थिति'),
      cell: (o) => (
        <StatusLabel tone={toneForStatus(o.status)} showIcon={false}>
          {o.status}
        </StatusLabel>
      ),
    },
    {
      key: 'actions',
      header: tx(language, 'Kitchen Flow', 'अगाडि बढाउनुहोस्'),
      align: 'right',
      cell: (o) => {
        const next = nextActionForStatus(o.status);
        if (readOnly || !next) return <span className="text-xs text-ink-muted">{o.paymentMode ?? '—'}</span>;
        return (
          <div className="flex justify-end gap-1.5">
            <Button
              size="xs"
              variant="secondary"
              onClick={() =>
                onAdvanceOrder({
                  orderId: o.id,
                  nextStatus: next,
                  ...(next === 'BILLED' ? { paymentMode: 'CASH' } : {}),
                })
              }
            >
              {next}
            </Button>
            <Button
              size="xs"
              variant="ghost"
              onClick={() => onAdvanceOrder({ orderId: o.id, nextStatus: 'CANCELLED' })}
            >
              {tx(language, 'Cancel', 'रद्द')}
            </Button>
          </div>
        );
      },
    },
  ];

  return (
    <div className="space-y-5">
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="rounded-lg border border-border-hairline bg-surface-panel p-3.5 sm:p-4">
          <p className="text-xs text-ink-muted">{tx(language, 'Active Kitchen (KOT)', 'सक्रिय KOT')}</p>
          <p className="mt-1 text-lg sm:text-xl font-semibold font-mono tabular-nums text-ink-primary">{summary.openOrders + summary.preparingOrders}</p>
        </div>
        <div className="rounded-lg border border-border-hairline bg-surface-panel p-3.5 sm:p-4">
          <p className="text-xs text-ink-muted">{tx(language, 'Ready / Served', 'तयार / पस्किएको')}</p>
          <p className="mt-1 text-lg sm:text-xl font-semibold font-mono tabular-nums text-ink-primary">{summary.readyOrders}</p>
        </div>
        <div className="rounded-lg border border-border-hairline bg-surface-panel p-3.5 sm:p-4">
          <p className="text-xs text-ink-muted">{tx(language, 'Billed Revenue', 'बिल भएको बिक्री')}</p>
          <p className="mt-1 text-lg sm:text-xl font-semibold font-mono tabular-nums text-ink-primary">{formatNpr(summary.totalRevenue)}</p>
        </div>
        <div className="rounded-lg border border-border-hairline bg-surface-panel p-3.5 sm:p-4">
          <p className="text-xs text-ink-muted">{tx(language, 'Avg Ticket Value', 'औसत बिल रकम')}</p>
          <p className="mt-1 text-lg sm:text-xl font-semibold font-mono tabular-nums text-ink-primary">{formatNpr(summary.avgTicketValue)}</p>
        </div>
      </div>

      {error ? (
        <div role="alert" className="rounded-md border border-rose-300 bg-rose-50 dark:bg-rose-950/30 dark:border-rose-800 px-3 py-2 text-xs text-status-critical">
          {error}
        </div>
      ) : null}

      {!readOnly ? (
        <form onSubmit={handleSubmit} className="rounded-lg border border-border-hairline bg-surface-panel p-4 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-sm font-semibold text-ink-primary flex items-center gap-2">
              <UtensilsCrossed className="w-4 h-4 text-ink-muted" aria-hidden="true" />
              {tx(language, 'Create Order & Kitchen Ticket (KOT)', 'नयाँ अर्डर र KOT टिकट')}
            </h3>
            <div className="text-xs font-mono tabular-nums text-ink-secondary">
              {tx(language, 'Total:', 'जम्मा:')} {formatNpr(liveTotal)}
            </div>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <SelectField label={tx(language, 'Channel', 'प्रकार')} value={channel} onChange={(e) => setChannel(e.target.value as RestaurantOrderChannel)}>
              <option value="DINE_IN">Dine-In</option>
              <option value="TAKEAWAY">Takeaway</option>
              <option value="DELIVERY">Delivery</option>
            </SelectField>
            <TextField label={tx(language, 'Table / Counter', 'टेबुल / काउन्टर')} value={tableLabel} onChange={(e) => setTableLabel(e.target.value)} required />
            <TextField label={tx(language, 'Customer (opt)', 'ग्राहक (ऐच्छिक)')} value={customerName} onChange={(e) => setCustomerName(e.target.value)} />
          </div>

          <div className="space-y-2">
            {lines.map((line, idx) => (
              <div key={line.id} className="grid grid-cols-1 sm:grid-cols-12 gap-2 items-end">
                <div className="sm:col-span-6">
                  <TextField label={`${tx(language, 'Dish / Item', 'खाना / आइटम')} #${idx + 1}`} value={line.name} onChange={(e) => updateLine(line.id, { name: e.target.value })} required />
                </div>
                <div className="sm:col-span-2">
                  <TextField label={tx(language, 'Qty', 'परिमाण')} type="number" step="1" min="1" value={line.qty} onChange={(e) => updateLine(line.id, { qty: e.target.value })} required />
                </div>
                <div className="sm:col-span-3">
                  <TextField label={tx(language, 'Price (NPR)', 'दर')} type="number" step="0.01" value={line.unitPrice} onChange={(e) => updateLine(line.id, { unitPrice: e.target.value })} required />
                </div>
                <div className="sm:col-span-1 flex justify-end">
                  <Button type="button" variant="ghost" size="sm" onClick={() => removeLine(line.id)} disabled={lines.length === 1} aria-label="Remove item">
                    <Trash2 className="w-4 h-4" aria-hidden="true" />
                  </Button>
                </div>
              </div>
            ))}
            <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
              <div className="flex flex-wrap items-center gap-4 text-xs text-ink-secondary">
                <Button type="button" variant="subtle" size="xs" onClick={addLine}>
                  <Plus className="w-3.5 h-3.5" aria-hidden="true" />
                  {tx(language, 'Add Dish', 'थप आइटम')}
                </Button>
                <button
                  type="button"
                  role="switch"
                  aria-checked={applyServiceCharge}
                  onClick={() => setApplyServiceCharge((v) => !v)}
                  className={`inline-flex items-center gap-1.5 rounded border px-2.5 py-1 text-xs font-medium transition-colors ${
                    applyServiceCharge
                      ? 'border-slate-900 bg-slate-900 text-white dark:border-slate-100 dark:bg-slate-100 dark:text-slate-950'
                      : 'border-border-strong bg-surface-panel text-ink-secondary'
                  }`}
                >
                  <span>{tx(language, '10% Service Charge', '१०% सेवा शुल्क')}</span>
                </button>
                <button
                  type="button"
                  role="switch"
                  aria-checked={applyVat}
                  onClick={() => setApplyVat((v) => !v)}
                  className={`inline-flex items-center gap-1.5 rounded border px-2.5 py-1 text-xs font-medium transition-colors ${
                    applyVat
                      ? 'border-slate-900 bg-slate-900 text-white dark:border-slate-100 dark:bg-slate-100 dark:text-slate-950'
                      : 'border-border-strong bg-surface-panel text-ink-secondary'
                  }`}
                >
                  <span>{tx(language, '13% VAT', '१३% भ्याट')}</span>
                </button>
              </div>
              <Button type="submit" size="sm">
                <Plus className="w-4 h-4" aria-hidden="true" />
                {tx(language, 'Place Order / Print KOT', 'अर्डर राख्नुहोस्')}
              </Button>
            </div>
          </div>
        </form>
      ) : null}

      <div className="rounded-lg border border-border-hairline bg-surface-panel overflow-hidden">
        <DataTable
          columns={columns}
          rows={[...orders]}
          rowKey={(o) => o.id}
          emptyTitle={tx(language, 'No restaurant orders yet', 'कुनै अर्डर छैन')}
          emptyDescription={tx(language, 'Take dine-in, takeaway, or delivery orders with automatic KOT tickets and VAT calculation.', 'टेबुल, टेकअवे वा डेलिभरी अर्डर KOT टिकट र भ्याटसहित दर्ता गर्नुहोस्।')}
        />
      </div>
    </div>
  );
};
