import { useEffect, useMemo, useState } from 'react';
import { Modal } from './ui';
import type { KoshLedgerState, Language } from '../core/types';
import type { NavSection, ShortLinkSlug } from '../core/navigation';

export interface CommandPaletteProps {
  open: boolean;
  onClose: () => void;
  state: KoshLedgerState;
  language?: Language;
  onNavigate: (section: NavSection, subTab?: string, focusId?: string) => void;
  onQuickAction?: (slug: ShortLinkSlug) => void;
  onOpenNewInvoice?: () => void;
  onOpenDaybookClose?: () => void;
}

interface PaletteCommand {
  id: string;
  labelEn: string;
  labelNe: string;
  hintEn: string;
  hintNe: string;
  run: () => void;
}

const SECTION_COMMANDS: Array<{ section: NavSection; en: string; ne: string }> = [
  { section: 'overview', en: 'Go to Overview', ne: 'अवलोकनमा जानुहोस्' },
  { section: 'pos', en: 'Go to Inventory & POS', ne: 'स्टक तथा पोस' },
  { section: 'invoices', en: 'Go to Tax Invoices', ne: 'कर बीजकहरू' },
  { section: 'udharo', en: 'Go to Udharo & Parties', ne: 'उधारो तथा पार्टी' },
  { section: 'purchases', en: 'Go to Purchases & TDS', ne: 'खरिद तथा टीडीएस' },
  { section: 'reports', en: 'Go to Reports', ne: 'रिपोर्ट' },
  { section: 'compliance', en: 'Go to IRD Compliance', ne: 'अनुपालना' },
  { section: 'advisor', en: 'Go to Tax Advisor', ne: 'कर सल्लाहकार' },
  { section: 'architecture', en: 'Go to Encyclopedia', ne: 'विश्वकोश' },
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

export function CommandPalette({
  open,
  onClose,
  state,
  language = 'en',
  onNavigate,
  onQuickAction,
  onOpenNewInvoice,
  onOpenDaybookClose,
}: CommandPaletteProps) {
  const [query, setQuery] = useState('');
  const [activeIndex, setActiveIndex] = useState(0);

  useEffect(() => {
    if (open) {
      setQuery('');
      setActiveIndex(0);
    }
  }, [open]);

  const commands = useMemo<PaletteCommand[]>(() => {
    const actionCommands: PaletteCommand[] = [];
    if (onOpenNewInvoice) {
      actionCommands.push({
        id: 'new-invoice',
        labelEn: 'New Tax Invoice',
        labelNe: 'नयाँ कर बीजक',
        hintEn: 'Action',
        hintNe: 'कार्य',
        run: onOpenNewInvoice,
      });
    }
    if (onOpenDaybookClose) {
      actionCommands.push({
        id: 'daybook-close',
        labelEn: 'Close Daybook',
        labelNe: 'डेबुक बन्द गर्नुहोस्',
        hintEn: 'Action',
        hintNe: 'कार्य',
        run: onOpenDaybookClose,
      });
    }
    if (onQuickAction) {
      for (const q of QUICK_COMMANDS) {
        actionCommands.push({
          id: 'qa-' + q.slug,
          labelEn: q.en,
          labelNe: q.ne,
          hintEn: 'Quick action',
          hintNe: 'द्रुत कार्य',
          run: () => onQuickAction(q.slug),
        });
      }
    }
    const navCommands: PaletteCommand[] = SECTION_COMMANDS.map((c) => ({
      id: 'nav-' + c.section,
      labelEn: c.en,
      labelNe: c.ne,
      hintEn: 'Navigation',
      hintNe: 'नेभिगेसन',
      run: () => onNavigate(c.section),
    }));
    return [...actionCommands, ...navCommands];
  }, [onNavigate, onOpenNewInvoice, onOpenDaybookClose, onQuickAction]);

  const trimmed = query.trim().toLowerCase();
  const filtered = useMemo(
    () =>
      trimmed
        ? commands.filter(
            (c) => c.labelEn.toLowerCase().includes(trimmed) || c.labelNe.includes(query.trim())
          )
        : commands,
    [commands, trimmed, query]
  );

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
      title={isNe ? 'कमाण्ड प्यालेट' : 'Command palette'}
      size="lg"
    >
      <input
        type="text"
        value={query}
        onChange={(event) => setQuery(event.target.value)}
        onKeyDown={handleKeyDown}
        placeholder={isNe ? 'आदेश खोज्नुहोस्…' : 'Type a command…'}
        aria-label={isNe ? 'आदेश खोज्नुहोस्' : 'Search commands'}
        className="w-full rounded-md border border-neutral-300 bg-white px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-neutral-900"
      />
      <ul className="mt-2 max-h-72 overflow-y-auto" role="listbox" aria-label={isNe ? 'उपलब्ध आदेशहरू' : 'Available commands'}>
        {filtered.map((cmd, index) => (
          <li key={cmd.id}>
            <button
              type="button"
              onMouseEnter={() => setActiveIndex(index)}
              onClick={() => runCommand(cmd)}
              aria-selected={index === activeIndex}
              role="option"
              className={
                'flex w-full items-center justify-between rounded-md px-3 py-2 text-left text-sm ' +
                (index === activeIndex ? 'bg-neutral-900 text-white' : 'hover:bg-neutral-100')
              }
            >
              <span>{isNe ? cmd.labelNe : cmd.labelEn}</span>
              <span className={index === activeIndex ? 'text-xs text-neutral-300' : 'text-xs text-neutral-500'}>
                {isNe ? cmd.hintNe : cmd.hintEn}
              </span>
            </button>
          </li>
        ))}
        {filtered.length === 0 && (
          <li className="px-3 py-2 text-sm text-neutral-500">
            {isNe ? 'कुनै आदेश भेटिएन।' : 'No matching commands.'}
          </li>
        )}
      </ul>
      <p className="mt-2 text-xs text-neutral-500">
        {state.invoices.length}
        {' '}
        {isNe ? 'कर बीजकहरू दर्ता छन् · ↑↓ छान्नुहोस् · Enter थिच्नुहोस्' : 'invoices on file · ↑↓ to navigate · Enter to run'}
      </p>
    </Modal>
  );
}
