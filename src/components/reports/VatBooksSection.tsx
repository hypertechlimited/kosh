import React from 'react';
import { formatBsDisplay, formatNpr } from '../../core/bikramSambat';
import type { buildIrdPurchaseVatBook, buildIrdSalesVatBook } from '../../core/doubleEntry';
import { tx } from '../../core/i18n';
import type { Language } from '../../core/types';
import { DataTable } from '../ui';

export interface SalesVatBookSectionProps {
  legalName: string;
  panVatNo: string;
  maskebariFy: string;
  maskebariMonth: string;
  language: Language;
  salesVatBook: ReturnType<typeof buildIrdSalesVatBook>;
}

export const SalesVatBookSection: React.FC<SalesVatBookSectionProps> = ({
  legalName,
  panVatNo,
  maskebariFy,
  maskebariMonth,
  language,
  salesVatBook,
}) => (
  <section className="bg-surface-panel border border-border-hairline rounded-lg overflow-hidden">
    <div className="px-5 py-4 border-b border-border-hairline flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
      <div>
        <h2 className="text-base font-semibold text-ink-primary">
          {tx(
            language,
            'IRD Sales VAT Book (Bikri Khata — Annex 5)',
            'आन्तरिक राजस्व बिक्री खाता (Bikri Khata — अनुसूची ५)'
          )}
        </h2>
        <p className="text-xs text-ink-muted mt-0.5">
          {legalName} · PAN/VAT: <span className="font-mono">{panVatNo}</span> · FY {maskebariFy}
          {maskebariMonth !== 'ALL' ? ` · ${maskebariMonth}` : ''}
        </p>
      </div>
      <div className="text-xs font-mono tabular-nums text-ink-secondary">
        {salesVatBook.totals.invoiceCount} {tx(language, 'Invoices', 'बीजक')} · {salesVatBook.totals.creditNoteCount}{' '}
        {tx(language, 'CN', 'क्रेडिट नोट')}
      </div>
    </div>

    <div className="p-3 md:p-0">
      <DataTable
        size="xs"
        showFooter
        caption={tx(language, 'IRD Sales VAT Book', 'आन्तरिक राजस्व बिक्री खाता')}
        rows={salesVatBook.rows}
        rowKey={(r) => r.id}
        emptyTitle={tx(
          language,
          'No sales invoices or credit notes in the selected BS period.',
          'छानिएको अवधिमा कुनै बिक्री बीजक वा क्रेडिट नोट छैन।'
        )}
        columns={[
          {
            key: 'date',
            header: tx(language, 'Date (BS / AD)', 'मिति (बि.सं.)'),
            muted: true,
            footer: tx(language, 'Net Sales Totals', 'खुद बिक्री जम्मा'),
            footerColSpan: 4,
            cell: (r) => (
              <div className="whitespace-nowrap">
                <div>{formatBsDisplay(r.dateBs, language)}</div>
                <div className="font-mono text-xs text-ink-muted">{r.dateAd}</div>
              </div>
            ),
          },
          {
            key: 'bill',
            header: tx(language, 'Bill / CN No', 'बीजक / CN नं.'),
            primary: true,
            cell: (r) => (
              <div className={`font-mono whitespace-nowrap ${r.documentType === 'CREDIT_NOTE' ? 'text-status-critical' : ''}`}>
                <div className="font-medium">{r.billNo}</div>
                {r.originalRef ? (
                  <div className="text-xs">
                    {tx(language, 'Ref:', 'सन्दर्भ:')} {r.originalRef}
                  </div>
                ) : null}
              </div>
            ),
          },
          {
            key: 'buyer',
            header: tx(language, 'Buyer Name', 'खरिदकर्ताको नाम'),
            cell: (r) => (
              <span className={`font-medium ${r.documentType === 'CREDIT_NOTE' ? 'text-status-critical' : ''}`}>
                {r.customerName}
              </span>
            ),
          },
          {
            key: 'pan',
            header: tx(language, 'Buyer PAN', 'खरिदकर्ताको PAN'),
            hideOnMobile: true,
            cell: (r) => <span className="font-mono">{r.customerPan}</span>,
          },
          {
            key: 'total',
            header: tx(language, 'Total Sales', 'जम्मा बिक्री'),
            align: 'right',
            numeric: true,
            footer: formatNpr(salesVatBook.totals.totalSales, language === 'ne', language),
            cell: (r) => formatNpr(r.totalSales, false, language),
          },
          {
            key: 'exempt',
            header: tx(language, 'Exempt Sales', 'कर नलाग्ने बिक्री'),
            align: 'right',
            numeric: true,
            hideOnMobile: true,
            footer: formatNpr(salesVatBook.totals.nonTaxableSales, language === 'ne', language),
            cell: (r) => formatNpr(r.nonTaxableSales, false, language),
          },
          {
            key: 'taxable',
            header: tx(language, 'Taxable Sales', 'करयोग्य बिक्री'),
            align: 'right',
            numeric: true,
            hideOnMobile: true,
            footer: formatNpr(salesVatBook.totals.taxableSales, language === 'ne', language),
            cell: (r) => formatNpr(r.taxableSales, false, language),
          },
          {
            key: 'vat',
            header: tx(language, '13% VAT', 'कर (१३% भ्याट)'),
            align: 'right',
            numeric: true,
            footer: (
              <span className="text-ink-primary font-semibold">
                {formatNpr(salesVatBook.totals.vatAmount, language === 'ne', language)}
              </span>
            ),
            cell: (r) => <span className="font-medium">{formatNpr(r.vatAmount, false, language)}</span>,
          },
        ]}
      />
    </div>
  </section>
);

export interface PurchaseVatBookSectionProps {
  legalName: string;
  panVatNo: string;
  maskebariFy: string;
  maskebariMonth: string;
  language: Language;
  purchaseVatBook: ReturnType<typeof buildIrdPurchaseVatBook>;
}

export const PurchaseVatBookSection: React.FC<PurchaseVatBookSectionProps> = ({
  legalName,
  panVatNo,
  maskebariFy,
  maskebariMonth,
  language,
  purchaseVatBook,
}) => (
  <section className="bg-surface-panel border border-border-hairline rounded-lg overflow-hidden">
    <div className="px-5 py-4 border-b border-border-hairline flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
      <div>
        <h2 className="text-base font-semibold text-ink-primary">
          {tx(
            language,
            'IRD Purchase VAT Book (Kharid Khata — Annex 6)',
            'आन्तरिक राजस्व खरिद खाता (Kharid Khata — अनुसूची ६)'
          )}
        </h2>
        <p className="text-xs text-ink-muted mt-0.5">
          {legalName} · PAN/VAT: <span className="font-mono">{panVatNo}</span> · FY {maskebariFy}
          {maskebariMonth !== 'ALL' ? ` · ${maskebariMonth}` : ''}
        </p>
      </div>
      <div className="text-xs font-mono tabular-nums text-ink-secondary">
        {purchaseVatBook.totals.purchaseCount} {tx(language, 'Bills', 'बिल')} ·{' '}
        {purchaseVatBook.totals.debitNoteCount} {tx(language, 'DN', 'डेबिट नोट')}
      </div>
    </div>

    <div className="p-3 md:p-0">
      <DataTable
        size="xs"
        showFooter
        caption={tx(language, 'IRD Purchase VAT Book', 'आन्तरिक राजस्व खरिद खाता')}
        rows={purchaseVatBook.rows}
        rowKey={(r) => r.id}
        emptyTitle={tx(
          language,
          'No purchase bills or debit notes in the selected BS period.',
          'छानिएको अवधिमा कुनै खरिद बिल वा डेबिट नोट छैन।'
        )}
        columns={[
          {
            key: 'date',
            header: tx(language, 'Date (BS / AD)', 'मिति (बि.सं.)'),
            muted: true,
            footer: tx(language, 'Net Purchase Totals', 'खुद खरिद जम्मा'),
            footerColSpan: 4,
            cell: (r) => (
              <div className="whitespace-nowrap">
                <div>{formatBsDisplay(r.dateBs, language)}</div>
                <div className="font-mono text-xs text-ink-muted">{r.dateAd}</div>
              </div>
            ),
          },
          {
            key: 'ref',
            header: tx(language, 'Ref / Supplier Bill', 'बिल / सन्दर्भ नं.'),
            primary: true,
            cell: (r) => (
              <div className={`font-mono whitespace-nowrap ${r.documentType === 'DEBIT_NOTE' ? 'text-status-caution' : ''}`}>
                <div className="font-medium">{r.internalRef}</div>
                <div className="text-xs text-ink-muted">{r.supplierInvoiceNo}</div>
              </div>
            ),
          },
          {
            key: 'supplier',
            header: tx(language, 'Supplier Name', 'आपूर्तिकर्ताको नाम'),
            cell: (r) => (
              <span className={`font-medium ${r.documentType === 'DEBIT_NOTE' ? 'text-status-caution' : ''}`}>
                {r.supplierName}
              </span>
            ),
          },
          {
            key: 'pan',
            header: tx(language, 'Supplier PAN', 'आपूर्तिकर्ता PAN'),
            hideOnMobile: true,
            cell: (r) => <span className="font-mono">{r.supplierPan}</span>,
          },
          {
            key: 'total',
            header: tx(language, 'Total Purchase', 'जम्मा खरिद'),
            align: 'right',
            numeric: true,
            footer: formatNpr(purchaseVatBook.totals.totalPurchase, language === 'ne', language),
            cell: (r) => formatNpr(r.totalPurchase, false, language),
          },
          {
            key: 'exempt',
            header: tx(language, 'Non-VAT / Exempt', 'भ्याट नलाग्ने'),
            align: 'right',
            numeric: true,
            hideOnMobile: true,
            footer: formatNpr(purchaseVatBook.totals.nonTaxablePurchase, language === 'ne', language),
            cell: (r) => formatNpr(r.nonTaxablePurchase, false, language),
          },
          {
            key: 'taxable',
            header: tx(language, 'Taxable Purchase', 'करयोग्य खरिद'),
            align: 'right',
            numeric: true,
            hideOnMobile: true,
            footer: formatNpr(purchaseVatBook.totals.taxablePurchase, language === 'ne', language),
            cell: (r) => formatNpr(r.taxablePurchase, false, language),
          },
          {
            key: 'vat',
            header: tx(language, '13% Input VAT', 'खरिद भ्याट (१३%)'),
            align: 'right',
            numeric: true,
            footer: (
              <span className="text-ink-primary font-semibold">
                {formatNpr(purchaseVatBook.totals.vatAmount, language === 'ne', language)}
              </span>
            ),
            cell: (r) => <span className="font-medium">{formatNpr(r.vatAmount, false, language)}</span>,
          },
        ]}
      />
    </div>
  </section>
);
