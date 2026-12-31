import { ArrowRight, ClipboardCopy, LogOut, Printer, ShieldCheck } from 'lucide-react';
import { validateVctsReadiness } from '../../core/dispatchEngine';
import { tx } from '../../core/i18n';
import type {
  DeliveryChallan,
  GatePass,
  Language,
  TaxInvoice,
  VehicleEntry,
} from '../../core/types';
import { Button, type DataTableColumn, StatusLabel } from '../ui';

export function buildVehicleColumns(params: {
  language: Language;
  canLogVehicle: boolean;
  onMarkExitClick: (entry: VehicleEntry) => void;
}): DataTableColumn<VehicleEntry>[] {
  const { language, canLogVehicle, onMarkExitClick } = params;
  return [
    {
      key: 'entryNo',
      header: tx(language, 'Entry / Date', 'दर्ता / मिति'),
      cell: (v) => (
        <div>
          <p className="font-mono font-semibold text-ink-primary">{v.entryNo}</p>
          <p className="font-mono text-xs text-ink-muted">{v.dateBs}</p>
        </div>
      ),
    },
    {
      key: 'vehicle',
      header: tx(language, 'Vehicle & Driver', 'सवारी र चालक'),
      cell: (v) => (
        <div>
          <p className="font-mono font-medium text-ink-primary">{v.vehicleNo}</p>
          <p className="text-xs text-ink-muted">
            {v.driverName || '-'} {v.driverPhone ? `· ${v.driverPhone}` : ''}
          </p>
        </div>
      ),
    },
    {
      key: 'direction',
      header: tx(language, 'Flow', 'प्रकार'),
      cell: (v) => (
        <StatusLabel tone={v.direction === 'INWARD' ? 'positive' : 'neutral'} showIcon={false}>
          {v.direction === 'INWARD' ? tx(language, 'Inward', 'भित्री') : tx(language, 'Outward', 'बाहिरी')}
        </StatusLabel>
      ),
    },
    {
      key: 'party',
      header: tx(language, 'Party & Purpose', 'पार्टी र उद्देश्य'),
      cell: (v) => (
        <div>
          <p className="font-medium text-ink-primary">{v.partyName}</p>
          <p className="text-xs text-ink-muted">{v.purpose}</p>
        </div>
      ),
    },
    {
      key: 'weight',
      header: tx(language, 'Net Wt (kg)', 'नेट तौल'),
      align: 'right',
      cell: (v) => (
        <span className="font-mono tabular-nums text-ink-primary">
          {v.netWeightKg !== undefined ? v.netWeightKg.toFixed(1) : '-'}
        </span>
      ),
    },
    {
      key: 'status',
      header: tx(language, 'Status', 'स्थिति'),
      cell: (v) => (
        <StatusLabel
          tone={v.status === 'INSIDE' ? 'caution' : v.status === 'EXITED' ? 'positive' : 'neutral'}
          showIcon={false}
        >
          {v.status === 'INSIDE'
            ? tx(language, 'Inside', 'भित्र')
            : v.status === 'EXITED'
              ? tx(language, 'Exited', 'बाहिरियो')
              : tx(language, 'Cancelled', 'रद्द')}
        </StatusLabel>
      ),
    },
    {
      key: 'actions',
      header: tx(language, 'Action', 'कार्य'),
      align: 'right',
      cell: (v) =>
        v.status === 'INSIDE' && canLogVehicle ? (
          <Button type="button" size="sm" variant="secondary" onClick={() => onMarkExitClick(v)}>
            <LogOut className="w-3.5 h-3.5" aria-hidden="true" />
            {tx(language, 'Mark Exit', 'बाहिर पठाउनु')}
          </Button>
        ) : (
          <span className="text-xs text-ink-muted">{v.linkedChallanNo || v.linkedBillNo || '-'}</span>
        ),
    },
  ];
}

export function buildGatePassColumns(params: {
  language: Language;
  canManageGatePass: boolean;
  onUpdateGatePassStatus: (input: { gatePassId: string; status: GatePass['status'] }) => void;
  onPrintGatePass: (gp: GatePass) => void;
}): DataTableColumn<GatePass>[] {
  const { language, canManageGatePass, onUpdateGatePassStatus, onPrintGatePass } = params;
  return [
    {
      key: 'no',
      header: tx(language, 'Gate Pass', 'गेटपास'),
      cell: (g) => (
        <div>
          <p className="font-mono font-semibold text-ink-primary">{g.gatePassNo}</p>
          <p className="font-mono text-xs text-ink-muted">{g.dateBs}</p>
        </div>
      ),
    },
    {
      key: 'party',
      header: tx(language, 'Party / Destination', 'पार्टी / गन्तव्य'),
      cell: (g) => (
        <div>
          <p className="font-medium text-ink-primary">{g.partyName}</p>
          <p className="text-xs text-ink-muted">{g.destination}</p>
        </div>
      ),
    },
    {
      key: 'vehicle',
      header: tx(language, 'Vehicle', 'सवारी'),
      cell: (g) => <span className="font-mono text-xs text-ink-secondary">{g.vehicleNo || '-'}</span>,
    },
    {
      key: 'type',
      header: tx(language, 'Returnable', 'फिर्ता हुने'),
      cell: (g) => (
        <StatusLabel tone={g.returnable ? 'caution' : 'neutral'} showIcon={false}>
          {g.returnable ? tx(language, 'Returnable', 'फिर्ता हुने') : tx(language, 'One-way', 'एकतर्फी')}
        </StatusLabel>
      ),
    },
    {
      key: 'status',
      header: tx(language, 'Status', 'स्थिति'),
      cell: (g) => (
        <StatusLabel
          tone={g.status === 'RETURNED' ? 'positive' : g.status === 'EXITED' ? 'neutral' : 'caution'}
          showIcon={false}
        >
          {g.status}
        </StatusLabel>
      ),
    },
    {
      key: 'actions',
      header: tx(language, 'Actions', 'कार्य'),
      align: 'right',
      cell: (g) => (
        <div className="flex items-center justify-end gap-1.5">
          {canManageGatePass && g.status === 'ISSUED' && (
            <Button
              type="button"
              size="sm"
              variant="secondary"
              onClick={() => onUpdateGatePassStatus({ gatePassId: g.id, status: 'EXITED' })}
            >
              {tx(language, 'Exit', 'बाहिर')}
            </Button>
          )}
          {canManageGatePass && g.returnable && g.status === 'EXITED' && (
            <Button
              type="button"
              size="sm"
              variant="secondary"
              onClick={() => onUpdateGatePassStatus({ gatePassId: g.id, status: 'RETURNED' })}
            >
              {tx(language, 'Returned', 'फिर्ता')}
            </Button>
          )}
          <Button type="button" size="sm" variant="ghost" onClick={() => onPrintGatePass(g)}>
            <Printer className="w-3.5 h-3.5" aria-hidden="true" />
          </Button>
        </div>
      ),
    },
  ];
}

export function buildChallanColumns(params: {
  language: Language;
  canManageChallan: boolean;
  canConvertChallan: boolean;
  onUpdateChallanStatus: (input: { challanId: string; status: DeliveryChallan['status'] }) => void;
  onConvertToInvoice: (challan: DeliveryChallan, paymentMode: TaxInvoice['paymentMode']) => void;
}): DataTableColumn<DeliveryChallan>[] {
  const { language, canManageChallan, canConvertChallan, onUpdateChallanStatus, onConvertToInvoice } = params;
  return [
    {
      key: 'no',
      header: tx(language, 'Challan / Date', 'चलानी / मिति'),
      cell: (c) => (
        <div>
          <p className="font-mono font-semibold text-ink-primary">{c.challanNo}</p>
          <p className="font-mono text-xs text-ink-muted">{c.dateBs}</p>
        </div>
      ),
    },
    {
      key: 'party',
      header: tx(language, 'Receiver / Destination', 'प्राप्तकर्ता / गन्तव्य'),
      cell: (c) => (
        <div>
          <p className="font-medium text-ink-primary">{c.partyName}</p>
          <p className="text-xs text-ink-muted">{c.deliveryInfo.destinationAddress || c.partyAddress || '-'}</p>
        </div>
      ),
    },
    {
      key: 'bill',
      header: tx(language, 'Invoice Link', 'बीजक लिङ्क'),
      cell: (c) =>
        c.linkedBillNo ? (
          <span className="font-mono text-xs text-status-positive font-semibold">{c.linkedBillNo}</span>
        ) : (
          <span className="text-xs text-ink-muted">{tx(language, 'Unbilled', 'बिल बाँकी')}</span>
        ),
    },
    {
      key: 'value',
      header: tx(language, 'Est. Value', 'अनुमानित रकम'),
      align: 'right',
      cell: (c) => (
        <span className="font-mono tabular-nums text-ink-primary">{c.totalEstimatedValue.toFixed(2)}</span>
      ),
    },
    {
      key: 'status',
      header: tx(language, 'Status', 'स्थिति'),
      cell: (c) => (
        <StatusLabel
          tone={c.status === 'DELIVERED' ? 'positive' : c.status === 'IN_TRANSIT' ? 'neutral' : 'caution'}
          showIcon={false}
        >
          {c.status}
        </StatusLabel>
      ),
    },
    {
      key: 'actions',
      header: tx(language, 'Actions', 'कार्य'),
      align: 'right',
      cell: (c) => (
        <div className="flex flex-wrap items-center justify-end gap-1.5">
          {canManageChallan && c.status === 'DISPATCHED' && (
            <Button
              type="button"
              size="sm"
              variant="secondary"
              onClick={() => onUpdateChallanStatus({ challanId: c.id, status: 'IN_TRANSIT' })}
            >
              {tx(language, 'Transit', 'मार्गमा')}
            </Button>
          )}
          {canManageChallan && c.status !== 'DELIVERED' && c.status !== 'CANCELLED' && (
            <Button
              type="button"
              size="sm"
              variant="secondary"
              onClick={() => onUpdateChallanStatus({ challanId: c.id, status: 'DELIVERED' })}
            >
              {tx(language, 'Delivered', 'पुग्यो')}
            </Button>
          )}
          {canConvertChallan && !c.linkedInvoiceId && c.status !== 'CANCELLED' && (
            <Button
              type="button"
              size="sm"
              variant="primary"
              onClick={() => onConvertToInvoice(c, 'UDHARO_CREDIT')}
            >
              <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
              {tx(language, 'Bill', 'बिल')}
            </Button>
          )}
        </div>
      ),
    },
  ];
}

export function buildVctsColumns(params: {
  language: Language;
  sellerPan: string;
  canManageVcts: boolean;
  onCopyVcts: (c: DeliveryChallan) => void;
  onOpenVctsEditor: (c: DeliveryChallan) => void;
}): DataTableColumn<DeliveryChallan>[] {
  const { language, sellerPan, canManageVcts, onCopyVcts, onOpenVctsEditor } = params;
  return [
    {
      key: 'doc',
      header: tx(language, 'Document', 'कागजात'),
      cell: (c) => (
        <div>
          <p className="font-mono font-semibold text-ink-primary">{c.linkedBillNo || c.challanNo}</p>
          <p className="text-xs text-ink-muted">{c.vcts?.docType ?? 'DELIVERY_CHALLAN'}</p>
        </div>
      ),
    },
    {
      key: 'route',
      header: tx(language, 'Route (Final Stop First)', 'रुट (अन्तिम गन्तव्य पहिले)'),
      cell: (c) => {
        const dests = c.vcts?.destinations ?? [];
        return (
          <div className="text-xs">
            <p className="font-medium text-ink-primary truncate max-w-56">
              {c.vcts?.originAddress || c.fromGodownName || '-'} →{' '}
              {dests[0] || c.deliveryInfo.destinationAddress || '-'}
            </p>
            {dests.length > 1 && (
              <p className="text-ink-muted">
                {dests.length} {tx(language, 'stops', 'स्टप')}
              </p>
            )}
          </div>
        );
      },
    },
    {
      key: 'check',
      header: tx(language, 'DRI Readiness', 'DRI जाँच'),
      cell: (c) => {
        const check = validateVctsReadiness(c, sellerPan);
        return check.ready ? (
          <StatusLabel tone="positive" showIcon={false}>
            {tx(language, 'Ready', 'तयार')}
          </StatusLabel>
        ) : (
          <StatusLabel tone="caution" showIcon={false}>
            {tx(language, `${check.missing.length} missing`, `${check.missing.length} बाँकी`)}
          </StatusLabel>
        );
      },
    },
    {
      key: 'tracking',
      header: tx(language, 'VCTS Code / Status', 'VCTS कोड / स्थिति'),
      cell: (c) => (
        <div>
          <p className="font-mono text-xs text-ink-primary">{c.vcts?.trackingCode || '-'}</p>
          <p className="text-xs text-ink-muted">{c.vcts?.status ?? 'DRAFT'}</p>
        </div>
      ),
    },
    {
      key: 'actions',
      header: tx(language, 'Actions', 'कार्य'),
      align: 'right',
      cell: (c) => (
        <div className="flex items-center justify-end gap-1.5">
          <Button type="button" size="sm" variant="secondary" onClick={() => onCopyVcts(c)}>
            <ClipboardCopy className="w-3.5 h-3.5" aria-hidden="true" />
            {tx(language, 'Copy', 'कपी')}
          </Button>
          {canManageVcts && (
            <Button type="button" size="sm" variant="primary" onClick={() => onOpenVctsEditor(c)}>
              <ShieldCheck className="w-3.5 h-3.5" aria-hidden="true" />
              {tx(language, 'Edit VCTS', 'VCTS')}
            </Button>
          )}
        </div>
      ),
    },
  ];
}
