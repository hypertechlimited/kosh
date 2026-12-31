import React from 'react';
import { Copy, MessageCircle, Printer, RotateCcw } from 'lucide-react';
import { formatBsDisplay, formatNpr } from '../../core/bikramSambat';
import { buildSignedBillSummaryUrl } from '../../core/billSummaryLink';
import { tx } from '../../core/i18n';
import type { PreFilingIssue } from '../../core/ird/preFilingChecks';
import { buildInvoiceShareMessage, buildWhatsAppShareUrl } from '../../core/shareTemplates';
import type { KoshLedgerState, Language, TaxInvoice } from '../../core/types';
import { PreFilingBadge } from '../compliance/PreFilingBadge';
import { Button, DataTable, EmptyState, StatusLabel } from '../ui';

interface InvoicesRegisterSectionsProps {
  state: KoshLedgerState;
  language: Language;
  focusTarget?: string;
  readOnlyAuditor: boolean;
  showCreditNotes: boolean;
  filteredInvoices: TaxInvoice[];
  preFilingIssuesByInvoice: Record<string, PreFilingIssue[]>;
  onRepeatInvoice: (inv: TaxInvoice) => void;
  onPrintInvoice: (inv: TaxInvoice) => void;
  onOpenCreditNote: (inv: TaxInvoice) => void;
}

export const InvoicesRegisterSections: React.FC<InvoicesRegisterSectionsProps> = ({
  state,
  language,
  focusTarget,
  readOnlyAuditor,
  showCreditNotes,
  filteredInvoices,
  preFilingIssuesByInvoice,
  onRepeatInvoice,
  onPrintInvoice,
  onOpenCreditNote,
}) => {
  const renderStatusText = (inv: TaxInvoice) => {
    if (inv.status === 'REVERSED') return tx(language, 'Reversed via CN', 'क्रेडिट नोटबाट रद्द');
    if (inv.status === 'PARTIALLY_REVERSED') return tx(language, 'Partially Reversed', 'आंशिक फिर्ता');
    return tx(language, 'Issued', 'जारी');
  };

  return (
    <>
      <section
        id="invoices-register-card"
        className={`bg-surface-panel border border-border-hairline rounded-lg overflow-hidden ${focusTarget === 'invoices-register-card' ? 'kosh-focus-highlight' : ''}`}
      >
        {filteredInvoices.length === 0 ? (
          <EmptyState
            title={tx(language, 'No invoices match the selected filter.', 'छानिएको फिल्टरमा कुनै कर बीजक भेटिएन।')}
          />
        ) : (
          <div className="p-3 md:p-0">
            <DataTable
              size="xs"
              caption={tx(language, 'Tax invoices register', 'कर बीजक रजिष्टर')}
              rows={filteredInvoices}
              rowKey={(inv) => inv.id}
              columns={[
                {
                  key: 'billNo',
                  header: tx(language, 'Bill No', 'बिल नं.'),
                  primary: true,
                  cell: (inv) => (
                    <div>
                      <div className="flex items-center gap-1.5">
                        <span className="font-mono font-medium text-ink-primary whitespace-nowrap">
                          {inv.billNo}
                        </span>
                        <PreFilingBadge issues={preFilingIssuesByInvoice[inv.id]} language={language} />
                      </div>
                      {(inv.challanNo || inv.gatePassNo) && (
                        <div className="text-xs font-mono text-teal-700 dark:text-teal-400 whitespace-nowrap">
                          {[inv.challanNo, inv.gatePassNo].filter(Boolean).join(' · ')}
                        </div>
                      )}
                    </div>
                  ),
                },
                {
                  key: 'date',
                  header: tx(language, 'Date (BS / AD)', 'मिति (बि.सं. / AD)'),
                  muted: true,
                  cell: (inv) => (
                    <div className="whitespace-nowrap">
                      <div>{formatBsDisplay(inv.dateBs, language)}</div>
                      <div className="font-mono text-xs text-ink-muted">{inv.dateAd}</div>
                    </div>
                  ),
                },
                {
                  key: 'customer',
                  header: tx(language, 'Customer & PAN', 'ग्राहक र PAN'),
                  cell: (inv) => (
                    <div className="min-w-[140px] max-w-[210px]">
                      <div className="font-medium text-ink-primary truncate">{inv.customerName}</div>
                      <div className="text-xs text-ink-muted font-mono whitespace-nowrap">
                        PAN {inv.customerPan || tx(language, 'Retail', 'खुद्रा')} ·{' '}
                        <span
                          className={`transition-colors duration-200 ${
                            inv.paymentMode === 'UDHARO_CREDIT'
                              ? 'text-status-caution font-medium'
                              : inv.paymentMode === 'CASH'
                                ? 'text-status-positive font-medium'
                                : 'text-teal-700 dark:text-teal-400 font-medium'
                          }`}
                        >
                          {inv.paymentMode === 'CASH'
                            ? tx(language, 'Cash', 'नगद')
                            : inv.paymentMode === 'BANK_QR'
                              ? tx(language, 'Bank / QR', 'बैंक / QR')
                              : inv.paymentMode === 'SPLIT'
                                ? tx(language, 'Split', 'विभाजित')
                                : tx(language, 'Udharo', 'उधारो')}
                        </span>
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
                  cell: (inv) => formatNpr(inv.taxableAmount, false, language),
                },
                {
                  key: 'vat',
                  header: tx(language, '13% VAT', '१३% भ्याट'),
                  align: 'right',
                  numeric: true,
                  hideOnMobile: true,
                  cell: (inv) => formatNpr(inv.vatAmount, false, language),
                },
                {
                  key: 'total',
                  header: tx(language, 'Total (NPR)', 'कुल जम्मा (रु)'),
                  align: 'right',
                  numeric: true,
                  cell: (inv) => (
                    <span className="font-semibold text-ink-primary">
                      {formatNpr(inv.totalAmount, false, language)}
                    </span>
                  ),
                },
                {
                  key: 'status',
                  header: tx(language, 'CBMS / Status', 'CBMS / अवस्था'),
                  cell: (inv) => (
                    <div className="space-y-0.5 whitespace-nowrap">
                      <div>
                        <StatusLabel
                          tone={
                            inv.status === 'REVERSED'
                              ? 'critical'
                              : inv.status === 'PARTIALLY_REVERSED'
                                ? 'caution'
                                : 'neutral'
                          }
                          showIcon={inv.status !== 'ISSUED'}
                          pulse={inv.status === 'PARTIALLY_REVERSED'}
                          transitionKey={inv.status}
                        >
                          {renderStatusText(inv)}
                        </StatusLabel>
                      </div>
                      <div className="flex items-center gap-1.5">
                        <StatusLabel
                          tone={inv.cbmsStatus === 'SYNCED' ? 'positive' : 'caution'}
                          pulse={inv.cbmsStatus !== 'SYNCED'}
                          transitionKey={inv.cbmsStatus}
                        >
                          {inv.cbmsStatus === 'SYNCED'
                            ? tx(language, 'CBMS Synced', 'CBMS सिंक भयो')
                            : tx(language, 'Queued Offline', 'अफलाइन लाममा')}
                        </StatusLabel>
                        {inv.printCount > 0 && (
                          <span className="text-xs text-ink-muted">
                            · {tx(language, 'Prints:', 'प्रिन्ट:')} {inv.printCount}
                          </span>
                        )}
                      </div>
                    </div>
                  ),
                },
                {
                  key: 'actions',
                  header: tx(language, 'Actions', 'कार्यहरू'),
                  align: 'right',
                  cell: (inv) => (
                    <div className="inline-flex flex-nowrap justify-end items-center gap-1 whitespace-nowrap">
                      {!readOnlyAuditor && (
                        <Button
                          size="xs"
                          variant="ghost"
                          onClick={() => onRepeatInvoice(inv)}
                          aria-label={`Repeat ${inv.billNo}`}
                          title={tx(language, 'Repeat this invoice', 'यो बिल दोहोर्‍याउनुहोस्')}
                          className="px-1.5"
                        >
                          <Copy className="w-3.5 h-3.5" aria-hidden="true" />
                        </Button>
                      )}
                      <Button
                        size="xs"
                        variant="secondary"
                        onClick={() => onPrintInvoice(inv)}
                        aria-label={`Print ${inv.billNo}`}
                      >
                        <Printer className="w-3 h-3" aria-hidden="true" />
                        {tx(language, 'Print', 'प्रिन्ट')}
                      </Button>
                      {(() => {
                        const buyer = state.parties.find((p) => p.id === inv.partyId);
                        const billSummaryUrl = buildSignedBillSummaryUrl(state.company, inv);
                        const msg = buildInvoiceShareMessage(state, inv, language, { billSummaryUrl });
                        return (
                          <a
                            href={buildWhatsAppShareUrl(buyer?.phone, msg)}
                            target="_blank"
                            rel="noopener noreferrer"
                            aria-label={`WhatsApp ${inv.billNo}`}
                            title={tx(language, 'Share bill & summary link on WhatsApp', 'WhatsApp मा बिल पठाउनुहोस्')}
                            className="inline-flex items-center justify-center min-h-7 px-2 py-1 text-xs font-medium text-emerald-700 dark:text-emerald-300 bg-surface-panel border border-status-positive-border/60 rounded-md hover:bg-emerald-50 dark:hover:bg-emerald-950/40 transition-colors"
                          >
                            <MessageCircle className="w-3.5 h-3.5" aria-hidden="true" />
                          </a>
                        );
                      })()}
                      {inv.status !== 'REVERSED' && !readOnlyAuditor && (
                        <Button
                          size="xs"
                          variant="ghost"
                          onClick={() => onOpenCreditNote(inv)}
                          aria-label={`Credit Note for ${inv.billNo}`}
                          title={tx(language, 'Issue Credit Note / Sales Return', 'क्रेडिट नोट जारी गर्नुहोस्')}
                          className="px-1.5 text-status-critical hover:bg-rose-50 dark:hover:bg-rose-950/40"
                        >
                          <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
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

      {state.creditNotes.length > 0 && showCreditNotes && (
        <section className="bg-surface-panel border border-border-hairline rounded-lg overflow-hidden">
          <div className="px-5 py-3.5 border-b border-border-hairline">
            <h3 className="text-sm font-semibold text-ink-primary">
              {tx(language, 'Issued Credit Notes (Sales Returns & Cancellations)', 'जारी क्रेडिट नोटहरू (बिक्री फिर्ता र रद्द)')}
            </h3>
          </div>
          <div className="p-3 md:p-0">
            <DataTable
              caption={tx(language, 'Issued credit notes', 'जारी क्रेडिट नोटहरू')}
              rows={state.creditNotes}
              rowKey={(cn) => cn.id}
              columns={[
                {
                  key: 'no',
                  header: tx(language, 'Credit Note No', 'क्रेडिट नोट नं.'),
                  primary: true,
                  cell: (cn) => (
                    <span className="font-mono font-medium text-status-critical">
                      {cn.creditNoteNo}
                      {cn.isPartial && (
                        <span className="ml-1.5 text-xs text-status-caution">
                          {tx(language, '(Partial)', '(आंशिक)')}
                        </span>
                      )}
                    </span>
                  ),
                },
                {
                  key: 'orig',
                  header: tx(language, 'Original Bill', 'मूल बिल नं.'),
                  muted: true,
                  cell: (cn) => <span className="font-mono">{cn.originalBillNo}</span>,
                },
                {
                  key: 'date',
                  header: tx(language, 'Date (BS)', 'मिति (बि.सं.)'),
                  muted: true,
                  cell: (cn) => formatBsDisplay(cn.dateBs, language),
                },
                {
                  key: 'reason',
                  header: tx(language, 'Reason', 'कारण'),
                  cell: (cn) => (
                    <span>
                      <span className="font-medium">{cn.reasonCode.replace('_', ' ')}</span> —{' '}
                      {cn.reasonDetail}
                    </span>
                  ),
                },
                {
                  key: 'total',
                  header: tx(language, 'Reversed Total (NPR)', 'फिर्ता कुल (रु)'),
                  align: 'right',
                  numeric: true,
                  cell: (cn) => (
                    <span className="font-medium text-status-critical">
                      -{formatNpr(cn.totalAmount, false, language)}
                    </span>
                  ),
                },
                {
                  key: 'cbms',
                  header: 'CBMS',
                  cell: (cn) => (
                    <StatusLabel
                      tone={cn.cbmsStatus === 'SYNCED' ? 'positive' : 'caution'}
                      pulse={cn.cbmsStatus !== 'SYNCED'}
                      transitionKey={cn.cbmsStatus}
                    >
                      {cn.cbmsStatus === 'SYNCED'
                        ? tx(language, 'Synced', 'सिंक भयो')
                        : tx(language, 'Pending Sync', 'सिंक बाँकी')}
                    </StatusLabel>
                  ),
                },
              ]}
            />
          </div>
        </section>
      )}
    </>
  );
};
