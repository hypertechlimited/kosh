import React from 'react';
import { formatBsDisplay, formatNpr } from '../../core/bikramSambat';
import type { computeMonthlyVatMaskebari } from '../../core/doubleEntry';
import { tx } from '../../core/i18n';
import type { CreditNote, Language, PurchaseBill, PurchaseDebitNote, TaxInvoice } from '../../core/types';
import { DataTable } from '../ui';

export interface MaskebariSectionProps {
  language: Language;
  focusTarget?: string;
  maskebariReport: ReturnType<typeof computeMonthlyVatMaskebari>;
  maskebariFiltered: {
    invoices: TaxInvoice[];
    creditNotes: CreditNote[];
    purchases: PurchaseBill[];
    debitNotes: PurchaseDebitNote[];
  };
}

export const MaskebariSection: React.FC<MaskebariSectionProps> = ({
  language,
  focusTarget,
  maskebariReport,
  maskebariFiltered,
}) => (
  <div
    id="vat-maskebari-card"
    className={`space-y-6 ${focusTarget === 'vat-maskebari-card' ? 'kosh-focus-highlight rounded-lg' : ''}`}
  >
    <section className="bg-surface-panel border border-border-hairline rounded-lg p-5 space-y-4">
      <div className="border-b border-border-hairline pb-3">
        <h2 className="text-sm font-semibold text-ink-primary">
          {tx(
            language,
            'Monthly BS VAT Maskebari Return (Due 25th of Following Month)',
            'मासिक बि.सं. भ्याट मास्केबारी विवरण (अर्को महिनाको २५ गते भित्र दाखिला)'
          )}
        </h2>
        <p className="text-xs text-ink-muted mt-0.5">
          {tx(
            language,
            'Filters Bikri Khata, Credit Notes, Kharid Khata, and Debit Notes by Nepali Bikram Sambat tax period.',
            'नेपाली विक्रम सम्वत् कर अवधि अनुसार बिक्री खाता, क्रेडिट नोट, खरिद खाता र डेबिट नोट देखाउँछ।'
          )}
        </p>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-4 gap-4 text-xs">
        <div>
          <p className="text-ink-muted">
            {tx(
              language,
              `Net Taxable Sales (${maskebariReport.invoiceCount} bills)`,
              `खुद करयोग्य बिक्री (${maskebariReport.invoiceCount} बिल)`
            )}
          </p>
          <p className="mt-1 text-base font-semibold font-mono tabular-nums text-ink-primary">
            {formatNpr(maskebariReport.netTaxableSales, true, language)}
          </p>
        </div>
        <div>
          <p className="text-ink-muted">
            {tx(
              language,
              `Net Output VAT (After ${maskebariReport.creditNoteCount} CN)`,
              `खुद बिक्री भ्याट (${maskebariReport.creditNoteCount} CN पछि)`
            )}
          </p>
          <p className="mt-1 text-base font-semibold font-mono tabular-nums text-ink-primary">
            {formatNpr(maskebariReport.netOutputVat, true, language)}
          </p>
        </div>
        <div>
          <p className="text-ink-muted">
            {tx(
              language,
              `Net Input VAT Credit (${maskebariReport.purchaseCount} bills)`,
              `खुद खरिद भ्याट क्रेडिट (${maskebariReport.purchaseCount} बिल)`
            )}
          </p>
          <p className="mt-1 text-base font-semibold font-mono tabular-nums text-ink-primary">
            {formatNpr(maskebariReport.netInputVat, true, language)}
          </p>
        </div>
        <div>
          <p className="text-ink-muted">
            {tx(language, 'Period Net VAT Payable / (Credit)', 'अवधिमा तिर्नुपर्ने खुद भ्याट / (क्रेडिट)')}
          </p>
          <p className="mt-1 text-lg font-bold font-mono tabular-nums text-ink-primary">
            {formatNpr(maskebariReport.netVatPayable, true, language)}
          </p>
        </div>
      </div>

      {(maskebariReport.salesExport !== 0 ||
        maskebariReport.exciseDutyNet !== 0 ||
        maskebariReport.hstEsfNet !== 0) && (
        <div className="pt-3 border-t border-border-hairline grid grid-cols-1 sm:grid-cols-3 gap-4 text-xs">
          <div>
            <span className="text-ink-muted">{tx(language, '0% Export Sales:', '०% निर्यात बिक्री:')}</span>{' '}
            <span className="font-mono font-semibold text-ink-primary">
              {formatNpr(maskebariReport.salesExport, true, language)}
            </span>
          </div>
          <div>
            <span className="text-ink-muted">{tx(language, 'Net Excise Duty (GL 2110):', 'खुद अन्तःशुल्क (GL 2110):')}</span>{' '}
            <span className="font-mono font-semibold text-ink-primary">
              {formatNpr(maskebariReport.exciseDutyNet, true, language)}
            </span>
          </div>
          <div>
            <span className="text-ink-muted">{tx(language, 'Net 5% HST / ESF (GL 2120):', 'खुद HST / ESF (GL 2120):')}</span>{' '}
            <span className="font-mono font-semibold text-ink-primary">
              {formatNpr(maskebariReport.hstEsfNet, true, language)}
            </span>
          </div>
        </div>
      )}
    </section>

    <section className="bg-surface-panel border border-border-hairline rounded-lg overflow-hidden">
      <div className="px-5 py-3.5 border-b border-border-hairline">
        <h3 className="text-sm font-semibold text-ink-primary">
          {tx(
            language,
            `Sales Register (Bikri Khata) — ${maskebariFiltered.invoices.length} Invoices, ${maskebariFiltered.creditNotes.length} CN`,
            `बिक्री खाता — ${maskebariFiltered.invoices.length} बीजक, ${maskebariFiltered.creditNotes.length} क्रेडिट नोट`
          )}
        </h3>
      </div>
      <div className="p-3 md:p-0">
        <DataTable
          size="xs"
          caption={tx(language, 'Maskebari sales register', 'मास्केबारी बिक्री खाता')}
          rows={[
            ...maskebariFiltered.invoices.map((inv) => ({
              id: inv.id,
              dateBs: inv.dateBs,
              docNo: inv.billNo,
              party: `${inv.customerName} (${inv.customerPan || 'N/A'})`,
              taxable: inv.taxableAmount,
              exempt: inv.nonTaxableAmount,
              vat: inv.vatAmount,
              total: inv.totalAmount,
              negative: false,
              muted: inv.status === 'REVERSED',
            })),
            ...maskebariFiltered.creditNotes.map((cn) => ({
              id: cn.id,
              dateBs: cn.dateBs,
              docNo: cn.creditNoteNo,
              party: `${cn.customerName} (${tx(language, 'Against', 'सन्दर्भ')} ${cn.originalBillNo})`,
              taxable: cn.taxableAmount,
              exempt: cn.nonTaxableAmount,
              vat: cn.vatAmount,
              total: cn.totalAmount,
              negative: true,
              muted: false,
            })),
          ]}
          rowKey={(r) => r.id}
          emptyTitle={tx(language, 'No sales documents in this period.', 'यो अवधिमा कुनै बिक्री विवरण छैन।')}
          columns={[
            {
              key: 'date',
              header: tx(language, 'Date (BS)', 'मिति (बि.सं.)'),
              muted: true,
              cell: (r) => formatBsDisplay(r.dateBs, language),
            },
            {
              key: 'docNo',
              header: tx(language, 'Bill No', 'बिल नं.'),
              primary: true,
              cell: (r) => (
                <span className={`font-mono ${r.negative ? 'text-status-critical font-medium' : r.muted ? 'text-ink-muted' : ''}`}>
                  {r.docNo}
                </span>
              ),
            },
            {
              key: 'party',
              header: tx(language, 'Buyer & PAN', 'ग्राहक र PAN'),
              cell: (r) => (
                <span className={r.negative ? 'text-status-critical' : r.muted ? 'text-ink-muted' : ''}>
                  {r.party}
                </span>
              ),
            },
            {
              key: 'taxable',
              header: tx(language, 'Taxable', 'करयोग्य'),
              align: 'right',
              numeric: true,
              hideOnMobile: true,
              cell: (r) => `${r.negative ? '-' : ''}${formatNpr(r.taxable, false, language)}`,
            },
            {
              key: 'exempt',
              header: tx(language, 'Exempt', 'करछुट'),
              align: 'right',
              numeric: true,
              hideOnMobile: true,
              cell: (r) => `${r.negative ? '-' : ''}${formatNpr(r.exempt, false, language)}`,
            },
            {
              key: 'vat',
              header: tx(language, '13% VAT', '१३% भ्याट'),
              align: 'right',
              numeric: true,
              cell: (r) => `${r.negative ? '-' : ''}${formatNpr(r.vat, false, language)}`,
            },
            {
              key: 'total',
              header: tx(language, 'Gross Total', 'कुल जम्मा'),
              align: 'right',
              numeric: true,
              cell: (r) => (
                <span className={`font-medium ${r.negative ? 'text-status-critical' : ''}`}>
                  {r.negative ? '-' : ''}
                  {formatNpr(r.total, false, language)}
                </span>
              ),
            },
          ]}
        />
      </div>
    </section>

    <section className="bg-surface-panel border border-border-hairline rounded-lg overflow-hidden">
      <div className="px-5 py-3.5 border-b border-border-hairline">
        <h3 className="text-sm font-semibold text-ink-primary">
          {tx(
            language,
            `Purchase Register (Kharid Khata) — ${maskebariFiltered.purchases.length} Bills, ${maskebariFiltered.debitNotes.length} DN`,
            `खरिद खाता — ${maskebariFiltered.purchases.length} बिल, ${maskebariFiltered.debitNotes.length} डेबिट नोट`
          )}
        </h3>
      </div>
      <div className="p-3 md:p-0">
        <DataTable
          size="xs"
          caption={tx(language, 'Maskebari purchase register', 'मास्केबारी खरिद खाता')}
          rows={[
            ...maskebariFiltered.purchases.map((p) => ({
              id: p.id,
              dateBs: p.dateBs,
              docNo: `${p.billRefNo} (${p.supplierInvoiceNo})`,
              party: `${p.supplierName} (${p.supplierPan || 'N/A'})`,
              taxable: p.vatAmount > 0 ? p.baseAmount : 0,
              nonVat: p.vatAmount === 0 ? p.baseAmount : 0,
              vat: p.vatAmount,
              total: p.grossAmount,
              negative: false,
            })),
            ...maskebariFiltered.debitNotes.map((dn) => ({
              id: dn.id,
              dateBs: dn.dateBs,
              docNo: dn.debitNoteNo,
              party: `${dn.supplierName} (${tx(language, 'Against', 'सन्दर्भ')} ${dn.originalBillRefNo})`,
              taxable: dn.vatAmount > 0 ? dn.baseAmount : 0,
              nonVat: dn.vatAmount === 0 ? dn.baseAmount : 0,
              vat: dn.vatAmount,
              total: dn.totalAmount,
              negative: true,
            })),
          ]}
          rowKey={(r) => r.id}
          emptyTitle={tx(language, 'No purchase documents in this period.', 'यो अवधिमा कुनै खरिद विवरण छैन।')}
          columns={[
            {
              key: 'date',
              header: tx(language, 'Date (BS)', 'मिति (बि.सं.)'),
              muted: true,
              cell: (r) => formatBsDisplay(r.dateBs, language),
            },
            {
              key: 'docNo',
              header: tx(language, 'Ref / Supplier Bill', 'सन्दर्भ / आपूर्तिकर्ता बिल'),
              primary: true,
              cell: (r) => (
                <span className={`font-mono ${r.negative ? 'text-status-caution font-medium' : ''}`}>{r.docNo}</span>
              ),
            },
            {
              key: 'party',
              header: tx(language, 'Supplier & PAN', 'आपूर्तिकर्ता र PAN'),
              cell: (r) => <span className={r.negative ? 'text-status-caution' : ''}>{r.party}</span>,
            },
            {
              key: 'taxable',
              header: tx(language, 'Taxable', 'करयोग्य'),
              align: 'right',
              numeric: true,
              hideOnMobile: true,
              cell: (r) => `${r.negative ? '-' : ''}${formatNpr(r.taxable, false, language)}`,
            },
            {
              key: 'nonVat',
              header: tx(language, 'Non-VAT', 'गैर-भ्याट'),
              align: 'right',
              numeric: true,
              hideOnMobile: true,
              cell: (r) => `${r.negative ? '-' : ''}${formatNpr(r.nonVat, false, language)}`,
            },
            {
              key: 'vat',
              header: tx(language, '13% Input VAT', 'खरिद भ्याट (१३%)'),
              align: 'right',
              numeric: true,
              cell: (r) => `${r.negative ? '-' : ''}${formatNpr(r.vat, false, language)}`,
            },
            {
              key: 'total',
              header: tx(language, 'Gross Total', 'कुल जम्मा'),
              align: 'right',
              numeric: true,
              cell: (r) => (
                <span className={`font-medium ${r.negative ? 'text-status-caution' : ''}`}>
                  {r.negative ? '-' : ''}
                  {formatNpr(r.total, false, language)}
                </span>
              ),
            },
          ]}
        />
      </div>
    </section>
  </div>
);
