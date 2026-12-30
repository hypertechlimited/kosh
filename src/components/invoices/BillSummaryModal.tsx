import React, { useMemo } from 'react';
import { Printer, ShieldAlert, ShieldCheck } from 'lucide-react';
import { decodeAndVerifyBillSummaryToken, type BillSummaryLineSnapshot } from '../../core/billSummaryLink';
import { formatNpr } from '../../core/bikramSambat';
import { tx } from '../../core/i18n';
import type { Language } from '../../core/types';
import { Button, DataTable, Modal, StatusLabel, type DataTableColumn } from '../ui';

export interface BillSummaryModalProps {
  token: string | null;
  onClose: () => void;
  language: Language;
}

export const BillSummaryModal: React.FC<BillSummaryModalProps> = ({
  token,
  onClose,
  language,
}) => {
  const verification = useMemo(() => {
    if (!token) return null;
    return decodeAndVerifyBillSummaryToken(token);
  }, [token]);

  const columns: DataTableColumn<BillSummaryLineSnapshot>[] = [
    {
      key: 'item',
      header: tx(language, 'Item Description', 'सामान विवरण'),
      primary: true,
      cell: (row) => <span className="font-medium text-ink-primary">{row.n}</span>,
    },
    {
      key: 'qty',
      header: tx(language, 'Qty', 'परिमाण'),
      align: 'right',
      numeric: true,
      cell: (row) => `${row.q} ${row.u}`,
    },
    {
      key: 'rate',
      header: tx(language, 'Rate', 'दर'),
      align: 'right',
      numeric: true,
      cell: (row) => formatNpr(row.r, false, language),
    },
    {
      key: 'total',
      header: tx(language, 'Amount', 'जम्मा'),
      align: 'right',
      numeric: true,
      cell: (row) => formatNpr(row.t, true, language),
    },
  ];

  const payload = verification?.payload;

  return (
    <Modal
      open={Boolean(token)}
      onClose={onClose}
      size="lg"
      labelledBy="bill-summary-modal-title"
      title={tx(language, 'Verified Digital Bill Summary', 'प्रमाणित डिजिटल बिल विवरण')}
      footer={
        <>
          {payload && (
            <Button type="button" size="sm" variant="secondary" onClick={() => window.print()}>
              <Printer className="w-3.5 h-3.5" aria-hidden="true" />
              {tx(language, 'Print Summary', 'प्रिन्ट गर्नुहोस्')}
            </Button>
          )}
          <Button type="button" size="sm" variant="primary" onClick={onClose}>
            {tx(language, 'Close', 'बन्द गर्नुहोस्')}
          </Button>
        </>
      }
    >
      {verification && payload ? (
        <div className="space-y-4">
          <div
            className={`p-3.5 rounded-md border flex flex-wrap items-center justify-between gap-2 ${
              verification.valid
                ? 'bg-status-positive-soft border-status-positive-border'
                : 'bg-status-critical-soft border-status-critical-border'
            }`}
          >
            <div className="flex items-center gap-2 text-xs font-medium">
              {verification.valid ? (
                <ShieldCheck className="w-4 h-4 text-status-positive shrink-0" aria-hidden="true" />
              ) : (
                <ShieldAlert className="w-4 h-4 text-status-critical shrink-0" aria-hidden="true" />
              )}
              <span className={verification.valid ? 'text-status-positive' : 'text-status-critical'}>
                {verification.valid
                  ? tx(
                      language,
                      `Offline SHA-256 Digest Verified (${payload.digest})`,
                      `अफलाइन SHA-256 हस्ताक्षर प्रमाणित (${payload.digest})`
                    )
                  : verification.error ??
                    tx(language, 'Integrity check failed — link may be altered.', 'लिङ्कमा त्रुटि वा परिवर्तन भेटियो।')}
              </span>
            </div>
            <StatusLabel tone={verification.valid ? 'positive' : 'critical'} showIcon={false}>
              {verification.valid ? tx(language, 'Authentic', 'प्रमाणित') : tx(language, 'Tampered', 'अप्रमाणित')}
            </StatusLabel>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 p-3.5 rounded-md border border-border-hairline bg-surface-muted/40 text-xs">
            <div className="space-y-1">
              <p className="text-ink-muted">{tx(language, 'Seller', 'बिक्रेता')}</p>
              <p className="text-sm font-semibold text-ink-primary">{payload.sellerName}</p>
              <p className="font-mono text-ink-secondary">
                {tx(language, 'PAN/VAT', 'पान/भ्याट')}: {payload.sellerPan || '—'}
                {payload.sellerPhone ? ` · ${payload.sellerPhone}` : ''}
              </p>
            </div>
            <div className="space-y-1 sm:text-right">
              <p className="text-ink-muted">{tx(language, 'Invoice & Customer', 'बिल र ग्राहक')}</p>
              <p className="text-sm font-mono font-semibold text-ink-primary">{payload.billNo}</p>
              <p className="text-ink-secondary">
                {payload.dateBs} ({payload.dateAd})
              </p>
              <p className="text-ink-primary font-medium">
                {payload.customerName}
                {payload.customerPan ? ` · PAN ${payload.customerPan}` : ''}
              </p>
            </div>
          </div>

          <DataTable
            size="xs"
            caption={tx(language, 'Verified bill line items', 'प्रमाणित बिलका सामानहरू')}
            rows={payload.lines}
            rowKey={(r, idx) => `${idx}-${r.n}`}
            columns={columns}
            emptyTitle={tx(language, 'No line items included in link.', 'लिङ्कमा सामान विवरण छैन।')}
          />

          {payload.moreLinesCount && payload.moreLinesCount > 0 ? (
            <p className="text-xs text-ink-muted">
              {tx(
                language,
                `+ ${payload.moreLinesCount} additional line(s) on full printed invoice.`,
                `+ थप ${payload.moreLinesCount} सामान पूर्ण बिलमा छन्।`
              )}
            </p>
          ) : null}

          <div className="p-3.5 rounded-md border border-border-hairline bg-surface-panel space-y-1.5 text-xs">
            <div className="flex justify-between text-ink-secondary">
              <span>{tx(language, 'Taxable Amount', 'करयोग्य रकम')}</span>
              <span className="font-mono tabular-nums">{formatNpr(payload.taxable, true, language)}</span>
            </div>
            {payload.exempt > 0 && (
              <div className="flex justify-between text-ink-secondary">
                <span>{tx(language, 'VAT Exempt Amount', 'भ्याट छुट रकम')}</span>
                <span className="font-mono tabular-nums">{formatNpr(payload.exempt, true, language)}</span>
              </div>
            )}
            <div className="flex justify-between text-ink-secondary">
              <span>{tx(language, 'VAT (13%)', 'भ्याट (१३%)')}</span>
              <span className="font-mono tabular-nums">{formatNpr(payload.vat, true, language)}</span>
            </div>
            <div className="flex justify-between text-sm font-bold text-ink-primary border-t border-border-hairline pt-2">
              <span>
                {tx(language, 'Grand Total', 'कुल जम्मा')} ({payload.paymentMode})
              </span>
              <span className="font-mono tabular-nums">{formatNpr(payload.total, true, language)}</span>
            </div>
          </div>
        </div>
      ) : (
        <div className="p-4 rounded-md border border-status-critical-border bg-status-critical-soft text-xs text-status-critical space-y-1">
          <p className="font-semibold">{tx(language, 'Invalid Bill Summary Link', 'अमान्य बिल लिङ्क')}</p>
          <p>{verification?.error ?? tx(language, 'Could not verify the bill link payload.', 'बिल लिङ्क प्रमाणित गर्न सकिएन।')}</p>
        </div>
      )}
    </Modal>
  );
};
