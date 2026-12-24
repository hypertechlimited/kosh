import { useEffect, useMemo, useState } from 'react';
import { formatBsDisplay, formatNpr } from '../core/bikramSambat';
import { tx } from '../core/i18n';
import type { NavSection, ShortLinkSlug } from '../core/navigation';
import type { KoshLedgerState, Language } from '../core/types';
import { Modal } from './ui';

export interface CommandPaletteProps {
  open: boolean;
  onClose: () => void;
  state: KoshLedgerState;
  language?: Language;
  onNavigate: (section: NavSection, subTab?: string, focusId?: string) => void;
  onQuickAction?: (slug: ShortLinkSlug) => void;
  onOpenNewInvoice?: () => void;
  onOpenDaybookClose?: () => void;
  onOpenHelp?: () => void;
}

interface PaletteCommand {
  id: string;
  group: 'action' | 'nav' | 'invoice' | 'party' | 'account' | 'sku';
  labelEn: string;
  labelNe: string;
  metaEn?: string;
  metaNe?: string;
  hintEn: string;
  hintNe: string;
  keywords?: string;
  run: () => void;
}

const SECTION_COMMANDS: Array<{ section: NavSection; en: string; ne: string; subTab?: string }> = [
  { section: 'overview', en: 'Go to Overview', ne: 'अवलोकनमा जानुहोस्' },
  { section: 'pos', en: 'Go to Inventory & POS', ne: 'स्टक तथा पोस' },
  { section: 'invoices', en: 'Go to Tax Invoices', ne: 'कर बीजकहरू' },
  { section: 'udharo', en: 'Go to Udharo & Parties', ne: 'उधारो तथा पार्टी' },
  { section: 'purchases', en: 'Go to Purchases & TDS', ne: 'खरिद तथा टीडीएस' },
  { section: 'reports', en: 'Go to Reports', ne: 'रिपोर्ट' },
  { section: 'compliance', en: 'Go to IRD Compliance', ne: 'अनुपालना' },
  { section: 'advisor', en: 'Go to Automation & Tax Hub', ne: 'स्वचालन तथा कर केन्द्र' },
  { section: 'advisor', subTab: 'close', en: 'Open Month-End Close Checklist', ne: 'महिना-अन्त्य बन्द सूची खोल्नुहोस्' },
  { section: 'settings', subTab: 'profile', en: 'Account & Settings · Profile', ne: 'खाता र सेटिङ · प्रोफाइल' },
  { section: 'settings', subTab: 'business', en: 'Settings · Business & Tax Defaults', ne: 'सेटिङ · व्यवसाय र कर' },
  { section: 'settings', subTab: 'print', en: 'Settings · Print, QR & Receipts', ne: 'सेटिङ · प्रिन्ट र QR' },
  { section: 'settings', subTab: 'security', en: 'Settings · Security, PIN & Staff Roles', ne: 'सेटिङ · सुरक्षा, PIN र भूमिका' },
  { section: 'settings', subTab: 'sync', en: 'Settings · Sync, Backup & Vault', ne: 'सेटिङ · सिङ्क र ब्याकअप' },
  { section: 'settings', subTab: 'system', en: 'Settings · System & Extensions', ne: 'सेटिङ · प्रणाली र प्लगइन' },
  { section: 'architecture', en: 'Open Architecture & Interactive Guide', ne: 'संरचना र गाइड खोल्नुहोस्' },
];

const QUICK_COMMANDS: Array<{ slug: ShortLinkSlug; en: string; ne: string }> = [
  { slug: 'pos-sale', en: 'POS Sale', ne: 'पोस बिक्री' },
  { slug: 'stock-adjust', en: 'Stock Adjustment', ne: 'स्टक समायोजन' },
  { slug: 'party-master', en: 'Add Party', ne: 'पार्टी थप्नुहोस्' },
  { slug: 'bill-tds', en: 'Record Purchase', ne: 'खरिद रेकर्ड' },
  { slug: 'payroll-run', en: 'Run Payroll', ne: 'तलब चलाउनुहोस्' },
  { slug: 'bank-recon', en: 'Bank Reconciliation', ne: 'बैंक मिलान' },
  { slug: 'udharo-settle', en: 'Settle Udharo', ne: 'उधारो चुक्ता' },
];

const MAX_PER_ENTITY_GROUP = 6;

export function CommandPalette({
  open,
  onClose,
  state,
  language = 'en',
  onNavigate,
  onQuickAction,
  onOpenNewInvoice,
  onOpenDaybookClose,
  onOpenHelp,
}: CommandPaletteProps) {
  const [query, setQuery] = useState('');
  const [activeIndex, setActiveIndex] = useState(0);

  useEffect(() => {
    if (open) {
      setQuery('');
      setActiveIndex(0);
    }
  }, [open]);

  const staticCommands = useMemo<PaletteCommand[]>(() => {
    const actionCommands: PaletteCommand[] = [];
    if (onOpenNewInvoice) {
      actionCommands.push({
        id: 'new-invoice',
        group: 'action',
        labelEn: 'New Tax Invoice',
        labelNe: 'नयाँ कर बीजक',
        hintEn: 'Action',
        hintNe: 'कार्य',
        keywords: 'bill sale vat create',
        run: onOpenNewInvoice,
      });
    }
    if (onOpenDaybookClose) {
      actionCommands.push({
        id: 'daybook-close',
        group: 'action',
        labelEn: 'Close Daybook',
        labelNe: 'डेबुक बन्द गर्नुहोस्',
        hintEn: 'Action',
        hintNe: 'कार्य',
        keywords: 'cash drawer snapshot z-report',
        run: onOpenDaybookClose,
      });
    }
    if (onOpenHelp) {
      actionCommands.push({
        id: 'open-help-drawer',
        group: 'action',
        labelEn: 'Open Help, Guide & Shortcuts',
        labelNe: 'सहायता, गाइड र सर्टकट खोल्नुहोस्',
        hintEn: 'Help',
        hintNe: 'सहायता',
        keywords: 'help manual guide architecture tutorial shortcuts',
        run: onOpenHelp,
      });
    }
    if (onQuickAction) {
      for (const q of QUICK_COMMANDS) {
        actionCommands.push({
          id: 'qa-' + q.slug,
          group: 'action',
          labelEn: q.en,
          labelNe: q.ne,
          hintEn: 'Quick action',
          hintNe: 'द्रुत कार्य',
          run: () => onQuickAction(q.slug),
        });
      }
    }
    const navCommands: PaletteCommand[] = SECTION_COMMANDS.map((c) => ({
      id: `nav-${c.section}-${c.subTab ?? 'root'}`,
      group: 'nav',
      labelEn: c.en,
      labelNe: c.ne,
      hintEn: 'Navigation',
      hintNe: 'नेभिगेसन',
      keywords: c.subTab === 'close' ? 'month end close checklist reconcile maskebari' : undefined,
      run: () => onNavigate(c.section, c.subTab),
    }));
    return [...actionCommands, ...navCommands];
  }, [onNavigate, onOpenNewInvoice, onOpenDaybookClose, onOpenHelp, onQuickAction]);

  const trimmedRaw = query.trim();
  const trimmed = trimmedRaw.toLowerCase();

  const filtered = useMemo<PaletteCommand[]>(() => {
    const baseMatches = trimmed
      ? staticCommands.filter(
          (c) =>
            c.labelEn.toLowerCase().includes(trimmed) ||
            c.labelNe.includes(trimmedRaw) ||
            (c.keywords ? c.keywords.includes(trimmed) : false)
        )
      : staticCommands;

    if (!trimmed) {
      return baseMatches;
    }

    const entityMatches: PaletteCommand[] = [];

    // Invoices
    let invCount = 0;
    for (const inv of state.invoices) {
      if (invCount >= MAX_PER_ENTITY_GROUP) break;
      const hay = `${inv.billNo} ${inv.customerName} ${inv.customerPan ?? ''}`.toLowerCase();
      if (hay.includes(trimmed)) {
        invCount += 1;
        entityMatches.push({
          id: `inv-${inv.id}`,
          group: 'invoice',
          labelEn: `${inv.billNo} · ${inv.customerName}`,
          labelNe: `${inv.billNo} · ${inv.customerName}`,
          metaEn: `${formatNpr(inv.totalAmount, true, 'en')} · ${formatBsDisplay(inv.dateBs, 'en')}`,
          metaNe: `${formatNpr(inv.totalAmount, true, 'ne')} · ${formatBsDisplay(inv.dateBs, 'ne')}`,
          hintEn: 'Invoice',
          hintNe: 'बीजक',
          run: () => onNavigate('invoices', 'invoices', `inv-${inv.id}`),
        });
      }
    }

    // Parties (Customers & Suppliers)
    let partyCount = 0;
    for (const p of state.parties) {
      if (partyCount >= MAX_PER_ENTITY_GROUP) break;
      const hay = `${p.name} ${p.panVatNo ?? ''} ${p.phone ?? ''}`.toLowerCase();
      if (hay.includes(trimmed)) {
        partyCount += 1;
        entityMatches.push({
          id: `party-${p.id}`,
          group: 'party',
          labelEn: p.name,
          labelNe: p.name,
          metaEn: `${p.role}${p.panVatNo ? ` · PAN ${p.panVatNo}` : ''}`,
          metaNe: `${p.role}${p.panVatNo ? ` · प्यान ${p.panVatNo}` : ''}`,
          hintEn: 'Party',
          hintNe: 'पार्टी',
          run: () => onNavigate('udharo', 'parties', `party-${p.id}`),
        });
      }
    }

    // GL Accounts
    let accCount = 0;
    for (const a of state.accounts) {
      if (accCount >= MAX_PER_ENTITY_GROUP) break;
      const hay = `${a.code} ${a.name} ${a.nameNe}`.toLowerCase();
      if (hay.includes(trimmed) || a.nameNe.includes(trimmedRaw)) {
        accCount += 1;
        entityMatches.push({
          id: `acc-${a.code}`,
          group: 'account',
          labelEn: `${a.code} · ${a.name}`,
          labelNe: `${a.code} · ${a.nameNe}`,
          metaEn: a.type,
          metaNe: a.type,
          hintEn: 'GL Account',
          hintNe: 'लेजर खाता',
          run: () => onNavigate('reports', 'trial', `gl-${a.code}`),
        });
      }
    }

    // Inventory SKUs
    let skuCount = 0;
    for (const sku of state.inventory) {
      if (skuCount >= MAX_PER_ENTITY_GROUP) break;
      const hay = `${sku.sku} ${sku.name} ${sku.hsCode ?? ''}`.toLowerCase();
      if (hay.includes(trimmed)) {
        skuCount += 1;
        entityMatches.push({
          id: `sku-${sku.id}`,
          group: 'sku',
          labelEn: `${sku.sku} · ${sku.name}`,
          labelNe: `${sku.sku} · ${sku.name}`,
          metaEn: `Qty ${sku.stockQty} · ${formatNpr(sku.sellingPrice, true, 'en')}`,
          metaNe: `मौज्दात ${sku.stockQty} · ${formatNpr(sku.sellingPrice, true, 'ne')}`,
          hintEn: 'SKU',
          hintNe: 'सामान',
          run: () => onNavigate('pos', 'inventory', `sku-${sku.id}`),
        });
      }
    }

    return [...baseMatches, ...entityMatches];
  }, [staticCommands, state.invoices, state.parties, state.accounts, state.inventory, trimmed, trimmedRaw, onNavigate]);

  useEffect(() => {
    setActiveIndex(0);
  }, [filtered.length]);

  const runCommand = (cmd: PaletteCommand | undefined) => {
    if (!cmd) return;
    cmd.run();
    onClose();
  };

  const handleKeyDown = (event: React.KeyboardEvent<HTMLInputElement>) => {
    if (event.key === 'ArrowDown') {
      event.preventDefault();
      setActiveIndex((i) => Math.min(i + 1, Math.max(0, filtered.length - 1)));
    } else if (event.key === 'ArrowUp') {
      event.preventDefault();
      setActiveIndex((i) => Math.max(i - 1, 0));
    } else if (event.key === 'Enter') {
      event.preventDefault();
      runCommand(filtered[activeIndex] ?? filtered[0]);
    }
  };

  const isNe = language === 'ne';

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={tx(language, 'Command & Record Jump', 'कमाण्ड र खाता खोज')}
      size="lg"
    >
      <input
        type="text"
        value={query}
        onChange={(event) => setQuery(event.target.value)}
        onKeyDown={handleKeyDown}
        placeholder={
          isNe
            ? 'आदेश, बीजक नं., पार्टी, खाता वा सामान खोज्नुहोस्…'
            : 'Search actions, invoices, parties, GL accounts, or SKUs…'
        }
        aria-label={isNe ? 'आदेश वा विवरण खोज्नुहोस्' : 'Search commands or ledger records'}
        className="w-full h-11 rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:border-teal-600 focus:outline-none focus:ring-2 focus:ring-teal-600/20"
      />
      <ul
        className="mt-2 max-h-80 overflow-y-auto divide-y divide-slate-100 dark:divide-slate-800"
        role="listbox"
        aria-label={isNe ? 'उपलब्ध परिणामहरू' : 'Matching commands and records'}
      >
        {filtered.map((cmd, index) => {
          const active = index === activeIndex;
          return (
            <li key={cmd.id}>
              <button
                type="button"
                onMouseEnter={() => setActiveIndex(index)}
                onClick={() => runCommand(cmd)}
                aria-selected={active}
                role="option"
                className={`flex w-full items-center justify-between gap-3 rounded-md px-3 py-2.5 text-left text-sm transition-colors ${
                  active
                    ? 'bg-teal-700 text-white'
                    : 'text-slate-900 dark:text-slate-100 hover:bg-slate-50 dark:hover:bg-slate-800'
                }`}
              >
                <div className="min-w-0">
                  <div className="truncate font-medium">
                    {isNe ? cmd.labelNe : cmd.labelEn}
                  </div>
                  {(cmd.metaEn || cmd.metaNe) && (
                    <div
                      className={`truncate text-xs font-mono tabular-nums mt-0.5 ${
                        active ? 'text-teal-100' : 'text-slate-500 dark:text-slate-400'
                      }`}
                    >
                      {isNe ? cmd.metaNe : cmd.metaEn}
                    </div>
                  )}
                </div>
                <span
                  className={`shrink-0 text-xs ${
                    active ? 'text-teal-100' : 'text-slate-500'
                  }`}
                >
                  {isNe ? cmd.hintNe : cmd.hintEn}
                </span>
              </button>
            </li>
          );
        })}
        {filtered.length === 0 && (
          <li className="px-3 py-6 text-center text-sm text-slate-500">
            {isNe ? 'कुनै आदेश वा विवरण भेटिएन।' : 'No matching commands or records.'}
          </li>
        )}
      </ul>
      <p className="mt-3 text-xs text-slate-500 font-mono tabular-nums">
        {isNe
          ? `${state.invoices.length} बीजक · ${state.parties.length} पार्टी · ${state.accounts.length} खाता · ${state.inventory.length} सामान · ↑↓ छान्नुहोस् · Enter खोल्नुहोस्`
          : `${state.invoices.length} invoices · ${state.parties.length} parties · ${state.accounts.length} accounts · ${state.inventory.length} SKUs · ↑↓ navigate · Enter open`}
      </p>
    </Modal>
  );
}
