import React from 'react';
import { RotateCcw } from 'lucide-react';
import { formatBsDisplay, formatNpr } from '../../core/bikramSambat';
import type { getGodownList } from '../../core/irdEngine';
import type { PreFilingIssue } from '../../core/ird/preFilingChecks';
import { tx } from '../../core/i18n';
import type { Language, PurchaseBill, PurchaseDebitNote } from '../../core/types';
import { PreFilingBadge } from '../compliance/PreFilingBadge';
import { Button, DataTable, StatusLabel } from '../ui';

interface PurchasesRegisterSectionsProps {
  purchases: PurchaseBill[];
  debitNotes: PurchaseDebitNote[];
  godowns: ReturnType<typeof getGodownList>;
  language: Language;
  focusTarget?: string;
  preFilingIssuesByPurchase: Record<string, PreFilingIssue[]>;
  onDepositTds: (purchaseId: string) => void;
  onOpenDebitNote: (purchase: PurchaseBill) => void;
}

export const PurchasesRegisterSections: React.FC<PurchasesRegisterSectionsProps> = ({
  purchases,
  debitNotes,
  godowns,
  language,
  focusTarget,
  preFilingIssuesByPurchase,
  onDepositTds,
  onOpenDebitNote,
}) => (
  <>
    <section
      id="purchase-entry-card"
      className={`bg-surface-panel border border-border-hairline rounded-lg overflow-hidden ${focusTarget === 'purchase-entry-card' ? 'kosh-focus-highlight' : ''}`}
    >
      <div className="p-3 md:p-0">
        <DataTable
          rows={purchases}
          rowKey={(p) => p.id}
          caption={tx(language, 'Purchase bills and TDS register', 'खरिद बिल र TDS दर्ता')}
          emptyTitle={tx(language, 'No purchase bills recorded yet.', 'अहिलेसम्म कुनै खरिद बिल दर्ता भएको छैन।')}
          columns={[
            {
              key: 'ref',
              primary: true,
              header: tx(language, 'Ref / Supplier Bill', 'सन्दर्भ / साहुको बिल'),
              cell: (p) => (
                <div>
                  <div className="flex items-center gap-1.5 whitespace-nowrap">
                    <span className="font-mono font-medium text-ink-primary whitespace-nowrap">{p.billRefNo}</span>
                    <PreFilingBadge issues={preFilingIssuesByPurchase[p.id]} language={language} />
                  </div>
                  <div className="text-xs text-ink-muted font-mono">
                    {tx(language, 'Inv:', 'बिल:')} {p.supplierInvoiceNo}
                  </div>
                </div>
              ),
            },
            {
              key: 'date',
              header: tx(language, 'Date (BS)', 'मिति (वि.सं.)'),
              muted: true,
              cell: (p) => <span className="whitespace-nowrap">{formatBsDisplay(p.dateBs, language)}</span>,
            },
            {
              key: 'supplier',
              header: tx(language, 'Supplier & PAN', 'आपूर्तिकर्ता र प्यान'),
              cell: (p) => (
                <div>
                  <div className="font-medium text-ink-primary">{p.supplierName}</div>
                  <div className="text-xs text-ink-muted font-mono">
                    {tx(language, 'PAN', 'प्यान')} {p.supplierPan || 'N/A'}
                    {p.paymentMethod && p.paymentMethod !== 'PAYABLE'
                      ? ` · ${p.paymentMethod === 'CASH' ? tx(language, 'Cash', 'नगद') : tx(language, 'Bank', 'बैंक')}`
                      : ''}
                    {p.godownId && godowns.length > 1
                      ? ` · ${godowns.find((g) => g.id === p.godownId)?.name ?? p.godownId}`
                      : ''}
                    {p.landedCostAmount ? ` · ${tx(language, 'Landed', 'ढुवानी')} +${formatNpr(p.landedCostAmount, false, language)}` : ''}
                  </div>
                </div>
              ),
            },
            {
              key: 'baseVat',
              header: tx(language, 'Base + VAT', 'आधार + भ्याट'),
              align: 'right',
              numeric: true,
              cell: (p) => (
                <div className="whitespace-nowrap">
                  <div>{formatNpr(p.baseAmount, false, language)}</div>
                  <div className="text-xs text-ink-muted">
                    {tx(language, 'VAT:', 'भ्याट:')} {formatNpr(p.vatAmount, false, language)}
                  </div>
                </div>
              ),
            },
            {
              key: 'tds',
              header: tx(language, 'TDS Withheld', 'कट्टा TDS'),
              align: 'right',
              numeric: true,
              cell: (p) =>
                p.tdsAmount > 0 ? (
                  <div className="whitespace-nowrap">
                    <div className="font-medium text-amber-800 dark:text-amber-400">{formatNpr(p.tdsAmount, false, language)}</div>
                    <div className="text-xs text-ink-muted">{p.tdsRatePercent}%</div>
                  </div>
                ) : (
                  <span className="text-ink-muted">0.00</span>
                ),
            },
            {
              key: 'net',
              header: tx(language, 'Net Payable', 'तिर्नुपर्ने खुद'),
              align: 'right',
              numeric: true,
              cell: (p) => (
                <span className="font-semibold text-ink-primary whitespace-nowrap">
                  {formatNpr(p.netPayable, false, language)}
                </span>
              ),
            },
            {
              key: 'actions',
              header: tx(language, 'TDS & Return Actions', 'TDS र फिर्ता कार्य'),
              align: 'right',
              cell: (p) => {
                const remainingBase = p.baseAmount - (p.returnedAmount ?? 0);
                return (
                  <div className="inline-flex items-center justify-end gap-1.5 whitespace-nowrap">
                    {p.tdsAmount === 0 ? (
                      <span className="text-xs text-ink-muted px-1">
                        {tx(language, 'No TDS', 'TDS छैन')}
                      </span>
                    ) : p.tdsDeposited ? (
                      <StatusLabel tone="positive" showIcon={false} transitionKey="DEPOSITED">
                        {tx(language, 'Deposited', 'दाखिला')}
                      </StatusLabel>
                    ) : (
                      <Button
                        size="xs"
                        variant="subtle"
                        onClick={() => onDepositTds(p.id)}
                        title={`${tx(language, 'Due', 'म्याद')} ${formatBsDisplay(p.tdsDueDateBs, language)}`}
                      >
                        {tx(language, 'Deposit TDS', 'TDS दाखिला')}
                      </Button>
                    )}
                    {remainingBase > 0 && (
                      <Button
                        size="xs"
                        variant="ghost"
                        onClick={() => onOpenDebitNote(p)}
                        title={tx(language, 'Purchase Return / Debit Note', 'डेबिट नोट जारी गर्नुहोस्')}
                        className="px-2"
                      >
                        <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
                        <span className="hidden xl:inline">{tx(language, 'Return', 'फिर्ता')}</span>
                      </Button>
                    )}
                  </div>
                );
              },
            },
          ]}
        />
      </div>
    </section>

    {debitNotes.length > 0 && (
      <section className="bg-surface-panel border border-border-hairline rounded-lg overflow-hidden">
        <div className="px-5 py-3.5 border-b border-border-hairline">
          <h3 className="text-sm font-semibold text-ink-primary">
            {tx(language, 'Issued Purchase Debit Notes (Supplier Returns)', 'जारी गरिएका खरिद डेबिट नोट (फिर्ता)')}
          </h3>
        </div>
        <div className="p-3 md:p-0">
          <DataTable
            rows={debitNotes}
            rowKey={(dn) => dn.id}
            caption={tx(language, 'Issued purchase debit notes', 'जारी गरिएका खरिद डेबिट नोट')}
            columns={[
              {
                key: 'debitNoteNo',
                primary: true,
                header: tx(language, 'Debit Note No', 'डेबिट नोट नं'),
                cell: (dn) => <span className="font-mono font-medium text-teal-800 dark:text-teal-400">{dn.debitNoteNo}</span>,
              },
              {
                key: 'original',
                header: tx(language, 'Original Bill', 'मूल बिल'),
                cell: (dn) => <span className="font-mono text-ink-secondary">{dn.originalBillRefNo}</span>,
              },
              {
                key: 'date',
                header: tx(language, 'Date (BS)', 'मिति (वि.सं.)'),
                muted: true,
                cell: (dn) => formatBsDisplay(dn.dateBs, language),
              },
              {
                key: 'reason',
                header: tx(language, 'Supplier & Reason', 'आपूर्तिकर्ता र कारण'),
                cell: (dn) => (
                  <div className="text-ink-secondary">
                    <span className="font-medium text-ink-primary">{dn.supplierName}</span> — {dn.reasonDetail}
                    {dn.reversedTdsAmount ? (
                      <span className="block text-xs text-status-positive font-mono">
                        Reversed undeposited TDS: {formatNpr(dn.reversedTdsAmount, true, language)}
                      </span>
                    ) : null}
                    {dn.tdsCreditAdjustmentNote ? (
                      <span className="block text-xs text-status-caution">{dn.tdsCreditAdjustmentNote}</span>
                    ) : null}
                  </div>
                ),
              },
              {
                key: 'total',
                header: tx(language, 'Returned Total (NPR)', 'फिर्ता जम्मा (रु.)'),
                align: 'right',
                numeric: true,
                cell: (dn) => (
                  <span className="font-medium text-ink-primary">-{formatNpr(dn.totalAmount, false, language)}</span>
                ),
              },
            ]}
          />
        </div>
      </section>
    )}
  </>
);
