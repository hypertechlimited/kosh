import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowRight,
  Check,
  Copy,
  PlayCircle,
  Search,
} from 'lucide-react';
import { formatNpr } from '../core/bikramSambat';
import type { FinancialSummary } from '../core/doubleEntry';
import { tx } from '../core/i18n';
import {
  type GuideTopicId,
  SHORT_LINK_REGISTRY,
  type ShortLinkSlug,
  type ShortLinkTarget,
  getShortLinkLabel,
} from '../core/navigation';
import type { KoshLedgerState, Language } from '../core/types';
import { MANUAL_CHAPTERS } from '../data/manualChapters';
import { AnimatedWalkthroughPlayer } from './AnimatedWalkthroughPlayer';
import { ManualArticleView } from './guide/ManualArticleView';
import { DataTable } from './ui';

interface ArchitectureViewProps {
  state: KoshLedgerState;
  summary: FinancialSummary;
  language: Language;
  initialTopic?: GuideTopicId;
  onFollowShortLink: (slug: ShortLinkSlug) => void;
}

const PRACTICE_STORAGE_KEY = 'kosh_manual_practiced_v1';

function loadPracticedSteps(): Record<string, boolean> {
  try {
    const raw = window.localStorage.getItem(PRACTICE_STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? (parsed as Record<string, boolean>) : {};
  } catch {
    return {};
  }
}

type DemoScenario = 'CASH_SALE' | 'UDHARO_SALE' | 'CREDIT_NOTE' | 'TDS_PURCHASE';

const DEMO_SCENARIOS: Record<
  DemoScenario,
  {
    titleEn: string;
    titleNe: string;
    exampleEn: string;
    exampleNe: string;
    movements: Array<{ account: string; effect: 'DR' | 'CR'; amount: string; whyEn: string; whyNe: string }>;
  }
> = {
  CASH_SALE: {
    titleEn: 'Cash Sale (+13% VAT)',
    titleNe: 'नगद बिक्री (+१३% भ्याट)',
    exampleEn: 'Customer buys 1 taxable item worth NPR 1,000 (cost NPR 720) and pays Cash.',
    exampleNe: 'ग्राहकले रू १,००० (लागत रू ७२०) को सामान नगदमा किन्छन्।',
    movements: [
      { account: '1010 Cash in Hand', effect: 'DR', amount: 'NPR 1,130.00', whyEn: 'Cash drawer increases', whyNe: 'नगद बढ्यो' },
      { account: '4010 Sales Revenue', effect: 'CR', amount: 'NPR 1,000.00', whyEn: 'Net sales income', whyNe: 'बिक्री आम्दानी' },
      { account: '2100 Output VAT Payable', effect: 'CR', amount: 'NPR 130.00', whyEn: '13% VAT held for IRD', whyNe: 'IRD भ्याट दायित्व' },
      { account: '5010 COGS / 1300 Stock', effect: 'DR', amount: 'NPR 720.00', whyEn: 'Moves cost out of Stock into Expense', whyNe: 'स्टक घटेर लागत खर्च' },
    ],
  },
  UDHARO_SALE: {
    titleEn: 'Udharo Credit Sale',
    titleNe: 'उधारो बिक्री',
    exampleEn: 'B2B customer buys on credit—no cash today, Udharo Khata rises.',
    exampleNe: 'व्यापारीले उधारोमा सामान लैजान्छन्—उधारो खाता बढ्छ।',
    movements: [
      { account: '1100 Udharo Receivable', effect: 'DR', amount: 'NPR 11,300.00', whyEn: 'Customer owes total bill', whyNe: 'ग्राहकबाट लिनुपर्ने' },
      { account: '4010 Sales Revenue', effect: 'CR', amount: 'NPR 10,000.00', whyEn: 'Recorded as FY sales', whyNe: 'बिक्री आम्दानी' },
      { account: '2100 Output VAT Payable', effect: 'CR', amount: 'NPR 1,300.00', whyEn: 'VAT due this BS month', whyNe: 'मासिक भ्याट दायित्व' },
    ],
  },
  CREDIT_NOTE: {
    titleEn: 'Credit Note Return',
    titleNe: 'क्रेडिट नोट फिर्ता',
    exampleEn: 'Customer returns the Udharo bill—original stays locked, Credit Note reverses everything.',
    exampleNe: 'सामान फिर्ता आउँदा पुरानो बिल जस्ताको तस्तै रही क्रेडिट नोटले हिसाब उल्ट्याउँछ।',
    movements: [
      { account: '4020 Sales Returns', effect: 'DR', amount: 'NPR 10,000.00', whyEn: 'Offsets gross revenue', whyNe: 'बिक्री फिर्ता घट्छ' },
      { account: '2100 Output VAT Payable', effect: 'DR', amount: 'NPR 1,300.00', whyEn: 'Reduces VAT owed to IRD', whyNe: 'भ्याट दायित्व घट्छ' },
      { account: '1100 Udharo Receivable', effect: 'CR', amount: 'NPR 11,300.00', whyEn: 'Clears customer due', whyNe: 'ग्राहकको उधारो घट्छ' },
    ],
  },
  TDS_PURCHASE: {
    titleEn: 'Service Bill (1.5% TDS)',
    titleNe: 'सेवा बिल (१.५% TDS)',
    exampleEn: 'VAT-registered consultant charges NPR 30,000 + NPR 3,900 VAT.',
    exampleNe: 'भ्याट दर्ता परामर्शदाताको रू ३०,००० + ३,९०० भ्याट बिल।',
    movements: [
      { account: '5030 Consultancy Expense', effect: 'DR', amount: 'NPR 30,000.00', whyEn: 'Business expense booked', whyNe: 'सेवा खर्च' },
      { account: '1200 Input VAT Credit', effect: 'DR', amount: 'NPR 3,900.00', whyEn: 'Reduces VAT owed to IRD', whyNe: 'खरिद भ्याट समायोजन' },
      { account: '2200 TDS Payable (1.5%)', effect: 'CR', amount: 'NPR 450.00', whyEn: '1.5% of 30,000 due 25th', whyNe: '२५ गते बुझाउने TDS' },
      { account: '2010 / 1020 Net Vendor', effect: 'CR', amount: 'NPR 33,450.00', whyEn: 'Gross 33,900 minus 450 TDS', whyNe: 'साहुलाई तिर्ने खुद रकम' },
    ],
  },
};

export const ArchitectureView: React.FC<ArchitectureViewProps> = ({
  state,
  summary,
  language,
  initialTopic,
  onFollowShortLink,
}) => {
  const [activeTopic, setActiveTopic] = useState<GuideTopicId>(initialTopic ?? 'start');
  const [searchQuery, setSearchQuery] = useState('');
  const [demoScenario, setDemoScenario] = useState<DemoScenario>('CASH_SALE');
  const [showWalkthrough, setShowWalkthrough] = useState(false);
  const [copiedSlug, setCopiedSlug] = useState<string | null>(null);
  const [practicedSteps, setPracticedSteps] = useState<Record<string, boolean>>(() =>
    typeof window !== 'undefined' ? loadPracticedSteps() : {}
  );

  useEffect(() => {
    if (initialTopic) setActiveTopic(initialTopic);
  }, [initialTopic]);

  const handleToggleStep = (key: string) => {
    setPracticedSteps((prev) => {
      const next = { ...prev, [key]: !prev[key] };
      try {
        window.localStorage.setItem(PRACTICE_STORAGE_KEY, JSON.stringify(next));
      } catch {
        // Ignore quota errors in restricted browsers.
      }
      return next;
    });
  };

  const allShortLinks = useMemo(() => Object.values(SHORT_LINK_REGISTRY), []);

  const filteredLinks = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return allShortLinks;
    return allShortLinks.filter(
      (item) =>
        item.code.toLowerCase().includes(q) ||
        item.labelEn.toLowerCase().includes(q) ||
        item.labelNe.toLowerCase().includes(q) ||
        item.summaryEn.toLowerCase().includes(q) ||
        item.summaryNe.toLowerCase().includes(q)
    );
  }, [allShortLinks, searchQuery]);

  const filteredChapters = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return MANUAL_CHAPTERS;
    return MANUAL_CHAPTERS.filter(
      (ch) =>
        ch.actionTitleEn.toLowerCase().includes(q) ||
        ch.actionTitleNe.toLowerCase().includes(q) ||
        ch.summaryEn.toLowerCase().includes(q) ||
        ch.summaryNe.toLowerCase().includes(q) ||
        ch.steps.some(
          (s) =>
            s.titleEn.toLowerCase().includes(q) ||
            s.detailEn.toLowerCase().includes(q) ||
            s.titleNe.toLowerCase().includes(q)
        )
    );
  }, [searchQuery]);

  const currentChapter =
    filteredChapters.find((c) => c.id === activeTopic) ??
    filteredChapters[0] ??
    MANUAL_CHAPTERS[0];

  const handleCopyShortLink = (target: ShortLinkTarget) => {
    const url = `${window.location.origin}${window.location.pathname}${target.code}`;
    void navigator.clipboard?.writeText(url);
    setCopiedSlug(target.slug);
    window.setTimeout(() => setCopiedSlug((c) => (c === target.slug ? null : c)), 1800);
  };

  const liveTopicHighlight = (topic: GuideTopicId): string => {
    switch (topic) {
      case 'start':
        return tx(
          language,
          `Live book: ${state.company.legalName} · PAN ${state.company.panVatNo} · FY ${state.company.fiscalYear}`,
          `सक्रिय व्यवसाय: ${state.company.legalName} · PAN ${state.company.panVatNo} · आव ${state.company.fiscalYear}`
        );
      case 'sales':
        return tx(
          language,
          `Live register: ${state.invoices.length} invoices · ${state.creditNotes.length} credit notes · Net Sales ${formatNpr(summary.netSales, true, language)}`,
          `जारी बिल: ${state.invoices.length} · क्रेडिट नोट: ${state.creditNotes.length} · कुल बिक्री: ${formatNpr(summary.netSales, true, language)}`
        );
      case 'inventory':
        return tx(
          language,
          `Live stock: ${state.inventory.length} SKUs · Inventory Asset GL 1300 at ${formatNpr(summary.inventoryGlBalance, true, language)}`,
          `सक्रिय सामान (SKUs): ${state.inventory.length} · कुल मौज्दात मूल्य: ${formatNpr(summary.inventoryGlBalance, true, language)}`
        );
      case 'udharo':
        return tx(
          language,
          `Live Khata: ${state.parties.length} parties · Receivable ${formatNpr(summary.receivablesUdharo, true, language)} · Payable ${formatNpr(summary.payablesSuppliers, true, language)}`,
          `दर्ता पार्टी: ${state.parties.length} · उठ्न बाँकी उधारो: ${formatNpr(summary.receivablesUdharo, true, language)} · तिर्न बाँकी: ${formatNpr(summary.payablesSuppliers, true, language)}`
        );
      case 'purchases':
        return tx(
          language,
          `Live bills: ${state.purchases.length} purchases · Pending TDS GL 2200 at ${formatNpr(summary.tdsPayable, true, language)}`,
          `खरिद बिल: ${state.purchases.length} · तिर्न बाँकी TDS (GL 2200): ${formatNpr(summary.tdsPayable, true, language)}`
        );
      case 'payroll_assets':
        return tx(
          language,
          `Live records: ${(state.payrollRecords ?? []).length} payroll runs · ${(state.fixedAssets ?? []).length} fixed assets (Net ${formatNpr(summary.fixedAssetsNet, true, language)})`,
          `तलब प्रविष्टि: ${(state.payrollRecords ?? []).length} · स्थिर सम्पत्ति: ${(state.fixedAssets ?? []).length} (नेट ${formatNpr(summary.fixedAssetsNet, true, language)})`
        );
      case 'reports':
        return tx(
          language,
          `Live return: Net VAT ${formatNpr(summary.netVatPayable, true, language)} · ${state.journalEntries.length} balanced journal vouchers`,
          `तिर्नुपर्ने खुद भ्याट: ${formatNpr(summary.netVatPayable, true, language)} · जम्मा भौचर: ${state.journalEntries.length}`
        );
      case 'safety':
        return tx(
          language,
          `Live protection: ${state.auditLogs.length} SHA-256 audit entries · ${(state.closedFiscalYears ?? []).length} closed fiscal year(s)`,
          `अडिट चेन रेकर्ड: ${state.auditLogs.length} · बन्द आर्थिक वर्ष: ${(state.closedFiscalYears ?? []).length}`
        );
    }
  };

  const activeDemo = DEMO_SCENARIOS[demoScenario];

  return (
    <div className="space-y-6">
      {/* Header & Search */}
      <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg p-5 sm:p-6 space-y-4">
        <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
          <div className="space-y-1 max-w-2xl">
            <h2 className="text-lg font-semibold text-slate-900 dark:text-slate-100">
              {tx(
                language,
                'Kosh Manual — Step-by-Step Guide & Reference',
                'कोष प्रयोग पुस्तिका — चरणबद्ध सिकाइ र सन्दर्भ'
              )}
            </h2>
            <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-400 leading-relaxed">
              {tx(
                language,
                'Follow illustrated wikiHow steps for daily work, expand the Encyclopedia drawer for Debit/Credit rules, or jump straight to any screen with #go/ short links.',
                'दैनिक कामका लागि चित्र सहितका चरण पछ्याउनुहोस्, गहिरा लेखा नियमका लागि विश्वकोश खण्ड खोल्नुहोस् वा #go/ सर्ट लिङ्कबाट सिधै पेजमा जानुहोस्।'
              )}
            </p>
          </div>

          <div className="flex items-center gap-2 shrink-0 w-full md:w-auto">
            <div className="relative flex-1 md:w-64">
              <Search
                className="w-4 h-4 text-slate-400 dark:text-slate-500 absolute left-3 top-1/2 -translate-y-1/2"
                strokeWidth={1.75}
                aria-hidden="true"
              />
              <input
                type="search"
                data-kosh-search="true"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder={tx(language, 'Search VAT, Udharo, TDS...', 'भ्याट, उधारो, TDS खोज्नुहोस्...')}
                className="w-full pl-9 pr-3 py-2 text-xs bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-slate-100 border border-slate-300 dark:border-slate-700 rounded-md focus:outline-none focus:border-teal-600 dark:focus:border-teal-500"
              />
            </div>
            <button
              type="button"
              onClick={() => setShowWalkthrough((v) => !v)}
              className={`inline-flex items-center gap-1.5 px-3 py-2 rounded-md border text-xs font-medium whitespace-nowrap transition-colors ${
                showWalkthrough
                  ? 'bg-teal-700 border-teal-700 text-white'
                  : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:border-teal-600 hover:text-teal-700 dark:hover:text-teal-400'
              }`}
            >
              <PlayCircle className="w-4 h-4" strokeWidth={1.75} aria-hidden="true" />
              <span className="hidden sm:inline">{tx(language, 'Walkthrough', 'अभ्यास')}</span>
            </button>
          </div>
        </div>

        {/* Direct Short-Link Quick Strip */}
        <div className="pt-3 border-t border-slate-100 dark:border-slate-800">
          <p className="text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-2">
            {tx(language, 'Quick-Jump Short Links', 'प्रत्यक्ष सर्ट लिङ्कहरू')}
          </p>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
            {filteredLinks.slice(0, searchQuery.trim() ? 18 : 6).map((target) => (
              <div
                key={target.slug}
                className="flex items-center justify-between gap-2 px-3 py-2 bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 rounded-md hover:border-teal-600 dark:hover:border-teal-500 transition-colors"
              >
                <button
                  type="button"
                  onClick={() => onFollowShortLink(target.slug)}
                  className="text-left min-w-0 flex-1"
                >
                  <span className="block font-mono text-xs font-semibold text-teal-700 dark:text-teal-400 truncate">
                    {target.code}
                  </span>
                  <span className="block text-xs text-slate-700 dark:text-slate-300 truncate">
                    {getShortLinkLabel(target, language)}
                  </span>
                </button>
                <button
                  type="button"
                  onClick={() => handleCopyShortLink(target)}
                  aria-label={tx(language, `Copy ${target.code}`, `${target.code} कपी गर्नुहोस्`)}
                  className="p-1.5 rounded text-slate-400 dark:text-slate-500 hover:text-teal-700 dark:hover:text-teal-400 hover:bg-white dark:hover:bg-slate-800 shrink-0"
                >
                  {copiedSlug === target.slug ? (
                    <Check className="w-3.5 h-3.5 text-emerald-700 dark:text-emerald-400" strokeWidth={2} aria-hidden="true" />
                  ) : (
                    <Copy className="w-3.5 h-3.5" strokeWidth={1.75} aria-hidden="true" />
                  )}
                </button>
              </div>
            ))}
          </div>
        </div>
      </section>

      {showWalkthrough && (
        <AnimatedWalkthroughPlayer
          topic={currentChapter.id}
          language={language}
          onFollowShortLink={onFollowShortLink}
        />
      )}

      {/* Main Two-Column Manual Layout */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Chapter Navigation Rail */}
        <aside className="lg:col-span-4 xl:col-span-3 space-y-1.5 lg:sticky lg:top-6">
          <p className="text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400 px-1 pb-1">
            {tx(language, 'Chapters', 'अध्यायहरू')}
          </p>
          <nav aria-label={tx(language, 'Manual chapters', 'पुस्तिका अध्यायहरू')} className="space-y-1.5">
            {filteredChapters.map((ch) => {
              const Icon = ch.icon;
              const isActive = ch.id === currentChapter.id;
              const doneCount = ch.steps.reduce(
                (acc, _, idx) => acc + (practicedSteps[`${ch.id}:${idx}`] ? 1 : 0),
                0
              );
              return (
                <button
                  key={ch.id}
                  type="button"
                  onClick={() => setActiveTopic(ch.id)}
                  className={`w-full text-left px-3 py-2.5 rounded-lg border flex items-center gap-2.5 transition-colors ${
                    isActive
                      ? 'bg-teal-50 dark:bg-teal-950/60 border-teal-300 dark:border-teal-700 text-teal-900 dark:text-teal-200'
                      : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-800 text-slate-700 dark:text-slate-300 hover:border-slate-300 dark:hover:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800/60'
                  }`}
                >
                  <Icon
                    className={`w-4 h-4 shrink-0 ${isActive ? 'text-teal-700 dark:text-teal-400' : 'text-slate-400 dark:text-slate-500'}`}
                    strokeWidth={1.75}
                    aria-hidden="true"
                  />
                  <span className="min-w-0 flex-1 text-xs font-medium truncate">
                    {ch.order}. {tx(language, ch.shortTitleEn, ch.shortTitleNe)}
                  </span>
                  <span
                    className={`text-xs font-mono tabular-nums shrink-0 ${
                      doneCount === ch.steps.length ? 'text-emerald-700 dark:text-emerald-400 font-semibold' : 'text-slate-400 dark:text-slate-500'
                    }`}
                  >
                    {doneCount}/{ch.steps.length}
                  </span>
                </button>
              );
            })}
          </nav>
        </aside>

        {/* Main Content Stack */}
        <div className="lg:col-span-8 xl:col-span-9 space-y-6 min-w-0">
          <ManualArticleView
            chapter={currentChapter}
            language={language}
            liveHighlight={liveTopicHighlight(currentChapter.id)}
            practicedSteps={practicedSteps}
            onToggleStep={handleToggleStep}
            onFollowShortLink={onFollowShortLink}
          />

          {/* Interactive Double-Entry Walkthrough */}
          <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg p-5 sm:p-6 space-y-4">
            <div className="space-y-1">
              <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                {tx(language, 'Interactive Double-Entry Sandbox', 'अन्तरक्रियात्मक दोहोरो लेखा उदाहरण')}
              </h3>
              <p className="text-xs text-slate-600 dark:text-slate-400">
                {tx(
                  language,
                  'Pick a common Nepali business event to see the exact Debit and Credit legs Kosh posts automatically.',
                  'दैनिक कारोबार छानेर कोषले स्वतः पोस्ट गर्ने डेबिट र क्रेडिट लेजर हेर्नुहोस्।'
                )}
              </p>
            </div>

            <div className="flex flex-wrap gap-2">
              {(['CASH_SALE', 'UDHARO_SALE', 'CREDIT_NOTE', 'TDS_PURCHASE'] as DemoScenario[]).map(
                (key) => (
                  <button
                    key={key}
                    type="button"
                    onClick={() => setDemoScenario(key)}
                    className={`px-3 py-1.5 rounded-md border text-xs font-medium transition-colors ${
                      demoScenario === key
                        ? 'bg-teal-700 border-teal-700 text-white'
                        : 'bg-slate-50 dark:bg-slate-800 border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:border-teal-600 dark:hover:border-teal-500'
                    }`}
                  >
                    {tx(language, DEMO_SCENARIOS[key].titleEn, DEMO_SCENARIOS[key].titleNe)}
                  </button>
                )
              )}
            </div>

            <p className="text-xs text-slate-700 dark:text-slate-300">
              {tx(language, activeDemo.exampleEn, activeDemo.exampleNe)}
            </p>

            <div className="border border-slate-200 dark:border-slate-800 rounded-md overflow-hidden">
              <DataTable
                size="xs"
                caption={tx(language, 'Double-entry walkthrough example', 'दोहोरो लेखा उदाहरण')}
                rows={activeDemo.movements}
                rowKey={(m) => m.account}
                columns={[
                  {
                    key: 'account',
                    header: tx(language, 'Ledger Account', 'लेखा खाता'),
                    primary: true,
                    cell: (m) => <span className="font-medium text-slate-900 dark:text-slate-100 whitespace-nowrap">{m.account}</span>,
                  },
                  {
                    key: 'side',
                    header: tx(language, 'Side', 'पक्ष'),
                    cell: (m) => (
                      <span
                        className={`font-mono font-semibold whitespace-nowrap ${
                          m.effect === 'DR' ? 'text-teal-700 dark:text-teal-400' : 'text-slate-700 dark:text-slate-300'
                        }`}
                      >
                        {m.effect === 'DR' ? 'DEBIT' : 'CREDIT'}
                      </span>
                    ),
                  },
                  {
                    key: 'amount',
                    header: tx(language, 'Amount', 'रकम'),
                    align: 'right',
                    numeric: true,
                    cell: (m) => <span className="font-semibold text-slate-900 dark:text-slate-100 whitespace-nowrap">{m.amount}</span>,
                  },
                  {
                    key: 'meaning',
                    header: tx(language, 'Plain Meaning', 'सरल अर्थ'),
                    muted: true,
                    cell: (m) => tx(language, m.whyEn, m.whyNe),
                  },
                ]}
              />
            </div>
          </section>

          {/* Complete Short-Link Directory */}
          <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg p-5 sm:p-6 space-y-3">
            <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              {tx(language, 'Complete Quick-Jump Short-Link Directory', 'सम्पूर्ण सर्ट लिङ्क निर्देशिका')}
            </h3>
            <DataTable
              size="xs"
              caption={tx(language, 'Quick-jump short-link directory', 'सर्ट लिङ्क निर्देशिका')}
              rows={filteredLinks}
              rowKey={(target) => target.slug}
              emptyTitle={tx(language, 'No matching short links.', 'कुनै लिङ्क फेला परेन।')}
              columns={[
                {
                  key: 'code',
                  header: tx(language, 'Short Link', 'सर्ट लिङ्क'),
                  cell: (target) => (
                    <span className="font-mono font-semibold text-teal-700 dark:text-teal-400 whitespace-nowrap">
                      {target.code}
                    </span>
                  ),
                },
                {
                  key: 'dest',
                  header: tx(language, 'Destination', 'सुविधा'),
                  primary: true,
                  cell: (target) => (
                    <span className="font-medium text-slate-900 dark:text-slate-100 whitespace-nowrap">
                      {getShortLinkLabel(target, language)}
                    </span>
                  ),
                },
                {
                  key: 'summary',
                  header: tx(language, 'What You Can Do There', 'यो पेजमा के हुन्छ?'),
                  muted: true,
                  cell: (target) => tx(language, target.summaryEn, target.summaryNe),
                },
                {
                  key: 'action',
                  header: tx(language, 'Open', 'खोल्नुहोस्'),
                  align: 'right',
                  cell: (target) => (
                    <button
                      type="button"
                      onClick={() => onFollowShortLink(target.slug)}
                      className="inline-flex items-center gap-1 text-teal-700 dark:text-teal-400 hover:text-teal-800 dark:hover:text-teal-300 font-medium whitespace-nowrap"
                    >
                      <span>{tx(language, 'Go', 'जानुहोस्')}</span>
                      <ArrowRight className="w-3.5 h-3.5" strokeWidth={1.75} aria-hidden="true" />
                    </button>
                  ),
                },
              ]}
            />
          </section>
        </div>
      </div>
    </div>
  );
};
