import React from 'react';
import { ArrowDownLeft, ArrowUpRight, Check, Copy, FileText, MessageCircle } from 'lucide-react';
import { formatBsDisplay, formatNpr } from '../../core/bikramSambat';
import type { PartyUdharoBalance } from '../../core/doubleEntry';
import { tx } from '../../core/i18n';
import { buildWhatsAppShareUrl } from '../../core/shareTemplates';
import type { Language, Party, UdharoSettlement } from '../../core/types';
import { Button, DataTable } from '../ui';

interface AgingFlatRow {
  key: string;
  partyName: string;
  side: 'RECEIVABLE' | 'PAYABLE';
  d30: number;
  d60: number;
  d90: number;
  d90Plus: number;
  total: number;
}

interface UdharoSettlementSectionProps {
  language: Language;
  focusTarget?: string;
  showAging: boolean;
  asOfBs: string;
  agingFlatRows: AgingFlatRow[];
  partyBalances: PartyUdharoBalance[];
  settlements: UdharoSettlement[];
  copiedPartyId: string | null;
  buildPartyReminder: (row: PartyUdharoBalance) => string;
  onCopyReminder: (row: PartyUdharoBalance) => void;
  onOpenStatement: (party: Party) => void;
  onOpenSettle: (row: PartyUdharoBalance, direction: UdharoSettlement['direction']) => void;
}

export const UdharoSettlementSection: React.FC<UdharoSettlementSectionProps> = ({
  language,
  focusTarget,
  showAging,
  asOfBs,
  agingFlatRows,
  partyBalances,
  settlements,
  copiedPartyId,
  buildPartyReminder,
  onCopyReminder,
  onOpenStatement,
  onOpenSettle,
}) => (
  <>
    {showAging && (
      <section className="bg-surface-panel border border-border-hairline rounded-lg overflow-hidden">
        <div className="px-5 py-3.5 border-b border-border-hairline flex items-center justify-between">
          <div>
            <h2 className="text-sm font-semibold text-ink-primary">
              {tx(
                language,
                `Udharo Aging Schedule (FIFO as of ${formatBsDisplay(asOfBs, language)})`,
                `उधारो म्याद तालिका (FIFO · ${formatBsDisplay(asOfBs, language)} सम्म)`
              )}
            </h2>
            <p className="text-xs text-ink-muted">
              {tx(
                language,
                'Groups unpaid UDHARO invoices & payable supplier bills into 0–30, 31–60, 61–90, and 90+ BS day buckets.',
                'तिर्न/उठ्न बाँकी उधारो बिलहरूलाई ०–३०, ३१–६०, ६१–९० र ९०+ दिनमा वर्गीकरण गर्छ।'
              )}
            </p>
          </div>
        </div>
        <DataTable
          caption={tx(language, 'Udharo aging buckets', 'उधारो अवधि वर्गीकरण')}
          rows={agingFlatRows}
          rowKey={(row) => row.key}
          emptyTitle={tx(language, 'No outstanding udharo balances.', 'उधारो बाँकी छैन।')}
          columns={[
            {
              key: 'party',
              header: tx(language, 'Party', 'असामी'),
              primary: true,
              cell: (row) => <span className="font-medium text-ink-primary">{row.partyName}</span>,
            },
            {
              key: 'side',
              header: tx(language, 'Side', 'पक्ष'),
              muted: true,
              cell: (row) =>
                row.side === 'RECEIVABLE' ? (
                  <span className="text-teal-800 dark:text-teal-400">{tx(language, 'Receivable', 'उठ्नुपर्ने')}</span>
                ) : (
                  <span className="text-amber-800 dark:text-amber-400">{tx(language, 'Payable', 'तिर्नुपर्ने')}</span>
                ),
            },
            {
              key: 'd30',
              header: tx(language, '0–30 Days', '०–३० दिन'),
              align: 'right',
              numeric: true,
              cell: (row) => formatNpr(row.d30, false, language),
            },
            {
              key: 'd60',
              header: tx(language, '31–60 Days', '३१–६० दिन'),
              align: 'right',
              numeric: true,
              cell: (row) => formatNpr(row.d60, false, language),
            },
            {
              key: 'd90',
              header: tx(language, '61–90 Days', '६१–९० दिन'),
              align: 'right',
              numeric: true,
              hideOnMobile: true,
              cell: (row) => formatNpr(row.d90, false, language),
            },
            {
              key: 'd90Plus',
              header: tx(language, '90+ Days', '९०+ दिन'),
              align: 'right',
              numeric: true,
              cell: (row) => (
                <span className={row.d90Plus > 0 ? 'text-status-critical font-semibold' : ''}>
                  {formatNpr(row.d90Plus, false, language)}
                </span>
              ),
            },
            {
              key: 'total',
              header: tx(language, 'Total Due', 'जम्मा बाँकी'),
              align: 'right',
              numeric: true,
              cell: (row) => <span className="font-semibold">{formatNpr(row.total, false, language)}</span>,
            },
          ]}
        />
      </section>
    )}

    <section
      id="udharo-settlement-card"
      className={`bg-surface-panel border border-border-hairline rounded-lg overflow-hidden ${focusTarget === 'udharo-settlement-card' ? 'kosh-focus-highlight' : ''}`}
    >
      {/* Compact Mobile Card View */}
      <div className="md:hidden divide-y divide-border-hairline">
        {partyBalances.map((row) => (
          <div key={row.party.id} className="p-4 space-y-2 text-xs">
            <div className="flex items-start justify-between gap-2">
              <div className="min-w-0">
                <p className="font-semibold text-ink-primary truncate">{row.party.name}</p>
                <p className="text-xs text-ink-muted font-mono">
                  PAN {row.party.panVatNo || tx(language, 'Unregistered', 'गैर-भ्याट')} · {row.party.role}
                </p>
              </div>
              <span className="text-xs text-ink-muted whitespace-nowrap">
                {formatBsDisplay(row.lastActivityBs, language)}
              </span>
            </div>
            <div className="grid grid-cols-2 gap-2 pt-1">
              <div>
                <span className="text-xs text-ink-muted block">{tx(language, 'To Receive (Udharo)', 'उठ्नुपर्ने (उधारो)')}</span>
                <span className="font-mono tabular-nums font-semibold text-ink-primary">
                  {row.receivableBalance > 0 ? formatNpr(row.receivableBalance, false, language) : '-'}
                </span>
              </div>
              <div className="text-right">
                <span className="text-xs text-ink-muted block">{tx(language, 'To Pay (Supplier)', 'तिर्नुपर्ने (आपूर्तिकर्ता)')}</span>
                <span className="font-mono tabular-nums font-semibold text-ink-primary">
                  {row.payableBalance > 0 ? formatNpr(row.payableBalance, false, language) : '-'}
                </span>
              </div>
            </div>
            <div className="flex flex-wrap justify-end gap-2 pt-1">
              <Button size="xs" variant="secondary" onClick={() => onOpenStatement(row.party)}>
                <FileText className="w-3 h-3" aria-hidden="true" />
                {tx(language, 'Statement', 'खाता')}
              </Button>
              {row.receivableBalance > 0 && (
                <>
                  <Button size="xs" variant="secondary" onClick={() => onCopyReminder(row)}>
                    {copiedPartyId === row.party.id ? (
                      <Check className="w-3 h-3 text-emerald-700" aria-hidden="true" />
                    ) : (
                      <Copy className="w-3 h-3" aria-hidden="true" />
                    )}
                    {copiedPartyId === row.party.id
                      ? tx(language, 'Copied', 'कपी भयो')
                      : tx(language, 'Remind', 'सन्देश')}
                  </Button>
                  <a
                    href={buildWhatsAppShareUrl(row.party.phone, buildPartyReminder(row))}
                    target="_blank"
                    rel="noopener noreferrer"
                    aria-label={tx(language, `WhatsApp reminder to ${row.party.name}`, `${row.party.name} लाई WhatsApp सन्देश`)}
                    className="inline-flex items-center gap-1 min-h-7 px-2 py-1 text-xs font-medium text-emerald-700 dark:text-emerald-300 bg-surface-panel border border-status-positive-border/60 rounded-md hover:bg-emerald-50 dark:hover:bg-emerald-950/40 transition-colors"
                  >
                    <MessageCircle className="w-3 h-3" aria-hidden="true" />
                    WhatsApp
                  </a>
                </>
              )}
              {(row.party.role === 'CUSTOMER' || row.party.role === 'BOTH') && (
                <Button size="xs" variant="subtle" onClick={() => onOpenSettle(row, 'RECEIPT_FROM_CUSTOMER')}>
                  <ArrowDownLeft className="w-3 h-3" aria-hidden="true" />
                  {tx(language, 'Collect', 'असुली')}
                </Button>
              )}
              {(row.party.role === 'SUPPLIER' || row.party.role === 'BOTH') && (
                <Button size="xs" variant="secondary" onClick={() => onOpenSettle(row, 'PAYMENT_TO_SUPPLIER')}>
                  <ArrowUpRight className="w-3 h-3" aria-hidden="true" />
                  {tx(language, 'Pay', 'भुक्तानी')}
                </Button>
              )}
            </div>
          </div>
        ))}
      </div>

      {/* Desktop Table */}
      <div className="hidden md:block">
        <DataTable
          caption={tx(language, 'Party udharo balances', 'असामी उधारो मौज्दात')}
          rows={partyBalances}
          rowKey={(row) => row.party.id}
          emptyTitle={tx(language, 'No parties registered yet.', 'कुनै असामी दर्ता छैन।')}
          columns={[
            {
              key: 'party',
              header: tx(language, 'Party Name', 'असामीको नाम'),
              primary: true,
              cell: (row) => (
                <div>
                  <div className="font-medium text-ink-primary">{row.party.name}</div>
                  <div className="text-xs text-ink-muted">
                    {row.party.address} · {row.party.phone}
                  </div>
                </div>
              ),
            },
            {
              key: 'pan',
              header: tx(language, 'PAN / Credit Limit', 'PAN / उधारो सीमा'),
              cell: (row) => {
                const overLimit =
                  row.party.creditLimitNpr > 0 && row.receivableBalance > row.party.creditLimitNpr;
                return (
                  <div className="text-ink-secondary font-mono">
                    <div>{row.party.panVatNo || tx(language, 'Unregistered', 'गैर-भ्याट')} · {row.party.role}</div>
                    {row.party.creditLimitNpr > 0 ? (
                      <div className={`text-xs ${overLimit ? 'text-status-critical font-medium' : 'text-ink-muted'}`}>
                        {tx(language, 'Limit', 'सीमा')} {formatNpr(row.party.creditLimitNpr, false, language)}{' '}
                        {overLimit ? tx(language, '(Over)', '(नाघेको)') : ''}
                      </div>
                    ) : null}
                  </div>
                );
              },
            },
            {
              key: 'last',
              header: tx(language, 'Last Activity (BS)', 'पछिल्लो कारोबार'),
              muted: true,
              cell: (row) => <span className="whitespace-nowrap">{formatBsDisplay(row.lastActivityBs, language)}</span>,
            },
            {
              key: 'receivable',
              header: tx(language, 'To Receive (Udharo)', 'उठ्नुपर्ने (उधारो)'),
              align: 'right',
              numeric: true,
              cell: (row) => (
                <span className="font-medium text-ink-primary whitespace-nowrap">
                  {row.receivableBalance > 0 ? formatNpr(row.receivableBalance, false, language) : '-'}
                </span>
              ),
            },
            {
              key: 'payable',
              header: tx(language, 'To Pay (Supplier)', 'तिर्नुपर्ने (आपूर्तिकर्ता)'),
              align: 'right',
              numeric: true,
              cell: (row) => (
                <span className="font-medium text-ink-primary whitespace-nowrap">
                  {row.payableBalance > 0 ? formatNpr(row.payableBalance, false, language) : '-'}
                </span>
              ),
            },
            {
              key: 'actions',
              header: tx(language, 'Actions', 'कार्यहरू'),
              align: 'right',
              cell: (row) => (
                <div className="inline-flex items-center gap-1 whitespace-nowrap">
                  <Button
                    size="xs"
                    variant="ghost"
                    onClick={() => onOpenStatement(row.party)}
                    className="px-2"
                  >
                    <FileText className="w-3.5 h-3.5" aria-hidden="true" />
                    {tx(language, 'Khata', 'खाता')}
                  </Button>
                  {row.receivableBalance > 0 ? (
                    <>
                      <Button
                        size="xs"
                        variant="ghost"
                        onClick={() => onCopyReminder(row)}
                        title={tx(language, 'Copy SMS/WhatsApp payment reminder', 'उधारो रिमाइन्डर कपी गर्नुहोस्')}
                        className="px-2"
                      >
                        {copiedPartyId === row.party.id ? (
                          <Check className="w-3.5 h-3.5 text-emerald-700" aria-hidden="true" />
                        ) : (
                          <Copy className="w-3.5 h-3.5" aria-hidden="true" />
                        )}
                      </Button>
                      <a
                        href={buildWhatsAppShareUrl(row.party.phone, buildPartyReminder(row))}
                        target="_blank"
                        rel="noopener noreferrer"
                        title={tx(language, 'Send Udharo reminder on WhatsApp', 'WhatsApp मा उधारो रिमाइन्डर पठाउनुहोस्')}
                        aria-label={tx(language, `WhatsApp reminder to ${row.party.name}`, `${row.party.name} लाई WhatsApp सन्देश`)}
                        className="inline-flex items-center justify-center min-h-7 px-2 py-1 text-xs font-medium text-emerald-800 dark:text-emerald-300 bg-surface-panel border border-status-positive-border/60 rounded-md hover:bg-emerald-50 dark:hover:bg-emerald-950/40 transition-colors duration-(--duration-fast)"
                      >
                        <MessageCircle className="w-3.5 h-3.5" aria-hidden="true" />
                      </a>
                    </>
                  ) : null}
                  {row.party.role === 'CUSTOMER' || row.party.role === 'BOTH' ? (
                    <Button
                      size="xs"
                      variant="subtle"
                      onClick={() => onOpenSettle(row, 'RECEIPT_FROM_CUSTOMER')}
                    >
                      <ArrowDownLeft className="w-3.5 h-3.5" aria-hidden="true" />
                      {tx(language, 'Collect', 'असुली')}
                    </Button>
                  ) : null}
                  {row.party.role === 'SUPPLIER' || row.party.role === 'BOTH' ? (
                    <Button
                      size="xs"
                      variant="secondary"
                      onClick={() => onOpenSettle(row, 'PAYMENT_TO_SUPPLIER')}
                    >
                      <ArrowUpRight className="w-3.5 h-3.5" aria-hidden="true" />
                      {tx(language, 'Pay', 'भुक्तानी')}
                    </Button>
                  ) : null}
                </div>
              ),
            },
          ]}
        />
      </div>
    </section>

    {settlements.length > 0 && (
      <section className="bg-surface-panel border border-border-hairline rounded-lg overflow-hidden">
        <div className="px-5 py-3.5 border-b border-border-hairline">
          <h3 className="text-sm font-semibold text-ink-primary">
            {tx(language, 'Recent Udharo Settlements', 'हालैका उधारो भुक्तानी र असुली')}
          </h3>
        </div>
        <div className="p-3 md:p-0">
          <DataTable
            caption={tx(language, 'Recent Udharo Settlements', 'हालैका उधारो भुक्तानी र असुली')}
            rows={settlements}
            rowKey={(s) => s.id}
            columns={[
              {
                key: 'receiptNo',
                header: tx(language, 'Receipt No', 'रसिद नं.'),
                primary: true,
                cell: (s) => <span className="font-mono font-medium text-ink-primary">{s.receiptNo}</span>,
              },
              {
                key: 'date',
                header: tx(language, 'Date (BS)', 'मिति (बि.सं.)'),
                muted: true,
                cell: (s) => formatBsDisplay(s.dateBs, language),
              },
              {
                key: 'party',
                header: tx(language, 'Party', 'असामी'),
                cell: (s) => <span className="text-ink-primary">{s.partyName}</span>,
              },
              {
                key: 'method',
                header: tx(language, 'Method & Note', 'माध्यम र कैफियत'),
                muted: true,
                cell: (s) => `${s.method.replace('_', ' ')} · ${s.referenceNote}`,
              },
              {
                key: 'amount',
                header: tx(language, 'Amount (NPR)', 'रकम (रु)'),
                align: 'right',
                numeric: true,
                cell: (s) => <span className="font-medium text-ink-primary">{formatNpr(s.amount, false, language)}</span>,
              },
            ]}
          />
        </div>
      </section>
    )}
  </>
);
