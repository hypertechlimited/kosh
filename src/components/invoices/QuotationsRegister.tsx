import { useCallback, useRef } from 'react';
import { ArrowRightLeft, Plus, Printer, X } from 'lucide-react';
import { formatBsDisplay, formatNpr, resolveActiveDateAd } from '../../core/bikramSambat';
import { computeQuotationPipelineSummary } from '../../core/crmEngine';
import { tx } from '../../core/i18n';
import type {
  CompanyProfile,
  Language,
  ProformaQuotation,
  TaxInvoice,
} from '../../core/types';
import { Button, DataTable, EmptyState, Modal, SelectField, StatusLabel, useDialogA11y } from '../ui';

export interface QuotationsRegisterProps {
  quotations: ProformaQuotation[];
  company: CompanyProfile;
  language: Language;
  canCreate: boolean;
  canConvert: boolean;
  canCancel: boolean;
  onOpenNewQuotation: () => void;
  onOpenConvert: (qt: ProformaQuotation) => void;
  onCancelQuotation?: (quotationId: string) => void;
  printingQuotation: ProformaQuotation | null;
  onSetPrintingQuotation: (qt: ProformaQuotation | null) => void;
  convertTarget: ProformaQuotation | null;
  onCloseConvert: () => void;
  convertMode: TaxInvoice['paymentMode'];
  onSetConvertMode: (mode: TaxInvoice['paymentMode']) => void;
  convertError: string;
  convertCreditWarn: string;
  onConfirmConvert: (allowOverride: boolean) => void;
}

export function QuotationsRegister({
  quotations,
  company,
  language,
  canCreate,
  canConvert,
  canCancel,
  onOpenNewQuotation,
  onOpenConvert,
  onCancelQuotation,
  printingQuotation,
  onSetPrintingQuotation,
  convertTarget,
  onCloseConvert,
  convertMode,
  onSetConvertMode,
  convertError,
  convertCreditWarn,
  onConfirmConvert,
}: QuotationsRegisterProps) {
  const previewPanelRef = useRef<HTMLDivElement>(null);
  const closePreview = useCallback(() => onSetPrintingQuotation(null), [onSetPrintingQuotation]);
  useDialogA11y({ open: Boolean(printingQuotation), onClose: closePreview, panelRef: previewPanelRef });

  const renderQuoteStatus = (qt: ProformaQuotation) => {
    if (qt.status === 'CONVERTED') {
      return (
        <StatusLabel tone="positive">
          {tx(language, `Converted → ${qt.convertedBillNo ?? 'Invoice'}`, `बीजक बन्यो → ${qt.convertedBillNo ?? ''}`)}
        </StatusLabel>
      );
    }
    if (qt.status === 'CANCELLED') {
      return <StatusLabel tone="critical">{tx(language, 'Cancelled', 'रद्द')}</StatusLabel>;
    }
    return <StatusLabel tone="neutral" showIcon={false}>{tx(language, 'Open Estimate', 'खुला कोटेसन')}</StatusLabel>;
  };

  const pipeline = computeQuotationPipelineSummary(
    quotations,
    resolveActiveDateAd(company.activeDateAd)
  );

  return (
    <>
      {quotations.length > 0 && (
        <div className="grid grid-cols-2 lg:grid-cols-4 border border-slate-200 dark:border-slate-800 rounded-lg bg-white dark:bg-slate-900 divide-y lg:divide-y-0 lg:divide-x divide-slate-200 dark:divide-slate-800">
          <div className="px-4 py-3">
            <p className="text-xs text-slate-500 dark:text-slate-400">
              {tx(language, 'Open Pipeline', 'खुला पाइपलाइन')} ({pipeline.openCount})
            </p>
            <p className="mt-0.5 text-sm font-semibold font-mono tabular-nums text-slate-900 dark:text-slate-100">
              {formatNpr(pipeline.openValueNpr, true, language)}
            </p>
          </div>
          <div className="px-4 py-3">
            <p className="text-xs text-slate-500 dark:text-slate-400">
              {tx(language, 'Expiring (7d)', 'म्याद सकिने (७ दिन)')}
            </p>
            <p className={`mt-0.5 text-sm font-semibold font-mono tabular-nums ${pipeline.expiringSoonCount > 0 ? 'text-amber-700 dark:text-amber-400' : 'text-slate-900 dark:text-slate-100'}`}>
              {pipeline.expiringSoonCount}
            </p>
          </div>
          <div className="px-4 py-3">
            <p className="text-xs text-slate-500 dark:text-slate-400">
              {tx(language, 'Expired Open', 'म्याद नाघेका खुला')}
            </p>
            <p className={`mt-0.5 text-sm font-semibold font-mono tabular-nums ${pipeline.expiredOpenCount > 0 ? 'text-rose-700 dark:text-rose-400' : 'text-slate-900 dark:text-slate-100'}`}>
              {pipeline.expiredOpenCount}
            </p>
          </div>
          <div className="px-4 py-3">
            <p className="text-xs text-slate-500 dark:text-slate-400">
              {tx(language, 'Conversion Rate', 'बीजक रूपान्तरण दर')}
            </p>
            <p className="mt-0.5 text-sm font-semibold font-mono tabular-nums text-slate-900 dark:text-slate-100">
              {pipeline.conversionRatePct.toFixed(1)}%
            </p>
          </div>
        </div>
      )}
      <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg overflow-hidden">
        {quotations.length === 0 ? (
          <EmptyState
            title={tx(language, 'No proforma quotations created yet.', 'हालसम्म कुनै प्रोफर्मा कोटेसन बनाइएको छैन।')}
            action={
              canCreate ? (
                <Button size="sm" variant="primary" onClick={onOpenNewQuotation}>
                  <Plus className="w-3.5 h-3.5" aria-hidden="true" />
                  {tx(language, 'Create First Quotation', 'पहिलो कोटेसन बनाउनुहोस्')}
                </Button>
              ) : undefined
            }
          />
        ) : (
          <div className="p-3 md:p-0">
            <DataTable
              caption={tx(language, 'Proforma quotations', 'प्रोफर्मा कोटेसनहरू')}
              rows={quotations}
              rowKey={(qt) => qt.id}
              emptyTitle={tx(language, 'No quotations found.', 'कुनै कोटेसन भेटिएन।')}
              columns={[
                {
                  key: 'no',
                  header: tx(language, 'Quotation No', 'कोटेसन नं.'),
                  primary: true,
                  cell: (qt) => (
                    <span className="font-mono font-medium text-slate-900 dark:text-slate-100 whitespace-nowrap">
                      {qt.quotationNo}
                    </span>
                  ),
                },
                {
                  key: 'date',
                  header: tx(language, 'Date / Valid Until', 'मिति / म्याद'),
                  muted: true,
                  cell: (qt) => (
                    <div className="whitespace-nowrap">
                      <div>{formatBsDisplay(qt.dateBs, language)}</div>
                      {qt.validUntilBs ? (
                        <div className="text-xs text-slate-500 dark:text-slate-400">
                          {tx(language, 'Valid:', 'म्याद:')} {formatBsDisplay(qt.validUntilBs, language)}
                        </div>
                      ) : null}
                    </div>
                  ),
                },
                {
                  key: 'customer',
                  header: tx(language, 'Customer & PAN', 'ग्राहक र PAN'),
                  cell: (qt) => (
                    <div>
                      <div className="font-medium text-slate-900 dark:text-slate-100">{qt.customerName}</div>
                      <div className="text-xs text-slate-500 dark:text-slate-400 font-mono">
                        PAN {qt.customerPan || tx(language, 'Retail', 'खुद्रा')}
                        {qt.note ? ` · ${qt.note}` : ''}
                      </div>
                    </div>
                  ),
                },
                {
                  key: 'taxable',
                  header: tx(language, 'Taxable', 'करयोग्य'),
                  align: 'right',
                  numeric: true,
                  hideOnMobile: true,
                  cell: (qt) => formatNpr(qt.taxableAmount, false, language),
                },
                {
                  key: 'vat',
                  header: tx(language, '13% VAT', '१३% भ्याट'),
                  align: 'right',
                  numeric: true,
                  hideOnMobile: true,
                  cell: (qt) => formatNpr(qt.vatAmount, false, language),
                },
                {
                  key: 'total',
                  header: tx(language, 'Estimate Total', 'अनुमानित जम्मा'),
                  align: 'right',
                  numeric: true,
                  cell: (qt) => (
                    <span className="font-semibold text-slate-900 dark:text-slate-100">
                      {formatNpr(qt.totalAmount, false, language)}
                    </span>
                  ),
                },
                {
                  key: 'status',
                  header: tx(language, 'Status', 'अवस्था'),
                  cell: renderQuoteStatus,
                },
                {
                  key: 'actions',
                  header: tx(language, 'Actions', 'कार्यहरू'),
                  align: 'right',
                  cell: (qt) => (
                    <div className="inline-flex items-center gap-2 whitespace-nowrap">
                      <Button size="xs" variant="secondary" onClick={() => onSetPrintingQuotation(qt)}>
                        <Printer className="w-3.5 h-3.5" aria-hidden="true" />
                        {tx(language, 'Print', 'प्रिन्ट')}
                      </Button>
                      {qt.status === 'OPEN' && canConvert ? (
                        <Button size="xs" variant="primary" onClick={() => onOpenConvert(qt)}>
                          <ArrowRightLeft className="w-3.5 h-3.5" aria-hidden="true" />
                          {tx(language, 'Convert to Invoice', 'कर बीजक बनाउनुहोस्')}
                        </Button>
                      ) : null}
                      {qt.status === 'OPEN' && canCancel && onCancelQuotation ? (
                        <Button
                          size="xs"
                          variant="ghost"
                          onClick={() => onCancelQuotation(qt.id)}
                          className="text-rose-700 hover:bg-rose-50 hover:text-rose-800"
                        >
                          {tx(language, 'Cancel', 'रद्द')}
                        </Button>
                      ) : null}
                    </div>
                  ),
                },
              ]}
            />
          </div>
        )}
      </section>

      {/* Convert Quotation -> Tax Invoice Modal */}
      <Modal
        open={Boolean(convertTarget)}
        onClose={onCloseConvert}
        labelledBy="convert-qt-title"
        title={tx(
          language,
          `Convert ${convertTarget?.quotationNo} to Tax Invoice`,
          `${convertTarget?.quotationNo} लाई कर बीजक बनाउनुहोस्`
        )}
      >
        <div className="p-3 bg-slate-50 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700 rounded text-xs space-y-1">
          <p className="font-semibold text-slate-900 dark:text-slate-100">{convertTarget?.customerName}</p>
          <p className="text-slate-600 dark:text-slate-400 font-mono">
            {convertTarget?.lines.length} {tx(language, 'item(s)', 'सामान')} ·{' '}
            {formatNpr(convertTarget?.totalAmount ?? 0, true, language)}
          </p>
        </div>
        {convertError && (
          <div className="p-2.5 text-xs text-rose-800 dark:text-rose-200 bg-rose-50 dark:bg-rose-950/60 border border-rose-200 dark:border-rose-800 rounded">
            {convertError}
          </div>
        )}
        {convertCreditWarn && (
          <div className="p-3 text-xs text-amber-950 dark:text-amber-200 bg-amber-50 dark:bg-amber-950/50 border border-amber-300 dark:border-amber-800 rounded space-y-2">
            <p>{convertCreditWarn}</p>
            <Button size="xs" variant="danger" onClick={() => onConfirmConvert(true)}>
              {tx(language, 'Override Limit & Issue Invoice', 'सीमा नाघेर पनि बीजक जारी गर्नुहोस्')}
            </Button>
          </div>
        )}
        <div className="space-y-3 text-xs">
          <SelectField
            id="convert-mode"
            label={tx(language, 'Select Payment Mode', 'भुक्तानी माध्यम छान्नुहोस्')}
            value={convertMode}
            onChange={(e) => onSetConvertMode(e.target.value as TaxInvoice['paymentMode'])}
          >
            <option value="CASH">{tx(language, 'Cash', 'नगद')}</option>
            <option value="BANK_QR">{tx(language, 'Bank / Fonepay QR', 'बैंक / फोनपे QR')}</option>
            <option value="UDHARO_CREDIT">{tx(language, 'Udharo Credit', 'उधारो')}</option>
          </SelectField>
          <div className="flex items-center justify-end gap-2 pt-2">
            <Button size="sm" variant="secondary" onClick={onCloseConvert}>
              {tx(language, 'Cancel', 'रद्द')}
            </Button>
            <Button size="sm" variant="primary" onClick={() => onConfirmConvert(false)}>
              {tx(language, 'Issue Tax Invoice Now', 'कर बीजक जारी गर्नुहोस्')}
            </Button>
          </div>
        </div>
      </Modal>

      {/* Proforma Quotation Print Preview Modal */}
      {printingQuotation && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/55 dark:bg-slate-950/75 p-4 overscroll-contain"
          role="dialog"
          aria-modal="true"
          aria-labelledby="print-qt-title"
        >
          <div ref={previewPanelRef} tabIndex={-1} className="bg-white text-slate-900 border border-slate-300 rounded-lg w-full max-w-2xl max-h-[90dvh] overflow-y-auto overscroll-y-contain p-6 space-y-5 print-a4-invoice focus:outline-none">
            <div className="flex items-start justify-between border-b border-slate-200 pb-4">
              <div>
                <p id="print-qt-title" className="text-xs font-mono font-semibold text-amber-800">
                  {tx(
                    language,
                    'PROFORMA QUOTATION / ESTIMATE — NOT A TAX INVOICE',
                    'प्रोफर्मा कोटेसन / अनुमानित बिल — यो कर बीजक होइन'
                  )}
                </p>
                <h2 className="text-lg font-bold text-slate-900 mt-1">{company.legalName}</h2>
                <p className="text-xs text-slate-600">
                  {company.address} · PAN/VAT:{' '}
                  <span className="font-mono font-medium">{company.panVatNo}</span>
                </p>
              </div>
              <Button
                size="xs"
                variant="ghost"
                onClick={() => onSetPrintingQuotation(null)}
                className="no-print"
                aria-label={tx(language, 'Close', 'बन्द')}
              >
                <X className="w-4 h-4" />
              </Button>
            </div>
            <div className="grid grid-cols-2 gap-4 text-xs">
              <div className="space-y-1">
                <p className="text-slate-500">{tx(language, 'Prepared For', 'ग्राहक विवरण')}</p>
                <p className="font-semibold text-slate-900">{printingQuotation.customerName}</p>
                <p className="text-slate-600 font-mono">
                  PAN/VAT: {printingQuotation.customerPan || 'N/A'}
                </p>
              </div>
              <div className="space-y-1 text-right">
                <p className="font-mono font-semibold text-slate-900">
                  {printingQuotation.quotationNo}
                </p>
                <p className="text-slate-600">
                  {formatBsDisplay(printingQuotation.dateBs, language)} ({printingQuotation.dateAd})
                </p>
                {printingQuotation.validUntilBs && (
                  <p className="text-slate-600">
                    {tx(language, 'Valid Until:', 'म्याद:')}{' '}
                    {formatBsDisplay(printingQuotation.validUntilBs, language)}
                  </p>
                )}
              </div>
            </div>
            <table
              data-print-table="true"
              className="w-full text-left border-collapse border border-slate-200 text-xs"
            >
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-slate-600">
                  <th className="py-2 px-3">SN</th>
                  <th className="py-2 px-3">{tx(language, 'Particulars', 'विवरण')}</th>
                  <th className="py-2 px-3 text-right">{tx(language, 'Qty', 'परिमाण')}</th>
                  <th className="py-2 px-3 text-right">{tx(language, 'Rate', 'दर')}</th>
                  <th className="py-2 px-3 text-right">{tx(language, 'VAT', 'भ्याट')}</th>
                  <th className="py-2 px-3 text-right">{tx(language, 'Amount', 'रकम')}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {printingQuotation.lines.map((line, i) => (
                  <tr key={line.id}>
                    <td className="py-2 px-3 font-mono">{i + 1}</td>
                    <td className="py-2 px-3">{line.description}</td>
                    <td className="py-2 px-3 text-right font-mono">
                      {line.quantity} {line.unit}
                    </td>
                    <td className="py-2 px-3 text-right font-mono tabular-nums">
                      {formatNpr(line.unitPrice, false, language)}
                    </td>
                    <td className="py-2 px-3 text-right font-mono tabular-nums">
                      {line.isVatExempt
                        ? tx(language, 'Exempt', 'छुट')
                        : formatNpr(line.vatAmount, false, language)}
                    </td>
                    <td className="py-2 px-3 text-right font-mono tabular-nums font-medium">
                      {formatNpr(line.lineTotal, false, language)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            <div className="flex justify-between items-end print-break-avoid">
              <p className="text-xs text-slate-500 max-w-sm">{printingQuotation.note || ''}</p>
              <div className="w-64 space-y-1 text-xs">
                <div className="flex justify-between text-slate-600">
                  <span>{tx(language, 'Taxable Value', 'करयोग्य मूल्य')}</span>
                  <span className="font-mono tabular-nums">
                    {formatNpr(printingQuotation.taxableAmount, true, language)}
                  </span>
                </div>
                <div className="flex justify-between text-slate-600">
                  <span>{tx(language, '13% VAT', '१३% भ्याट')}</span>
                  <span className="font-mono tabular-nums">
                    {formatNpr(printingQuotation.vatAmount, true, language)}
                  </span>
                </div>
                <div className="flex justify-between font-semibold text-sm text-slate-900 border-t border-slate-200 pt-1.5">
                  <span>{tx(language, 'Estimate Total', 'अनुमानित जम्मा')}</span>
                  <span className="font-mono tabular-nums">
                    {formatNpr(printingQuotation.totalAmount, true, language)}
                  </span>
                </div>
              </div>
            </div>
            <div className="flex justify-end gap-2 pt-3 border-t border-slate-200 no-print">
              <Button size="sm" variant="primary" onClick={() => window.print()}>
                {tx(language, 'Print Quotation', 'कोटेसन प्रिन्ट गर्नुहोस्')}
              </Button>
              <Button size="sm" variant="secondary" onClick={() => onSetPrintingQuotation(null)}>
                {tx(language, 'Close', 'बन्द गर्नुहोस्')}
              </Button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
