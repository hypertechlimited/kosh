import React from 'react';
import { FileText, Pencil } from 'lucide-react';
import { formatNpr } from '../../core/bikramSambat';
import { tx } from '../../core/i18n';
import type { PreFilingIssue } from '../../core/ird/preFilingChecks';
import type { Language, Party } from '../../core/types';
import { PreFilingBadge } from '../compliance/PreFilingBadge';
import { Button, DataTable } from '../ui';

export interface PartyDirectoryPanelProps {
  parties: Party[];
  language: Language;
  focusTarget?: string;
  preFilingIssuesByParty: Record<string, PreFilingIssue[]>;
  onEditParty?: (party: Party) => void;
  onOpenStatement: (party: Party) => void;
}

export const PartyDirectoryPanel: React.FC<PartyDirectoryPanelProps> = ({
  parties,
  language,
  focusTarget,
  preFilingIssuesByParty,
  onEditParty,
  onOpenStatement,
}) => {
  return (
    <section
      id="party-directory-card"
      className={`bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg overflow-hidden ${focusTarget === 'party-directory-card' ? 'kosh-focus-highlight' : ''}`}
    >
      <div className="px-5 py-3.5 border-b border-slate-200 dark:border-slate-800">
        <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
          {tx(
            language,
            'Party Master Directory (PAN/VAT, Credit Limits & Statements)',
            'असामी निर्देशिका (PAN/VAT, उधारो सीमा र खाता विवरण)'
          )}
        </h2>
        <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
          {tx(
            language,
            'Edit customer/supplier details, set Udharo credit limits, or generate a full running Party Statement.',
            'ग्राहक वा आपूर्तिकर्ताको विवरण अद्यावधिक गर्नुहोस्, उधारो सीमा तोक्नुहोस्, वा पूरा खाता निकाल्नुहोस्।'
          )}
        </p>
      </div>
      <div className="p-3 md:p-0">
        <DataTable
          caption={tx(language, 'Party master directory', 'असामी निर्देशिका')}
          rows={parties}
          rowKey={(p) => p.id}
          columns={[
            {
              key: 'name',
              header: tx(language, 'Party Name', 'असामीको नाम'),
              primary: true,
              cell: (p) => (
                <div className="flex items-center gap-1.5">
                  <span className="font-medium text-slate-900 dark:text-slate-100">{p.name}</span>
                  <PreFilingBadge issues={preFilingIssuesByParty[p.id]} language={language} />
                </div>
              ),
            },
            {
              key: 'pan',
              header: 'PAN/VAT',
              cell: (p) => (
                <span className="font-mono text-slate-700 dark:text-slate-300">
                  {p.panVatNo || tx(language, 'Unregistered', 'दर्ता नभएको')}
                </span>
              ),
            },
            {
              key: 'role',
              header: tx(language, 'Role / Tier', 'भूमिका / दर'),
              muted: true,
              cell: (p) => (
                <span>
                  {p.role}
                  {p.priceTier && p.priceTier !== 'RETAIL' ? ` · ${p.priceTier}` : ''}
                </span>
              ),
            },
            {
              key: 'contact',
              header: tx(language, 'Contact', 'सम्पर्क'),
              muted: true,
              cell: (p) => `${p.address} · ${p.phone}`,
            },
            {
              key: 'limit',
              header: tx(language, 'Credit Limit', 'उधारो सीमा'),
              align: 'right',
              numeric: true,
              cell: (p) => (
                <span className="text-slate-900 dark:text-slate-100">
                  {p.creditLimitNpr > 0
                    ? formatNpr(p.creditLimitNpr, false, language)
                    : tx(language, 'Unlimited', 'असीमित')}
                </span>
              ),
            },
            {
              key: 'actions',
              header: tx(language, 'Actions', 'कार्यहरू'),
              align: 'right',
              cell: (p) => (
                <div className="inline-flex items-center gap-2 whitespace-nowrap">
                  {onEditParty ? (
                    <Button size="xs" variant="secondary" onClick={() => onEditParty(p)}>
                      <Pencil className="w-3.5 h-3.5" aria-hidden="true" />
                      {tx(language, 'Edit', 'सम्पादन')}
                    </Button>
                  ) : null}
                  <Button size="xs" variant="subtle" onClick={() => onOpenStatement(p)}>
                    <FileText className="w-3.5 h-3.5" aria-hidden="true" />
                    {tx(language, 'Statement', 'खाता')}
                  </Button>
                </div>
              ),
            },
          ]}
        />
      </div>
    </section>
  );
};
