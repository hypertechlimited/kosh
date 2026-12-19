import { useCallback, useEffect, useMemo, useRef, useState, lazy, Suspense } from 'react';
import {
  LayoutDashboard,
  ShoppingBag,
  FileText,
  Users,
  Receipt,
  BarChart3,
  ShieldCheck,
  Workflow,
  BookOpen,
  Menu,
  X,
  Keyboard,
  ArrowLeft,
  AlertTriangle,
  Download,
  Package,
  Banknote,
  Landmark,
  Building2,
  CalendarCheck2,
  Lock,
  Search,
  UserCheck,
} from 'lucide-react';
import {
  closeDaybook,
  createRecurringTemplate,
  findClosedDaybookConflict,
  getDueRecurringTemplates,
  postDueRecurringBatch,
  recordDaybookOverrideAudit,
  writeOffExpiredBatch,
} from './core/automationEngine';
import { postMatchedBankReconBatch } from './core/bankCsvImport';
import { adToBs } from './core/bikramSambat';
import { parseAndBuildBulkPartyImport, parseAndBuildBulkSkuImport } from './core/csvImport';
import { computeFinancialSummary, computePartyBalances, computeTrialBalance } from './core/doubleEntry';
import { KOSH_I18N, tx } from './core/i18n';
import {
  addInventorySku,
  addParty,
  cancelQuotation,
  convertQuotationToInvoice,
  CreateInvoiceLineInput,
  createCustomAccount,
  createFreshBusinessLedger,
  createQuotation,
  issueCreditNote,
  issuePurchaseDebitNote,
  issueTaxInvoice,
  markTdsDeposited,
  postStockAdjustment,
  recordInvoicePrint,
  recordPurchaseWithTds,
  settleUdharo,
  applyCbmsAcks,
  buildCbmsPayload,
  updateCompanyProfile,
  updateParty,
  verifyAuditChain,
} from './core/irdEngine';
import {
  enqueueCbmsDocument,
  loadCbmsQueue,
  saveCbmsQueue,
  transmitCbmsQueue,
  validateCbmsPayload,
} from './core/cbmsQueue';
import {
  addFixedAsset,
  depositPayrollStatutory,
  disposeFixedAsset,
  postPayrollRecord,
  reconcileCashDrawer,
  recordBankRecon,
  runSchedule2Depreciation,
  SalaryTdsInput,
} from './core/nepalTaxSuite';
import {
  closeFiscalYearAndRollover,
  postManualJournal,
  PostManualJournalInput,
} from './core/fiscalClosingEngine';
import {
  GuideTopicId,
  NavSection,
  NavigationIntent,
  parseKoshHash,
  resolveShortLink,
  ShortLinkSlug,
} from './core/navigation';
import { createInitialKoshState } from './core/seedData';
import {
  clearPinLockConfig,
  loadPinLockConfig,
  PinLockConfig,
  redactSensitiveLedgerFields,
  savePinLockConfig,
  validateCbmsEndpointUrl,
} from './core/security';
import {
  Account,
  AutoBackupPolicy,
  BankReconEntry,
  CompanyProfile,
  CreditNote,
  DaybookClosingRecord,
  KoshLedgerState,
  Language,
  Party,
  RecurringTemplate,
  SplitPaymentBreakdown,
  TaxAssetPool,
  TaxInvoice,
  TaxSlabScheme,
  TdsCategoryCode,
  UdharoSettlement,
} from './core/types';
import {
  computeBackupOverdueDays,
  createWorkspaceRecord,
  DEFAULT_WORKSPACE_ID,
  deleteWorkspaceData,
  ensureFirstSeenIso,
  getActiveWorkspaceId,
  getLastBackupIso,
  loadBackupVault,
  loadKoshState,
  loadWorkspaceRegistry,
  LocalBackupSnapshot,
  recordLastBackupIso,
  requestPersistentStorage,
  resetKoshState,
  saveKoshState,
  saveLocalBackupSnapshot,
  saveWorkspaceRegistry,
  setActiveWorkspaceId,
  subscribeToStateUpdates,
  upsertWorkspaceMeta,
  WorkspaceMeta,
} from './storage/koshStore';
import { useOnlineStatus } from './hooks/useOnlineStatus';
const OverviewView = lazy(() =>
  import('./components/OverviewView').then((m) => ({ default: m.OverviewView }))
);
const InventoryPosView = lazy(() =>
  import('./components/InventoryPosView').then((m) => ({ default: m.InventoryPosView }))
);
const InvoicesView = lazy(() =>
  import('./components/InvoicesView').then((m) => ({ default: m.InvoicesView }))
);
const UdharoView = lazy(() =>
  import('./components/UdharoView').then((m) => ({ default: m.UdharoView }))
);
const PurchasesTdsView = lazy(() =>
  import('./components/PurchasesTdsView').then((m) => ({ default: m.PurchasesTdsView }))
);
const ReportsView = lazy(() =>
  import('./components/ReportsView').then((m) => ({ default: m.ReportsView }))
);
const IrdComplianceView = lazy(() =>
  import('./components/IrdComplianceView').then((m) => ({ default: m.IrdComplianceView }))
);
const TaxAdvisorView = lazy(() =>
  import('./components/TaxAdvisorView').then((m) => ({ default: m.TaxAdvisorView }))
);
const ArchitectureView = lazy(() =>
  import('./components/ArchitectureView').then((m) => ({ default: m.ArchitectureView }))
);
const WorkspaceSwitcherModal = lazy(() =>
  import('./components/WorkspaceSwitcherModal').then((m) => ({ default: m.WorkspaceSwitcherModal }))
);
const DaybookClosingModal = lazy(() =>
  import('./components/DaybookClosingModal').then((m) => ({ default: m.DaybookClosingModal }))
);
const DaybookOverrideModal = lazy(() =>
  import('./components/DaybookOverrideModal').then((m) => ({ default: m.DaybookOverrideModal }))
);
const PinLockScreen = lazy(() =>
  import('./components/PinLockScreen').then((m) => ({ default: m.PinLockScreen }))
);
const CommandPalette = lazy(() =>
  import('./components/CommandPalette').then((m) => ({ default: m.CommandPalette }))
);
import { PWAInstallButton } from './components/PWAInstallButton';
import { FabSpeedDial } from './components/FabSpeedDial';
import { type QuickAction } from './components/QuickActions';
import { Button, ErrorBoundary, Modal, Skeleton, SkeletonText } from './components/ui';

const LANG_STORAGE_KEY = 'kosh_lang';

const CREATE_ACTIONS: QuickAction[] = [
  { slug: 'new-invoice', icon: FileText, en: 'New Tax Invoice', ne: 'नयाँ कर बीजक' },
  { slug: 'pos-sale', icon: ShoppingBag, en: 'POS Sale', ne: 'पोस बिक्री' },
  { slug: 'stock-adjust', icon: Package, en: 'Stock & SKUs', ne: 'स्टक र सामान' },
  { slug: 'party-master', icon: Users, en: 'Add Party', ne: 'पार्टी थप्नुहोस्' },
  { slug: 'bill-tds', icon: Receipt, en: 'Record Purchase', ne: 'खरिद राख्नुहोस्' },
  { slug: 'payroll-run', icon: Banknote, en: 'Run Payroll', ne: 'तलब चलाउनुहोस्' },
  { slug: 'bank-recon', icon: Landmark, en: 'Bank Recon', ne: 'बैंक मिलान' },
];

const KEYBOARD_SHORTCUTS: { key: string; en: string; ne: string }[] = [
  { key: 'Ctrl+K', en: 'Open global search & command palette', ne: 'विश्वव्यापी खोज र कमान्ड प्यालेट खोल्नुहोस्' },
  { key: 'N', en: 'Open New Tax Invoice modal', ne: 'नयाँ कर बीजक फारम खोल्नुहोस्' },
  { key: 'P', en: 'Switch to Inventory & POS Quick-Bill', ne: 'स्टक र POS बिलिङमा जानुहोस्' },
  { key: '/', en: 'Focus search input (invoices or SKUs)', ne: 'खोज बाकस (बीजक वा सामान) सक्रिय गर्नुहोस्' },
  { key: '?', en: 'Toggle this Keyboard Shortcuts dialog', ne: 'किबोर्ड सर्टकट सूची खोल्नुहोस्/बन्द गर्नुहोस्' },
  { key: 'Esc', en: 'Close open modal or mobile drawer', ne: 'खुलेको विन्डो वा मेनु बन्द गर्नुहोस्' },
];

export default function App() {
  const [state, setState] = useState<KoshLedgerState>(() => createInitialKoshState());
  const [hydrated, setHydrated] = useState(false);
  const [activeNav, setActiveNav] = useState<NavSection>('overview');
  const [navIntent, setNavIntent] = useState<NavigationIntent | null>(null);
  const [guideTopic, setGuideTopic] = useState<GuideTopicId>('start');
  const [activeWorkspaceId, setActiveWorkspaceIdState] = useState<string>(() =>
    getActiveWorkspaceId()
  );
  const [workspaces, setWorkspaces] = useState<WorkspaceMeta[]>(() => loadWorkspaceRegistry());
  const [snapshots, setSnapshots] = useState<LocalBackupSnapshot[]>([]);
  const [showNewInvoiceModal, setShowNewInvoiceModal] = useState(false);
  const [showShortcutsModal, setShowShortcutsModal] = useState(false);
  const [showWorkspaceModal, setShowWorkspaceModal] = useState(false);
  const [showDaybookModal, setShowDaybookModal] = useState(false);
  const [showCommandPalette, setShowCommandPalette] = useState(false);
  const [prefillPurchase, setPrefillPurchase] = useState<{
    itemId: string;
    qty: number;
    supplierId?: string;
    estimatedUnitCost?: number;
    nonce: number;
  } | null>(null);
  const [editingOperator, setEditingOperator] = useState(false);
  const [operatorDraft, setOperatorDraft] = useState('');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [storageWarning, setStorageWarning] = useState<string | null>(null);
  const [conflictBanner, setConflictBanner] = useState<string | null>(null);
  const [pinConfig, setPinConfig] = useState<PinLockConfig | null>(() => loadPinLockConfig());
  const [isLocked, setIsLocked] = useState<boolean>(() => Boolean(loadPinLockConfig()?.enabled));
  const [pendingOverride, setPendingOverride] = useState<{
    closedRecord: DaybookClosingRecord;
    targetDateAd: string;
    actionLabel: string;
    build: (base: KoshLedgerState) => { next: KoshLedgerState; toastMsg?: string };
  } | null>(null);
  const [firstSeenIso] = useState<string>(() => ensureFirstSeenIso());
  const [lastBackupIso, setLastBackupIso] = useState<string | null>(() => getLastBackupIso());
  const [dismissedBackupBanner, setDismissedBackupBanner] = useState(false);
  const revisionRef = useRef<number>(0);
  const lastSnapshotDayRef = useRef<string>('');
  const lastSnapshotVoucherCountRef = useRef<number>(0);
  const [language, setLanguage] = useState<Language>(() => {
    try {
      return window.localStorage.getItem(LANG_STORAGE_KEY) === 'ne' ? 'ne' : 'en';
    } catch {
      return 'en';
    }
  });
  const isOnline = useOnlineStatus();

  const strings = KOSH_I18N[language];
  const backupStatus = useMemo(
    () => computeBackupOverdueDays(lastBackupIso ?? state.company.lastBackupExportIso ?? null, new Date().toISOString(), firstSeenIso),
    [lastBackupIso, state.company.lastBackupExportIso, firstSeenIso]
  );

  const navItems = useMemo(
    (): { id: NavSection; label: string; icon: typeof LayoutDashboard }[] => [
      { id: 'overview', label: strings.nav.overview, icon: LayoutDashboard },
      { id: 'pos', label: strings.nav.pos, icon: ShoppingBag },
      { id: 'invoices', label: strings.nav.invoices, icon: FileText },
      { id: 'udharo', label: strings.nav.udharo, icon: Users },
      { id: 'purchases', label: strings.nav.purchases, icon: Receipt },
      { id: 'reports', label: strings.nav.reports, icon: BarChart3 },
      { id: 'compliance', label: strings.nav.compliance, icon: ShieldCheck },
      { id: 'advisor', label: strings.nav.advisor, icon: Workflow },
      { id: 'architecture', label: strings.nav.architecture, icon: BookOpen },
    ],
    [strings]
  );

  const applyNavigationIntent = useCallback((intent: NavigationIntent) => {
    setActiveNav(intent.section);
    setNavIntent(intent);
    if (intent.guideTopic) {
      setGuideTopic(intent.guideTopic);
    }
    if (intent.openNewInvoice) {
      setShowNewInvoiceModal(true);
    }
  }, []);

  useEffect(() => {
    let mounted = true;
    loadKoshState(activeWorkspaceId).then((loaded) => {
      if (mounted) {
        const { __recovered, __revision, ...ledger } = loaded;
        void __recovered;
        revisionRef.current = typeof __revision === 'number' ? __revision : 0;
        setState(ledger);
        setConflictBanner(null);
        const registry = upsertWorkspaceMeta(loadWorkspaceRegistry(), activeWorkspaceId, ledger);
        saveWorkspaceRegistry(registry);
        setWorkspaces(registry);
        if (__recovered) {
          setStorageWarning(
            tx(
              language,
              'Primary ledger could not be opened; restored the last known-good snapshot. Please export a backup now.',
              'मुख्य लेजर खोल्न सकिएन; पछिल्लो सुरक्षित स्न्यापसट पुनर्स्थापित भयो। कृपया तुरुन्तै ब्याकअप निर्यात गर्नुहोस्।'
            )
          );
        }
        if (loaded.company.lastBackupExportIso && !getLastBackupIso()) {
          setLastBackupIso(loaded.company.lastBackupExportIso);
        }
        setHydrated(true);
      }
    });
    loadBackupVault(activeWorkspaceId).then((vault) => {
      if (mounted) {
        setSnapshots(vault);
        if (vault[0]) {
          lastSnapshotDayRef.current = vault[0].savedAtIso.slice(0, 10);
          lastSnapshotVoucherCountRef.current = vault[0].voucherCount;
        } else {
          lastSnapshotDayRef.current = '';
          lastSnapshotVoucherCountRef.current = 0;
        }
      }
    });
    void requestPersistentStorage();

    const unsubscribeStateUpdates = subscribeToStateUpdates((event) => {
      if (!mounted || event.isSelf) return;
      if (event.workspaceId && event.workspaceId !== activeWorkspaceId) return;
      loadKoshState(activeWorkspaceId).then((fresh) => {
        if (mounted) {
          const { __recovered, __revision, ...ledger } = fresh;
          void __recovered;
          revisionRef.current = typeof __revision === 'number' ? __revision : revisionRef.current;
          setState(ledger);
          setConflictBanner(null);
        }
      });
    });

    const initialHashIntent = parseKoshHash(window.location.hash);
    if (initialHashIntent) {
      applyNavigationIntent(initialHashIntent);
    }

    const onHashChange = () => {
      const parsed = parseKoshHash(window.location.hash);
      if (parsed) {
        applyNavigationIntent(parsed);
      }
    };

    window.addEventListener('hashchange', onHashChange);
    return () => {
      mounted = false;
      unsubscribeStateUpdates();
      window.removeEventListener('hashchange', onHashChange);
    };
  }, [activeWorkspaceId, applyNavigationIntent, language]);

  useEffect(() => {
    if (!navIntent?.focusId) return;
    let timerId: number | undefined;
    const rafId = window.requestAnimationFrame(() => {
      timerId = window.setTimeout(() => {
        const el = document.getElementById(navIntent.focusId!);
        if (el) {
          el.scrollIntoView({ behavior: 'smooth', block: 'center' });
        }
      }, 80);
    });
    return () => {
      window.cancelAnimationFrame(rafId);
      if (timerId !== undefined) window.clearTimeout(timerId);
    };
  }, [activeNav, navIntent?.focusId, navIntent?.nonce]);

  const handleSetLanguage = (nextLang: Language) => {
    setLanguage(nextLang);
    try {
      window.localStorage.setItem(LANG_STORAGE_KEY, nextLang);
    } catch {
      // ignore storage quota errors
    }
  };

  const handleSelectNav = useCallback((section: NavSection) => {
    setActiveNav(section);
    setNavIntent(null);
    setMobileMenuOpen(false);
  }, []);

  const handleFollowShortLink = useCallback(
    (slug: ShortLinkSlug) => {
      const intent = resolveShortLink(slug, true);
      try {
        window.history.replaceState(null, '', `#go/${slug}`);
      } catch {
        window.location.hash = `#go/${slug}`;
      }
      applyNavigationIntent(intent);
      setMobileMenuOpen(false);
    },
    [applyNavigationIntent]
  );

  const handleOpenGuide = useCallback((topic: GuideTopicId = 'start') => {
    setGuideTopic(topic);
    setNavIntent(null);
    setActiveNav('architecture');
    setMobileMenuOpen(false);
    try {
      window.history.replaceState(null, '', `#guide/${topic}`);
    } catch {
      window.location.hash = `#guide/${topic}`;
    }
  }, []);

  const handleOpenNewInvoice = useCallback(() => {
    setActiveNav('invoices');
    setShowNewInvoiceModal(true);
  }, []);

  const handleQuickAction = useCallback(
    (slug: ShortLinkSlug) => {
      applyNavigationIntent(resolveShortLink(slug, false));
      try {
        window.history.replaceState(null, '', `#go/${slug}`);
      } catch {
        window.location.hash = `#go/${slug}`;
      }
    },
    [applyNavigationIntent]
  );

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setShowCommandPalette((curr) => !curr);
        return;
      }
      if (e.metaKey || e.ctrlKey || e.altKey) return;

      if (e.key === 'Escape') {
        if (showCommandPalette) {
          setShowCommandPalette(false);
          return;
        }
        if (showShortcutsModal) {
          setShowShortcutsModal(false);
          return;
        }
        if (showNewInvoiceModal) {
          setShowNewInvoiceModal(false);
          return;
        }
        if (mobileMenuOpen) {
          setMobileMenuOpen(false);
          return;
        }
        return;
      }

      const target = e.target as HTMLElement | null;
      const tag = target?.tagName;
      if (
        tag === 'INPUT' ||
        tag === 'TEXTAREA' ||
        tag === 'SELECT' ||
        target?.isContentEditable
      ) {
        return;
      }

      if (e.key === '?') {
        e.preventDefault();
        setShowShortcutsModal((curr) => !curr);
      } else if (e.key === 'n' || e.key === 'N') {
        e.preventDefault();
        handleOpenNewInvoice();
      } else if (e.key === 'p' || e.key === 'P') {
        e.preventDefault();
        handleSelectNav('pos');
      } else if (e.key === '/') {
        e.preventDefault();
        const existingSearch = document.querySelector<HTMLInputElement>(
          'input[data-kosh-search="true"], input[type="search"]'
        );
        if (existingSearch) {
          existingSearch.focus();
          existingSearch.select();
        } else {
          handleSelectNav('invoices');
          window.requestAnimationFrame(() => {
            const invoiceSearch = document.getElementById('invoice-search') as HTMLInputElement | null;
            invoiceSearch?.focus();
          });
        }
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    handleOpenNewInvoice,
    handleSelectNav,
    mobileMenuOpen,
    showCommandPalette,
    showNewInvoiceModal,
    showShortcutsModal,
  ]);

  const showToast = useCallback((msg: string, ms = 3500) => {
    setNotice(msg);
    window.setTimeout(() => setNotice((curr) => (curr === msg ? null : curr)), ms);
  }, []);

  const refreshVault = useCallback(async (wsId: string) => {
    const vault = await loadBackupVault(wsId);
    setSnapshots(vault);
    if (vault[0]) {
      lastSnapshotDayRef.current = vault[0].savedAtIso.slice(0, 10);
      lastSnapshotVoucherCountRef.current = vault[0].voucherCount;
    }
  }, []);

  const commitState = (next: KoshLedgerState, toastMsg?: string, options?: { force?: boolean }) => {
    setState(next);
    void saveKoshState(
      next,
      activeWorkspaceId,
      options?.force ? { force: true } : { expectedRevision: revisionRef.current }
    ).then((res) => {
      if (res.conflict) {
        setConflictBanner(
          tx(
            language,
            'Another browser tab updated this workspace. Reload the latest ledger before posting further changes.',
            'अर्को ट्याबबाट यो कार्यक्षेत्र अपडेट भएको छ। थप परिवर्तन गर्नुअघि पछिल्लो खाता पुन: लोड गर्नुहोस्।'
          )
        );
        return;
      }
      if (!res.ok) {
        setStorageWarning(res.error || strings.status.storageWarning);
      } else {
        if (typeof res.revision === 'number') {
          revisionRef.current = res.revision;
        }
        setConflictBanner(null);
        setStorageWarning(null);
        setWorkspaces(loadWorkspaceRegistry());
      }
    });

    const policy = next.autoBackupPolicy;
    if (policy && policy.schedule !== 'MANUAL') {
      const todayKey = new Date().toISOString().slice(0, 10);
      const shouldDaily = policy.schedule === 'DAILY' && lastSnapshotDayRef.current !== todayKey;
      const threshold = Math.max(1, policy.everyNVouchers ?? 10);
      const shouldVoucher =
        policy.schedule === 'EVERY_N_VOUCHERS' &&
        next.journalEntries.length - lastSnapshotVoucherCountRef.current >= threshold;
      if (shouldDaily || shouldVoucher) {
        const trigger = shouldDaily ? 'AUTO_DAILY' : 'AUTO_VOUCHER';
        lastSnapshotDayRef.current = todayKey;
        lastSnapshotVoucherCountRef.current = next.journalEntries.length;
        void saveLocalBackupSnapshot(activeWorkspaceId, next, trigger).then((meta) => {
          if (meta) void refreshVault(activeWorkspaceId);
        });
      }
    }

    if (toastMsg) {
      showToast(toastMsg);
    }
  };

  const activeDateAd = state.company.activeDateAd ?? '2026-12-17';

  const todayBs = useMemo(() => {
    try {
      return adToBs(activeDateAd).display;
    } catch {
      return '02 Poush 2083';
    }
  }, [activeDateAd]);

  const summary = useMemo(
    () => computeFinancialSummary(state.accounts, state.journalEntries, state.purchases),
    [state.accounts, state.journalEntries, state.purchases]
  );

  const partyBalances = useMemo(
    () =>
      computePartyBalances(
        state.parties,
        state.invoices,
        state.creditNotes,
        state.purchases,
        state.udharoSettlements,
        state.debitNotes ?? []
      ),
    [state.parties, state.invoices, state.creditNotes, state.purchases, state.udharoSettlements, state.debitNotes]
  );

  const tb = useMemo(
    () => computeTrialBalance(state.accounts, state.journalEntries),
    [state.accounts, state.journalEntries]
  );

  const auditCheck = useMemo(() => verifyAuditChain(state.auditLogs), [state.auditLogs]);

  const pendingCbmsCount = useMemo(
    () =>
      state.invoices.filter((i) => i.cbmsStatus === 'PENDING_SYNC').length +
      state.creditNotes.filter((c) => c.cbmsStatus === 'PENDING_SYNC').length,
    [state.invoices, state.creditNotes]
  );

  const dueRecurringCount = useMemo(
    () => getDueRecurringTemplates(state, activeDateAd).length,
    [state, activeDateAd]
  );

  // Idle auto-lock timer when Session PIN lock is enabled
  useEffect(() => {
    if (!pinConfig?.enabled || isLocked) return;
    const timeoutMs = Math.max(1, pinConfig.autoLockMinutes || 10) * 60_000;
    let timerId = window.setTimeout(() => setIsLocked(true), timeoutMs);
    const resetTimer = () => {
      window.clearTimeout(timerId);
      timerId = window.setTimeout(() => setIsLocked(true), timeoutMs);
    };
    const events: (keyof WindowEventMap)[] = ['pointerdown', 'keydown', 'touchstart'];
    events.forEach((ev) => window.addEventListener(ev, resetTimer, { passive: true }));
    return () => {
      window.clearTimeout(timerId);
      events.forEach((ev) => window.removeEventListener(ev, resetTimer));
    };
  }, [pinConfig, isLocked]);

  const handleSavePinConfig = (config: PinLockConfig) => {
    savePinLockConfig(config);
    setPinConfig(config);
    showToast(tx(language, 'Session PIN lock saved on this device.', 'यन्त्रमा सत्र PIN लक सुरक्षित भयो।'));
  };

  const handleClearPinConfig = () => {
    clearPinLockConfig();
    setPinConfig(null);
    setIsLocked(false);
    showToast(tx(language, 'Session PIN lock disabled.', 'सत्र PIN लक हटाइयो।'));
  };

  const handleReloadLatestWorkspace = async () => {
    const loaded = await loadKoshState(activeWorkspaceId);
    const { __recovered, __revision, ...ledger } = loaded;
    void __recovered;
    revisionRef.current = typeof __revision === 'number' ? __revision : 0;
    setState(ledger);
    setConflictBanner(null);
    showToast(tx(language, 'Reloaded latest workspace state.', 'पछिल्लो खाता पुन: लोड भयो।'));
  };

  const runWithDaybookGuard = (
    targetDateAd: string,
    actionLabel: string,
    build: (base: KoshLedgerState) => { next: KoshLedgerState; toastMsg?: string }
  ) => {
    const closedRecord = findClosedDaybookConflict(state, targetDateAd);
    if (closedRecord) {
      setPendingOverride({ closedRecord, targetDateAd, actionLabel, build });
      return;
    }
    const result = build(state);
    commitState(result.next, result.toastMsg);
  };

  const handleConfirmDaybookOverride = (reason: string) => {
    if (!pendingOverride) return;
    try {
      const audited = recordDaybookOverrideAudit(state, {
        targetDateAd: pendingOverride.targetDateAd,
        closedDateAd: pendingOverride.closedRecord.dateAd,
        closedDateBs: pendingOverride.closedRecord.dateBs,
        actionLabel: pendingOverride.actionLabel,
        reason,
      });
      const result = pendingOverride.build(audited);
      setPendingOverride(null);
      commitState(result.next, result.toastMsg);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Override failed', 4500);
    }
  };

  const handleCreateInvoice = (input: {
    dateAd: string;
    partyId: string;
    paymentMode: TaxInvoice['paymentMode'];
    splitBreakdown?: SplitPaymentBreakdown;
    lines: CreateInvoiceLineInput[];
    allowCreditLimitOverride?: boolean;
  }) => {
    runWithDaybookGuard(input.dateAd, 'Issue Tax Invoice', (base) => {
      const res = issueTaxInvoice(base, { ...input, isOnline });
      return {
        next: res.state,
        toastMsg: `Posted ${res.invoice.billNo} (${res.invoice.cbmsStatus === 'SYNCED' ? 'CBMS Synced' : 'Queued Offline'})`,
      };
    });
  };

  const handleAddSku = (input: {
    sku: string;
    barcode?: string;
    name: string;
    unit: string;
    altUnit?: string;
    conversionFactor?: number;
    reorderLevel: number;
    sellingPrice: number;
    isVatExempt: boolean;
    initialCost?: number;
    initialQty?: number;
  }) => {
    const res = addInventorySku(state, input);
    commitState(res.state, tx(language, `Added SKU ${res.item.sku} (${res.item.name})`, `नयाँ सामान थपियो: ${res.item.sku} (${res.item.name})`));
  };

  const handleBulkImportSkus = (csvText: string) => {
    const res = parseAndBuildBulkSkuImport(state, csvText);
    if (res.importedCount > 0) {
      commitState(
        res.state,
        tx(language, `Imported ${res.importedCount} SKU(s) via CSV`, `CSV बाट ${res.importedCount} सामान थपियो`)
      );
    }
    return { importedCount: res.importedCount, skippedRows: res.skippedRows };
  };

  const handlePostStockAdjustment = (input: {
    itemId: string;
    direction: 'ADJUSTMENT_IN' | 'ADJUSTMENT_OUT';
    qty: number;
    dateAd: string;
    reasonDetail: string;
    batchNo?: string;
    unitCostOverride?: number;
  }) => {
    runWithDaybookGuard(input.dateAd, 'Stock Adjustment', (base) => {
      const res = postStockAdjustment(base, input);
      return {
        next: res.state,
        toastMsg: tx(language, `Posted stock adjustment (NPR ${res.adjustmentValue.toFixed(2)})`, `स्टक समायोजन पोस्ट भयो (रु. ${res.adjustmentValue.toFixed(2)})`),
      };
    });
  };

  const handleCreateQuotation = (input: {
    dateAd: string;
    validUntilAd?: string;
    partyId: string;
    lines: CreateInvoiceLineInput[];
    note?: string;
  }) => {
    const res = createQuotation(state, input);
    commitState(
      res.state,
      tx(language, `Created Quotation ${res.quotation.quotationNo}`, `कोटेशन ${res.quotation.quotationNo} तयार भयो`)
    );
  };

  const handleConvertQuotation = (input: {
    quotationId: string;
    paymentMode: TaxInvoice['paymentMode'];
    allowCreditLimitOverride?: boolean;
  }) => {
    const res = convertQuotationToInvoice(state, {
      ...input,
      isOnline,
      terminalId: state.company.terminalId,
    });
    commitState(
      res.state,
      tx(
        language,
        `Converted ${res.quotation.quotationNo} into ${res.invoice.billNo}`,
        `${res.quotation.quotationNo} बाट कर बीजक ${res.invoice.billNo} जारी भयो`
      )
    );
  };

  const handleCancelQuotation = (quotationId: string) => {
    const res = cancelQuotation(state, quotationId);
    commitState(
      res.state,
      tx(language, `Cancelled Quotation ${res.quotation.quotationNo}`, `कोटेशन ${res.quotation.quotationNo} रद्द गरियो`)
    );
  };

  const handleIssueCreditNote = (input: {
    originalInvoiceId: string;
    dateAd: string;
    reasonCode: CreditNote['reasonCode'];
    reasonDetail: string;
    returnQuantities?: Record<string, number>;
  }) => {
    runWithDaybookGuard(input.dateAd, 'Issue Credit Note', (base) => {
      const res = issueCreditNote(base, { ...input, isOnline });
      return {
        next: res.state,
        toastMsg: tx(language, `Issued Credit Note ${res.creditNote.creditNoteNo}`, `क्रेडिट नोट ${res.creditNote.creditNoteNo} जारी भयो`),
      };
    });
  };

  const handlePrintInvoice = (invoiceId: string): TaxInvoice => {
    const res = recordInvoicePrint(state, invoiceId);
    commitState(res.state);
    return res.invoice;
  };

  const handleSyncCbms = async () => {
    const nowIso = new Date().toISOString();
    const pendingInvoices = state.invoices.filter((i) => i.cbmsStatus === 'PENDING_SYNC');
    const pendingCreditNotes = state.creditNotes.filter((c) => c.cbmsStatus === 'PENDING_SYNC');

    if (pendingInvoices.length + pendingCreditNotes.length === 0) {
      const msg = tx(language, 'No documents awaiting IRD CBMS sync.', 'IRD CBMS सिंकका लागि कुनै बिल छैन।');
      setNotice(msg);
      window.setTimeout(() => setNotice((curr) => (curr === msg ? null : curr)), 3500);
      return;
    }

    let queue = loadCbmsQueue(window.localStorage);
    let enqueuedCount = 0;
    const invalid: string[] = [];
    for (const invoice of pendingInvoices) {
      const cbmsPayload = buildCbmsPayload(state, { type: 'INVOICE', invoice });
      const errors = validateCbmsPayload(cbmsPayload);
      if (errors.length > 0) {
        invalid.push(`${invoice.billNo}: ${errors[0]}`);
        continue;
      }
      queue = enqueueCbmsDocument(queue, {
        docType: 'INVOICE',
        docNo: invoice.billNo,
        enqueuedAtIso: nowIso,
        attempts: 0,
        payload: cbmsPayload,
      }).queue;
      enqueuedCount += 1;
    }
    for (const creditNote of pendingCreditNotes) {
      const cbmsPayload = buildCbmsPayload(state, { type: 'CREDIT_NOTE', creditNote });
      const errors = validateCbmsPayload(cbmsPayload);
      if (errors.length > 0) {
        invalid.push(`${creditNote.creditNoteNo}: ${errors[0]}`);
        continue;
      }
      queue = enqueueCbmsDocument(queue, {
        docType: 'CREDIT_NOTE',
        docNo: creditNote.creditNoteNo,
        enqueuedAtIso: nowIso,
        attempts: 0,
        payload: cbmsPayload,
      }).queue;
      enqueuedCount += 1;
    }
    saveCbmsQueue(window.localStorage, queue);

    const endpoint = state.company.cbmsApiUrl?.trim();
    if (!endpoint) {
      const msg = tx(
        language,
        `Queued ${enqueuedCount} document(s) for IRD CBMS — offline mode; documents stay PENDING until an endpoint is configured.`,
        `${enqueuedCount} बिल IRD CBMS कतारमा राखियो — अफलाइन मोड; सर्भर कनेक्सन मिलेपछि पठाइनेछ।`
      );
      setNotice(invalid.length > 0 ? `${msg} ${invalid.length} rejected: ${invalid[0]}` : msg);
      window.setTimeout(() => setNotice((curr) => (curr?.startsWith(msg) ? null : curr)), 5000);
      return;
    }

    const endpointCheck = validateCbmsEndpointUrl(endpoint);
    if (!endpointCheck.ok) {
      const msg = tx(
        language,
        `Blocked CBMS sync: ${endpointCheck.error}`,
        `CBMS सिंक रोकियो: ${endpointCheck.error}`
      );
      setNotice(msg);
      window.setTimeout(() => setNotice((curr) => (curr === msg ? null : curr)), 5000);
      return;
    }

    try {
      const report = await transmitCbmsQueue(queue, async (item) => {
        const response = await fetch(endpointCheck.url, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            ...(state.company.cbmsToken ? { Authorization: `Bearer ${state.company.cbmsToken}` } : {}),
          },
          body: JSON.stringify(item.payload),
        });
        if (!response.ok) {
          throw new Error(`CBMS endpoint returned HTTP ${response.status}`);
        }
        const data: unknown = await response.json().catch(() => null);
        const ackId =
          typeof data === 'object' && data !== null
            ? ((data as Record<string, unknown>).ack_id ?? (data as Record<string, unknown>).ackId)
            : undefined;
        if (typeof ackId !== 'string' || !ackId) {
          throw new Error('CBMS endpoint returned no acknowledgement id.');
        }
        return { ok: true, ackId };
      });
      saveCbmsQueue(window.localStorage, report.queue);

      if (report.acks.length > 0) {
        const res = applyCbmsAcks(state, report.acks, nowIso);
        commitState(
          res.state,
          tx(language, `Transmitted ${res.appliedCount} document(s) to IRD CBMS.`, `${res.appliedCount} बिल IRD CBMS मा पठाइयो।`)
        );
      }
      const rejectedCount = report.rejected.length + invalid.length;
      if (rejectedCount > 0) {
        const first = report.rejected[0]?.errors[0] ?? invalid[0];
        const msg = tx(language, `${rejectedCount} document(s) failed CBMS validation: ${first}`, `${rejectedCount} बिल CBMS जाँचमा असफल: ${first}`);
        setNotice(msg);
        window.setTimeout(() => setNotice((curr) => (curr === msg ? null : curr)), 5000);
      }
    } catch (error) {
      const msg = tx(
        language,
        `CBMS transmission failed; documents remain queued. ${(error instanceof Error ? error.message : String(error))}`,
        `CBMS पठाउन असफल; बिलहरू कतारमै छन्। ${(error instanceof Error ? error.message : String(error))}`
      );
      setNotice(msg);
      window.setTimeout(() => setNotice((curr) => (curr === msg ? null : curr)), 5000);
    }
  };

  const handleAddParty = (party: Omit<Party, 'id'>) => {
    const res = addParty(state, party);
    commitState(res.state, tx(language, `Added party ${res.party.name}`, `पार्टी थपियो: ${res.party.name}`));
  };

  const handleUpdateParty = (partyId: string, updates: Partial<Omit<Party, 'id'>>) => {
    const res = updateParty(state, partyId, updates);
    commitState(res.state, tx(language, `Updated party ${res.party.name}`, `पार्टी अपडेट भयो: ${res.party.name}`));
  };

  const handleBulkImportParties = (csvText: string) => {
    const res = parseAndBuildBulkPartyImport(state, csvText);
    if (res.importedCount > 0) {
      commitState(
        res.state,
        tx(language, `Imported ${res.importedCount} party contact(s) via CSV`, `CSV बाट ${res.importedCount} पार्टी थपियो`)
      );
    }
    return { importedCount: res.importedCount, skippedRows: res.skippedRows };
  };

  const handleSettleUdharo = (input: {
    dateAd: string;
    partyId: string;
    direction: UdharoSettlement['direction'];
    amount: number;
    method: UdharoSettlement['method'];
    referenceNote: string;
  }) => {
    runWithDaybookGuard(input.dateAd, 'Settle Udharo', (base) => {
      const res = settleUdharo(base, input);
      return {
        next: res.state,
        toastMsg: `Posted ${res.settlement.receiptNo}`,
      };
    });
  };

  const handleRecordBankRecon = (input: {
    dateAd: string;
    channel: BankReconEntry['channel'];
    referenceId: string;
    grossSettlement: number;
    mdrFee: number;
    linkedDocNo?: string;
  }) => {
    const res = recordBankRecon(state, input);
    commitState(res.state, `Reconciled ${res.reconEntry.referenceId}`);
  };

  const handleReconcileCashDrawer = (input: {
    dateAd: string;
    physicalCashCount: number;
    depositToBankAmount?: number;
    note?: string;
  }) => {
    const res = reconcileCashDrawer(state, input);
    commitState(
      res.state,
      `Posted Cash Drawer Recon ${res.voucherNo} (Closing Cash NPR ${res.closingCashInHand.toFixed(2)})`
    );
  };

  const handleRecordPurchase = (input: {
    dateAd: string;
    partyId: string;
    supplierInvoiceNo: string;
    expenseAccountCode: string;
    baseAmount: number;
    hasVatInvoice: boolean;
    tdsCategory: TdsCategoryCode | 'NONE';
    paymentStatus: 'PAID' | 'PAYABLE';
    inventoryItemId?: string;
    inventoryQty?: number;
    purchaseUnit?: string;
    landedCostAmount?: number;
    batchNo?: string;
    expiryDateAd?: string;
  }) => {
    runWithDaybookGuard(input.dateAd, 'Record Purchase', (base) => {
      const res = recordPurchaseWithTds(base, input);
      return {
        next: res.state,
        toastMsg: `Recorded ${res.purchase.billRefNo}`,
      };
    });
  };

  const handleIssueDebitNote = (input: {
    originalPurchaseId: string;
    dateAd: string;
    returnBaseAmount: number;
    inventoryQtyReturned?: number;
    reasonDetail: string;
  }) => {
    const res = issuePurchaseDebitNote(state, input);
    commitState(res.state, `Issued Debit Note ${res.debitNote.debitNoteNo}`);
  };

  const handleDepositTds = (purchaseId: string) => {
    const next = markTdsDeposited(state, purchaseId, activeDateAd);
    commitState(next, 'Recorded TDS deposit to IRD');
  };

  const handleDepositPayrollStatutory = (input: {
    payrollId: string;
    depositType: 'SALARY_TDS' | 'SSF_PF' | 'BOTH';
    challanNo?: string;
  }) => {
    const res = depositPayrollStatutory(state, {
      ...input,
      dateAd: activeDateAd,
    });
    commitState(
      res.state,
      `Deposited payroll statutory NPR ${res.depositedAmount.toFixed(2)}`
    );
  };

  const handlePostPayroll = (
    input: SalaryTdsInput & { dateAd: string; employeeName: string; panNo?: string }
  ) => {
    const res = postPayrollRecord(state, input);
    commitState(res.state, `Posted ${res.payroll.payrollNo} for ${res.payroll.employeeName}`);
  };

  const handleAddFixedAsset = (input: {
    name: string;
    pool: TaxAssetPool;
    acquiredDateAd: string;
    costBasis: number;
    usefulLifeYears?: number;
  }) => {
    const res = addFixedAsset(state, input);
    commitState(res.state, `Capitalized ${res.asset.assetCode} (${res.asset.name})`);
  };

  const handleRunDepreciation = () => {
    const res = runSchedule2Depreciation(state, activeDateAd);
    commitState(res.state, `Posted Schedule 2 Depreciation NPR ${res.totalDepreciation.toFixed(2)}`);
  };

  const handleDisposeFixedAsset = (input: {
    assetId: string;
    disposalProceeds: number;
    paymentMethod: 'CASH' | 'BANK_QR';
    reasonDetail: string;
  }) => {
    const res = disposeFixedAsset(state, {
      ...input,
      dateAd: activeDateAd,
    });
    commitState(
      res.state,
      `Disposed fixed asset (${res.gainOrLoss >= 0 ? 'Gain' : 'Loss'} NPR ${Math.abs(res.gainOrLoss).toFixed(2)})`
    );
  };

  const handleCreateCustomAccount = (input: {
    code: string;
    name: string;
    nameNe?: string;
    type: Account['type'];
  }) => {
    const res = createCustomAccount(state, input);
    commitState(res.state, `Created GL Account ${res.account.code} — ${res.account.name}`);
  };

  const handlePostManualJournal = (input: PostManualJournalInput) => {
    runWithDaybookGuard(input.dateAd, 'Post Manual Journal', (base) => {
      const res = postManualJournal(base, input);
      return {
        next: res.state,
        toastMsg: `Posted Manual Journal ${res.journal.voucherNo}`,
      };
    });
  };

  const handleCloseFiscalYear = (allowPendingCbms: boolean) => {
    const res = closeFiscalYearAndRollover(state, { allowPendingCbms });
    commitState(
      res.state,
      `Closed FY ${res.closedRecord.fiscalYear} and rolled over into FY ${res.closedRecord.nextFiscalYear}`
    );
  };

  const handleUpdateTerminalId = (terminalId: string) => {
    const clean = terminalId.trim().toUpperCase();
    const next: KoshLedgerState = {
      ...state,
      company: { ...state.company, terminalId: clean || undefined },
    };
    commitState(next, clean ? `Active Terminal ID set to ${clean}` : 'Cleared Terminal ID prefix');
  };

  const handleUpdateCompany = (updates: Partial<CompanyProfile>) => {
    const next = updateCompanyProfile(state, updates);
    commitState(next, `Updated business profile (${next.company.legalName})`);
  };

  const handleStartFreshLedger = (input: {
    legalName: string;
    tradeName?: string;
    panVatNo: string;
    address: string;
    phone: string;
    operatorName: string;
    activeDateAd: string;
    openingCash?: number;
    openingBank?: number;
    taxSlabScheme?: TaxSlabScheme;
  }) => {
    const fresh = createFreshBusinessLedger(input);
    commitState(fresh, `Started clean business books for ${fresh.company.legalName}`);
    handleSelectNav('overview');
  };

  const handleApplyRestoredState = (restoredState: KoshLedgerState) => {
    commitState(
      restoredState,
      `Restored verified ledger for ${restoredState.company.legalName}`,
      { force: true }
    );
  };

  const handleBackupExported = () => {
    const stamp = recordLastBackupIso();
    setLastBackupIso(stamp);
    setDismissedBackupBanner(true);
    setState((prev) => {
      const next = {
        ...prev,
        company: { ...prev.company, lastBackupExportIso: stamp },
      };
      void saveKoshState(next, activeWorkspaceId, { expectedRevision: revisionRef.current }).then((res) => {
        if (typeof res.revision === 'number') revisionRef.current = res.revision;
      });
      return next;
    });
  };

  const handleDirectExportBackupJson = () => {
    const sanitized = redactSensitiveLedgerFields(state);
    const blob = new Blob([JSON.stringify(sanitized, null, 2)], {
      type: 'application/json',
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `kosh-backup-${state.company.panVatNo}-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
    handleBackupExported();
    showToast(
      tx(
        language,
        'Offline JSON backup exported (CBMS token redacted).',
        'अफलाइन JSON ब्याकअप डाउनलोड भयो (CBMS टोकन हटाइएको)।'
      )
    );
  };

  const handleResetDemo = async () => {
    const reset = await resetKoshState(activeWorkspaceId);
    revisionRef.current = 0;
    setState(reset);
    setConflictBanner(null);
    setStorageWarning(null);
    setWorkspaces(loadWorkspaceRegistry());
    showToast(
      tx(language, 'Restored default Nepal FY 2083/84 demo ledger', 'नेपाल आ.व. २०८३/८४ नमूना डेमो खाता पुन:स्थापना भयो')
    );
  };

  const handleSwitchWorkspace = (workspaceId: string) => {
    setActiveWorkspaceId(workspaceId);
    setActiveWorkspaceIdState(workspaceId);
    setStorageWarning(null);
    setNotice(null);
    handleSelectNav('overview');
  };

  const handleCreateWorkspace = async (input: {
    legalName: string;
    branchName: string;
    panVatNo: string;
    address: string;
    phone: string;
    openingCash: number;
    openingBank: number;
    cloneChartOnly: boolean;
  }) => {
    const fresh = createFreshBusinessLedger({
      legalName: input.legalName,
      panVatNo: input.panVatNo,
      address: input.address,
      phone: input.phone,
      operatorName: state.company.operatorName || 'Owner',
      activeDateAd,
      openingCash: input.openingCash,
      openingBank: input.openingBank,
    });
    const initial: KoshLedgerState = input.cloneChartOnly
      ? { ...fresh, accounts: state.accounts }
      : fresh;
    const created = await createWorkspaceRecord(initial, input.branchName);
    setWorkspaces(loadWorkspaceRegistry());
    setActiveWorkspaceId(created.workspaceId);
    setActiveWorkspaceIdState(created.workspaceId);
    showToast(
      tx(
        language,
        `Created workspace ${input.legalName} (${input.branchName})`,
        `नयाँ कार्यक्षेत्र तयार भयो: ${input.legalName}`
      )
    );
  };

  const handleDeleteWorkspace = async (workspaceId: string) => {
    if (workspaceId === DEFAULT_WORKSPACE_ID) return;
    await deleteWorkspaceData(workspaceId);
    setWorkspaces(loadWorkspaceRegistry());
    showToast(tx(language, 'Workspace removed from browser storage.', 'कार्यक्षेत्र हटाइयो।'));
  };

  const handleCreateRecurring = (
    input: Omit<RecurringTemplate, 'id' | 'createdAtIso' | 'nextDueDateBs'>
  ) => {
    const res = createRecurringTemplate(state, input);
    commitState(
      res.state,
      tx(language, `Scheduled recurring: ${res.template.name}`, `आवर्ती तालिका थपियो: ${res.template.name}`)
    );
  };

  const handleToggleRecurring = (templateId: string) => {
    const next: KoshLedgerState = {
      ...state,
      recurringTemplates: (state.recurringTemplates ?? []).map((t) =>
        t.id === templateId ? { ...t, enabled: !t.enabled } : t
      ),
    };
    commitState(next);
  };

  const handleDeleteRecurring = (templateId: string) => {
    const next: KoshLedgerState = {
      ...state,
      recurringTemplates: (state.recurringTemplates ?? []).filter((t) => t.id !== templateId),
    };
    commitState(next, tx(language, 'Deleted recurring schedule.', 'आवर्ती तालिका हटाइयो।'));
  };

  const handlePostRecurring = (templateIds: string[]) => {
    const res = postDueRecurringBatch(state, templateIds, { asOfDateAd: activeDateAd });
    if (res.posted.length > 0) {
      commitState(
        res.state,
        tx(
          language,
          `Auto-posted ${res.posted.length} recurring voucher(s)${res.errors.length > 0 ? ` (${res.errors.length} failed)` : ''}.`,
          `${res.posted.length} आवर्ती भौचर पोस्ट भयो।`
        )
      );
    } else if (res.errors.length > 0) {
      showToast(tx(language, `Recurring failed: ${res.errors[0].error}`, `त्रुटि: ${res.errors[0].error}`), 5000);
    } else {
      showToast(tx(language, 'All selected schedules were already posted for this period.', 'सबै तालिका यस अवधिका लागि पोस्ट भइसकेका छन्।'));
    }
  };

  const handleUpdateBackupPolicy = (policy: AutoBackupPolicy) => {
    commitState(
      { ...state, autoBackupPolicy: policy },
      tx(language, 'Updated local auto-backup policy.', 'स्थानीय स्वचालित ब्याकअप सेटिङ सुरक्षित भयो।')
    );
  };

  const handleSaveSnapshotNow = async () => {
    const meta = await saveLocalBackupSnapshot(activeWorkspaceId, state, 'MANUAL');
    if (meta) {
      await refreshVault(activeWorkspaceId);
      showToast(tx(language, `Saved vault snapshot (${meta.voucherCount} vouchers).`, 'भल्ट स्न्यापसट सुरक्षित भयो।'));
    } else {
      showToast(tx(language, 'Could not write snapshot to browser IndexedDB.', 'स्न्यापसट सुरक्षित गर्न सकिएन।'));
    }
  };

  const handleRestoreSnapshot = (snapshot: LocalBackupSnapshot) => {
    commitState(
      snapshot.state,
      tx(language, `Restored snapshot from ${snapshot.savedAtIso.slice(0, 10)}.`, 'स्न्यापसट पुनर्स्थापना भयो।')
    );
  };

  const handleConfirmCloseDaybook = async (input: {
    dateAd: string;
    countedDrawerCash: number;
    depositToBankAmount: number;
    note: string;
  }) => {
    const snapMeta = await saveLocalBackupSnapshot(
      activeWorkspaceId,
      state,
      'DAYBOOK_CLOSE',
      `Daybook Close · ${input.dateAd}`
    );
    const res = closeDaybook(state, {
      ...input,
      snapshotId: snapMeta?.id,
    });
    commitState(
      res.state,
      tx(
        language,
        `Closed Daybook ${res.closing.dateBs}${snapMeta ? ' & saved vault snapshot' : ''}.`,
        `दिन खाता ${res.closing.dateBs} बन्द भयो।`
      )
    );
    if (snapMeta) {
      await refreshVault(activeWorkspaceId);
    }
  };

  const handleBatchBankRecon = (
    items: Array<{
      dateAd: string;
      channel: BankReconEntry['channel'];
      referenceId: string;
      grossSettlement: number;
      mdrFee: number;
      linkedDocNo?: string;
    }>
  ) => {
    const res = postMatchedBankReconBatch(state, items);
    if (res.postedCount > 0) {
      commitState(
        res.state,
        tx(
          language,
          `Reconciled ${res.postedCount} statement row(s)${res.skippedCount > 0 ? ` · ${res.skippedCount} duplicate(s) skipped` : ''}.`,
          `${res.postedCount} बैंक विवरण मिलान भयो।`
        )
      );
    } else {
      showToast(
        res.errors[0] || tx(language, 'No new rows posted (all skipped as duplicates).', 'कुनै नयाँ विवरण पोस्ट भएन।'),
        4500
      );
    }
  };

  const handleWriteOffBatch = (input: {
    itemId: string;
    batchNo: string;
    qty: number;
    dateAd: string;
    reason?: string;
  }) => {
    const res = writeOffExpiredBatch(state, input);
    commitState(
      res.state,
      tx(
        language,
        `Wrote off batch ${input.batchNo} (NPR ${res.adjustmentValue.toFixed(2)}).`,
        `ब्याच ${input.batchNo} अपलेखन भयो।`
      )
    );
  };

  const handlePostAllDueRecurring = () => {
    const dueIds = getDueRecurringTemplates(state, activeDateAd).map((t) => t.id);
    if (dueIds.length > 0) {
      handlePostRecurring(dueIds);
    }
  };

  const handleSaveOperatorName = () => {
    const clean = operatorDraft.trim();
    if (!clean) {
      setEditingOperator(false);
      return;
    }
    const next = updateCompanyProfile(state, { operatorName: clean });
    commitState(
      next,
      tx(language, `Active operator set to ${clean}.`, `सक्रिय अपरेटर: ${clean}`)
    );
    setEditingOperator(false);
  };

  const handlePrefillPurchase = (itemId: string, qty: number, supplierId?: string) => {
    const item = state.inventory.find((i) => i.id === itemId);
    const supplier = supplierId ? state.parties.find((p) => p.id === supplierId) : undefined;
    setPrefillPurchase({
      itemId,
      qty,
      supplierId,
      estimatedUnitCost: item?.weightedAvgCost,
      nonce: Date.now(),
    });
    applyNavigationIntent({ section: 'purchases', subTab: 'purchases', nonce: Date.now() });
    showToast(
      tx(
        language,
        `Reorder draft opened: ${item?.name ?? itemId} · Qty ${qty}${supplier ? ` · Supplier: ${supplier.name}` : ''}`,
        `खरिद फारम खुल्यो: ${item?.name ?? itemId} · परिमाण ${qty}`
      ),
      5000
    );
  };

  const handlePrefillConsumed = useCallback(() => {
    setPrefillPurchase(null);
  }, []);

  const activeTitle = navItems.find((n) => n.id === activeNav)?.label ?? strings.nav.overview;
  const subTabProp = navIntent && navIntent.section === activeNav ? navIntent.subTab : undefined;
  const focusProp = navIntent && navIntent.section === activeNav ? navIntent.focusId : undefined;

  return (
    <div className="min-h-screen flex bg-slate-50 text-slate-900" data-hydrated={hydrated ? 'true' : 'false'}>
      {/* Desktop Sidebar */}
      <aside className="hidden lg:flex lg:flex-col lg:w-64 lg:shrink-0 bg-white border-r border-slate-200 no-print">
        <div className="h-16 px-5 flex items-center gap-3 border-b border-slate-200">
          <img src={`${import.meta.env.BASE_URL}icon.svg`} alt="Kosh" className="w-7 h-7 rounded" referrerPolicy="no-referrer" />
          <span className="text-lg font-bold tracking-tight text-slate-900">{strings.brand}</span>
        </div>

        <nav aria-label="Primary navigation" className="flex-1 px-3 py-4 space-y-1">
          {navItems.map((item) => {
            const Icon = item.icon;
            const active = activeNav === item.id;
            return (
              <button
                key={item.id}
                type="button"
                aria-current={active ? 'page' : undefined}
                onClick={() => handleSelectNav(item.id)}
                className={`w-full flex items-center gap-3 px-3 py-2 text-xs font-medium rounded-md whitespace-nowrap ${
                  active
                    ? 'bg-teal-50 text-teal-800'
                    : 'text-slate-600 hover:text-slate-900 hover:bg-slate-100/80'
                }`}
              >
                <Icon className={`w-4 h-4 shrink-0 ${active ? 'text-teal-700' : 'text-slate-400'}`} aria-hidden="true" />
                <span className="flex-1 text-left">{item.label}</span>
                {item.id === 'advisor' && dueRecurringCount > 0 && (
                  <span className="font-mono tabular-nums text-[11px] font-semibold text-amber-700">
                    {dueRecurringCount}
                  </span>
                )}
              </button>
            );
          })}
        </nav>

        <div className="p-4 border-t border-slate-200 text-xs space-y-3">
          <div className="flex items-center justify-between gap-2">
            <div className="inline-flex items-center p-0.5 bg-slate-100 border border-slate-200 rounded" role="group" aria-label="Language switcher">
              <button
                type="button"
                aria-pressed={language === 'en'}
                onClick={() => handleSetLanguage('en')}
                className={`px-2 py-1 text-[11px] font-medium rounded-xs ${
                  language === 'en' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                EN
              </button>
              <button
                type="button"
                aria-pressed={language === 'ne'}
                onClick={() => handleSetLanguage('ne')}
                className={`px-2 py-1 text-[11px] font-medium rounded-xs ${
                  language === 'ne' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                ने
              </button>
            </div>

            <button
              type="button"
              onClick={() => setShowShortcutsModal(true)}
              className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-medium text-slate-600 hover:text-slate-900 border border-slate-200 rounded bg-white"
              aria-label="Open keyboard shortcuts"
            >
              <Keyboard className="w-3 h-3" aria-hidden="true" />
              <span>?</span>
            </button>
          </div>

          {editingOperator ? (
            <form
              onSubmit={(e) => {
                e.preventDefault();
                handleSaveOperatorName();
              }}
              className="flex items-center gap-1.5"
            >
              <input
                type="text"
                value={operatorDraft}
                onChange={(e) => setOperatorDraft(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Escape') setEditingOperator(false);
                }}
                {/* Deliberate focus jump for the inline operator editor (jsx-a11y/no-autofocus) */}
                {/* eslint-disable-next-line jsx-a11y/no-autofocus */}
                autoFocus
                placeholder={tx(language, 'Operator / cashier name', 'अपरेटर नाम')}
                aria-label={tx(language, 'Operator or cashier name', 'अपरेटर नाम')}
                className="flex-1 min-w-0 px-2 py-1 text-[11px] bg-white border border-teal-400 rounded outline-none"
              />
              <button
                type="submit"
                className="px-2 py-1 text-[11px] font-medium text-white bg-teal-700 rounded hover:bg-teal-800 shrink-0"
              >
                {tx(language, 'Save', 'सेभ')}
              </button>
            </form>
          ) : (
            <button
              type="button"
              onClick={() => {
                setOperatorDraft(state.company.operatorName || '');
                setEditingOperator(true);
              }}
              className="w-full flex items-center justify-between gap-2 px-2 py-1.5 rounded-md bg-slate-50 border border-slate-200 hover:bg-slate-100 text-[11px] text-slate-700"
              title={tx(language, 'Switch active cashier / operator stamped on new entries', 'नयाँ प्रविष्टिमा रहने अपरेटर नाम बदल्नुहोस्')}
            >
              <span className="flex items-center gap-1.5 min-w-0">
                <UserCheck className="w-3.5 h-3.5 text-teal-700 shrink-0" aria-hidden="true" />
                <span className="truncate font-medium">
                  {state.company.operatorName || tx(language, 'Set operator', 'अपरेटर राख्नुहोस्')}
                </span>
              </span>
              <span className="text-[10px] text-teal-700 shrink-0">{tx(language, 'Switch', 'बदल')}</span>
            </button>
          )}

          <button
            type="button"
            onClick={() => setShowWorkspaceModal(true)}
            className="w-full text-left p-2 -mx-2 rounded-md hover:bg-slate-100/90 transition-colors space-y-0.5 border border-transparent hover:border-slate-200"
            aria-label={tx(language, 'Switch company or branch workspace', 'कम्पनी वा शाखा परिवर्तन गर्नुहोस्')}
          >
            <p className="flex items-center gap-1.5 font-semibold text-slate-900 truncate">
              <Building2 className="w-3.5 h-3.5 text-teal-700 shrink-0" aria-hidden="true" />
              <span className="truncate">
                {state.company.legalName}
                {state.company.branchName ? ` · ${state.company.branchName}` : ''}
              </span>
            </p>
            <p className="text-slate-500 font-mono tabular-nums pl-5">
              {tx(language, 'PAN', 'प्यान')} {state.company.panVatNo} · {tx(language, 'FY', 'आ.व.')} {state.company.fiscalYear}
            </p>
            <p className="text-teal-700 text-[11px] font-medium pl-5">
              {tx(language, `Switch workspace (${workspaces.length || 1})`, `कार्यक्षेत्र बदल्नुहोस् (${workspaces.length || 1})`)}
            </p>
          </button>
        </div>
      </aside>

      {/* Mobile Drawer */}
      {mobileMenuOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex no-print">
          <button
            type="button"
            aria-label="Close menu"
            className="fixed inset-0 bg-slate-900/40 cursor-default"
            onClick={() => setMobileMenuOpen(false)}
          />
          <aside className="relative w-64 bg-white h-full border-r border-slate-200 flex flex-col z-10">
            <div className="h-14 px-4 flex items-center justify-between border-b border-slate-200">
              <div className="flex items-center gap-2.5">
                <img src={`${import.meta.env.BASE_URL}icon.svg`} alt="Kosh" className="w-6 h-6 rounded" referrerPolicy="no-referrer" />
                <span className="text-base font-bold text-slate-900">{strings.brand}</span>
              </div>
              <button
                type="button"
                onClick={() => setMobileMenuOpen(false)}
                aria-label="Close navigation menu"
                className="touch-target inline-flex items-center justify-center -mr-2 text-slate-500 rounded-md"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <nav aria-label="Mobile navigation" className="flex-1 p-3 space-y-1 overflow-y-auto">
              {navItems.map((item) => {
                const Icon = item.icon;
                const active = activeNav === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    aria-current={active ? 'page' : undefined}
                    onClick={() => handleSelectNav(item.id)}
                    className={`w-full min-h-11 flex items-center gap-3 px-3 py-2 text-xs font-medium rounded-md whitespace-nowrap ${
                      active ? 'bg-teal-50 text-teal-800' : 'text-slate-700 hover:bg-slate-100'
                    }`}
                  >
                    <Icon className="w-4 h-4 shrink-0" aria-hidden="true" />
                    <span>{item.label}</span>
                  </button>
                );
              })}
            </nav>
            <div className="p-4 pb-safe border-t border-slate-200 text-xs space-y-3">
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setMobileMenuOpen(false);
                    setShowWorkspaceModal(true);
                  }}
                  className="min-h-11 inline-flex items-center justify-center gap-1.5 px-2.5 py-2 text-[11px] font-medium text-slate-700 bg-white border border-slate-200 rounded-md"
                >
                  <Building2 className="w-3.5 h-3.5 text-teal-700" aria-hidden="true" />
                  <span className="truncate">{tx(language, 'Workspaces', 'कार्यक्षेत्र')}</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setMobileMenuOpen(false);
                    setShowDaybookModal(true);
                  }}
                  className="min-h-11 inline-flex items-center justify-center gap-1.5 px-2.5 py-2 text-[11px] font-medium text-slate-700 bg-white border border-slate-200 rounded-md"
                >
                  <CalendarCheck2 className="w-3.5 h-3.5 text-teal-700" aria-hidden="true" />
                  <span className="truncate">{tx(language, 'Close Day', 'दिन बन्द')}</span>
                </button>
              </div>
              <div className="flex items-center justify-between">
                <div className="inline-flex items-center p-0.5 bg-slate-100 border border-slate-200 rounded" role="group" aria-label="Mobile language switcher">
                  <button
                    type="button"
                    aria-pressed={language === 'en'}
                    onClick={() => handleSetLanguage('en')}
                    className={`px-2 py-1 text-[11px] font-medium rounded-xs ${
                      language === 'en' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600'
                    }`}
                  >
                    EN
                  </button>
                  <button
                    type="button"
                    aria-pressed={language === 'ne'}
                    onClick={() => handleSetLanguage('ne')}
                    className={`px-2 py-1 text-[11px] font-medium rounded-xs ${
                      language === 'ne' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600'
                    }`}
                  >
                    ने
                  </button>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setMobileMenuOpen(false);
                    setShowShortcutsModal(true);
                  }}
                  className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-medium text-slate-600 border border-slate-200 rounded"
                >
                  <Keyboard className="w-3 h-3" aria-hidden="true" />
                  {strings.actions.shortcuts}
                </button>
              </div>
            </div>
          </aside>
        </div>
      )}

      {/* Main Content Shell */}
      <div className="flex-1 flex flex-col min-w-0">
        <header className="min-h-16 pt-safe bg-white border-b border-slate-200 px-4 sm:px-6 flex items-center justify-between gap-4 sm:gap-6 no-print">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              aria-label="Open navigation menu"
              className="lg:hidden touch-target inline-flex items-center justify-center -ml-2 text-slate-600 hover:text-slate-900 rounded-md shrink-0"
            >
              <Menu className="w-5 h-5" />
            </button>
            <div className="flex items-center gap-2 text-sm min-w-0">
              <span className="text-slate-400 hidden sm:inline whitespace-nowrap">{strings.brand}</span>
              <span className="text-slate-300 hidden sm:inline" aria-hidden="true">/</span>
              <h1 className="font-semibold text-slate-900 truncate">{activeTitle}</h1>
            </div>
          </div>

          <div className="flex items-center gap-2 sm:gap-3 shrink-0">
            <span className="hidden md:inline text-xs text-slate-500 whitespace-nowrap font-mono tabular-nums">
              {todayBs} · {tx(language, 'FY', 'आ.व.')} {state.company.fiscalYear}
            </span>
            <button
              type="button"
              onClick={() => setShowCommandPalette(true)}
              aria-label={tx(language, 'Open quick search (Ctrl+K)', 'छिटो खोज खोल्नुहोस् (Ctrl+K)')}
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-slate-600 bg-slate-50 border border-slate-200 rounded-md hover:bg-slate-100 hover:text-slate-900 whitespace-nowrap"
            >
              <Search className="w-3.5 h-3.5 text-slate-500" aria-hidden="true" />
              <span className="hidden sm:inline">{tx(language, 'Search', 'खोज')}</span>
              <kbd className="hidden lg:inline px-1 py-0.5 text-[10px] font-mono text-slate-500 bg-white border border-slate-200 rounded">
                Ctrl+K
              </kbd>
            </button>
            <button
              type="button"
              onClick={() => setShowDaybookModal(true)}
              className="hidden sm:inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-md hover:bg-slate-50 whitespace-nowrap"
            >
              <CalendarCheck2 className="w-3.5 h-3.5 text-teal-700" aria-hidden="true" />
              {tx(language, 'Close Daybook', 'दिन खाता बन्द')}
            </button>
            {pinConfig?.enabled && (
              <button
                type="button"
                onClick={() => setIsLocked(true)}
                aria-label={tx(language, 'Lock workspace with PIN', 'PIN द्वारा लक गर्नुहोस्')}
                title={tx(language, 'Lock workspace', 'लक गर्नुहोस्')}
                className="inline-flex items-center justify-center w-9 h-9 text-slate-600 bg-white border border-slate-200 rounded-md hover:bg-slate-50 hover:text-slate-900"
              >
                <Lock className="w-4 h-4" aria-hidden="true" />
              </button>
            )}
            <PWAInstallButton language={language} />
          </div>
        </header>

        {!isOnline && (
          <div className="bg-amber-50 border-b border-amber-200 px-4 sm:px-6 py-2 text-xs text-amber-900 no-print">
            {strings.status.offlineBanner}
          </div>
        )}

        {backupStatus.isOverdue && !dismissedBackupBanner && (
          <div
            role="region"
            aria-label={tx(language, 'Offline backup reminder', 'अफलाइन ब्याकअप सम्झना')}
            className="bg-amber-50 border-b border-amber-200 px-4 sm:px-6 py-2.5 text-xs text-amber-950 flex flex-wrap items-center justify-between gap-3 no-print"
          >
            <div className="flex items-center gap-2 min-w-0">
              <AlertTriangle className="w-4 h-4 text-amber-700 shrink-0" aria-hidden="true" />
              <span>
                {backupStatus.neverExported
                  ? tx(
                      language,
                      `No offline JSON backup exported in ${backupStatus.daysSinceBackup} days. Download a backup file to protect your device ledger.`,
                      `${backupStatus.daysSinceBackup} दिनदेखि अफलाइन JSON ब्याकअप डाउनलोड गरिएको छैन। खाता सुरक्षित राख्न ब्याकअप राख्नुहोस्।`
                    )
                  : tx(
                      language,
                      `Last offline JSON backup was ${backupStatus.daysSinceBackup} days ago (7+ days). Export a fresh backup copy.`,
                      `अन्तिम अफलाइन JSON ब्याकअप ${backupStatus.daysSinceBackup} दिन अघिको हो (७+ दिन)। नयाँ ब्याकअप डाउनलोड गर्नुहोस्।`
                    )}
              </span>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={handleDirectExportBackupJson}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-white bg-teal-700 rounded-md hover:bg-teal-800 whitespace-nowrap"
              >
                <Download className="w-3.5 h-3.5" aria-hidden="true" />
                {tx(language, 'Export Backup JSON', 'ब्याकअप JSON डाउनलोड')}
              </button>
              <button
                type="button"
                onClick={() => setDismissedBackupBanner(true)}
                className="px-2.5 py-1.5 text-xs font-medium text-amber-900 bg-white border border-amber-300 rounded-md hover:bg-amber-100/70 whitespace-nowrap"
              >
                {tx(language, 'Later', 'पछि')}
              </button>
            </div>
          </div>
        )}

        {conflictBanner && (
          <div role="alert" className="bg-amber-50 border-b border-amber-300 px-4 sm:px-6 py-2.5 text-xs text-amber-950 flex flex-wrap items-center justify-between gap-3 no-print">
            <div className="flex items-center gap-2 min-w-0">
              <AlertTriangle className="w-4 h-4 text-amber-700 shrink-0" aria-hidden="true" />
              <span>{conflictBanner}</span>
            </div>
            <button
              type="button"
              onClick={() => {
                void handleReloadLatestWorkspace();
              }}
              className="px-3 py-1.5 text-xs font-medium text-white bg-amber-700 rounded-md hover:bg-amber-800 whitespace-nowrap"
            >
              {tx(language, 'Reload Latest', 'पछिल्लो लोड गर्नुहोस्')}
            </button>
          </div>
        )}

        {storageWarning && (
          <div role="alert" className="bg-red-50 border-b border-red-200 px-4 sm:px-6 py-2 text-xs text-red-900 flex items-center gap-2 no-print">
            <AlertTriangle className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
            <span>{storageWarning}</span>
          </div>
        )}

        {notice && (
          <div role="status" className="bg-teal-50 border-b border-teal-200 px-4 sm:px-6 py-2 text-xs text-teal-900 no-print">
            {notice}
          </div>
        )}

        {navIntent?.fromGuide && activeNav !== 'architecture' && (
          <div className="bg-slate-100 border-b border-slate-200 px-4 sm:px-6 py-2 flex items-center justify-between text-xs no-print">
            <button
              type="button"
              onClick={() => handleOpenGuide(guideTopic)}
              className="inline-flex items-center gap-1.5 font-medium text-teal-800 hover:text-teal-900"
            >
              <ArrowLeft className="w-3.5 h-3.5" aria-hidden="true" />
              <span>{strings.actions.backToEncyclopedia}</span>
            </button>
            <button
              type="button"
              onClick={() => setNavIntent(null)}
              className="text-slate-500 hover:text-slate-800"
              aria-label="Dismiss guide return strip"
            >
              ×
            </button>
          </div>
        )}

        <main className="flex-1 p-4 pb-24 sm:p-6 sm:pb-24 lg:p-8 max-w-[1280px] w-full mx-auto">
          <Suspense
            fallback={
              <div className="space-y-4" role="status" aria-label="Loading section">
                <Skeleton className="h-24 w-full" />
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <Skeleton className="h-32 w-full" />
                  <Skeleton className="h-32 w-full" />
                </div>
                <SkeletonText lines={4} />
              </div>
            }
          >
          {activeNav === 'overview' && (
            <ErrorBoundary sectionLabel="Overview">
            <OverviewView
              state={state}
              strings={strings}
              summary={summary}
              partyBalances={partyBalances}
              trialBalanceBalanced={tb.isBalanced}
              auditValid={auditCheck.valid}
              pendingCbmsCount={pendingCbmsCount}
              dueRecurringCount={dueRecurringCount}
              language={language}
              onNavigate={handleSelectNav}
              onOpenNewInvoice={handleOpenNewInvoice}
              onSyncCbms={handleSyncCbms}
              onPostAllDueRecurring={handlePostAllDueRecurring}
              onOpenGuide={handleOpenGuide}
              onFollowShortLink={handleFollowShortLink}
              createActions={CREATE_ACTIONS}
              onQuickAction={handleQuickAction}
            />
            </ErrorBoundary>
          )}

          {activeNav === 'pos' && (
            <ErrorBoundary sectionLabel="Inventory & POS">
            <InventoryPosView
              state={state}
              language={language}
              requestedSubTab={subTabProp}
              focusTarget={focusProp}
              onOpenGuide={handleOpenGuide}
              onPostPosInvoice={handleCreateInvoice}
              onAddSku={handleAddSku}
              onBulkImportSkus={handleBulkImportSkus}
              onPostStockAdjustment={handlePostStockAdjustment}
              onWriteOffBatch={handleWriteOffBatch}
              onPrefillPurchase={handlePrefillPurchase}
            />
            </ErrorBoundary>
          )}

          {activeNav === 'invoices' && (
            <ErrorBoundary sectionLabel="Invoices">
            <InvoicesView
              state={state}
              language={language}
              focusTarget={focusProp}
              showNewModal={showNewInvoiceModal}
              onCloseNewModal={() => setShowNewInvoiceModal(false)}
              onOpenNewModal={() => setShowNewInvoiceModal(true)}
              onOpenGuide={handleOpenGuide}
              onCreateInvoice={handleCreateInvoice}
              onCreateQuotation={handleCreateQuotation}
              onConvertQuotation={handleConvertQuotation}
              onCancelQuotation={handleCancelQuotation}
              onIssueCreditNote={handleIssueCreditNote}
              onPrintInvoice={handlePrintInvoice}
            />
            </ErrorBoundary>
          )}

          {activeNav === 'udharo' && (
            <ErrorBoundary sectionLabel="Udharo Khata">
            <UdharoView
              state={state}
              partyBalances={partyBalances}
              language={language}
              requestedSubTab={subTabProp}
              focusTarget={focusProp}
              onOpenGuide={handleOpenGuide}
              onAddParty={handleAddParty}
              onUpdateParty={handleUpdateParty}
              onBulkImportParties={handleBulkImportParties}
              onSettleUdharo={handleSettleUdharo}
              onRecordBankRecon={handleRecordBankRecon}
              onBatchBankRecon={handleBatchBankRecon}
              onReconcileCashDrawer={handleReconcileCashDrawer}
            />
            </ErrorBoundary>
          )}

          {activeNav === 'purchases' && (
            <ErrorBoundary sectionLabel="Purchases & TDS">
            <PurchasesTdsView
              state={state}
              language={language}
              requestedSubTab={subTabProp}
              focusTarget={focusProp}
              prefillPurchase={prefillPurchase}
              onPrefillConsumed={handlePrefillConsumed}
              onOpenGuide={handleOpenGuide}
              onRecordPurchase={handleRecordPurchase}
              onIssueDebitNote={handleIssueDebitNote}
              onDepositTds={handleDepositTds}
              onDepositPayrollStatutory={handleDepositPayrollStatutory}
              onPostPayroll={handlePostPayroll}
            />
            </ErrorBoundary>
          )}

          {activeNav === 'reports' && (
            <ErrorBoundary sectionLabel="Reports & Assets">
            <ReportsView
              state={state}
              language={language}
              requestedSubTab={subTabProp}
              focusTarget={focusProp}
              onOpenGuide={handleOpenGuide}
              onAddFixedAsset={handleAddFixedAsset}
              onRunDepreciation={handleRunDepreciation}
              onDisposeFixedAsset={handleDisposeFixedAsset}
              onCreateCustomAccount={handleCreateCustomAccount}
              onPostManualJournal={handlePostManualJournal}
              onCloseFiscalYear={handleCloseFiscalYear}
            />
            </ErrorBoundary>
          )}

          {activeNav === 'compliance' && (
            <ErrorBoundary sectionLabel="IRD Compliance">
            <IrdComplianceView
              state={state}
              pendingCbmsCount={pendingCbmsCount}
              language={language}
              requestedSubTab={subTabProp}
              focusTarget={focusProp}
              lastBackupIso={lastBackupIso ?? state.company.lastBackupExportIso ?? null}
              onBackupExported={handleBackupExported}
              onOpenGuide={handleOpenGuide}
              onSyncCbms={handleSyncCbms}
              onResetDemo={handleResetDemo}
              onUpdateTerminalId={handleUpdateTerminalId}
              onUpdateCompany={handleUpdateCompany}
              onStartFreshLedger={handleStartFreshLedger}
              onApplyRestoredState={handleApplyRestoredState}
              pinConfig={pinConfig}
              onSavePinConfig={handleSavePinConfig}
              onClearPinConfig={handleClearPinConfig}
              onLockNow={() => setIsLocked(true)}
            />
            </ErrorBoundary>
          )}

          {activeNav === 'advisor' && (
            <ErrorBoundary sectionLabel="Automation Hub">
            <TaxAdvisorView
              state={state}
              language={language}
              focusTarget={focusProp}
              snapshots={snapshots}
              onOpenGuide={handleOpenGuide}
              onNavigate={(section, subTab) => applyNavigationIntent({ section, subTab, nonce: Date.now() })}
              onOpenDaybookClose={() => setShowDaybookModal(true)}
              onCreateRecurring={handleCreateRecurring}
              onToggleRecurring={handleToggleRecurring}
              onDeleteRecurring={handleDeleteRecurring}
              onPostRecurring={handlePostRecurring}
              onUpdateBackupPolicy={handleUpdateBackupPolicy}
              onSaveSnapshotNow={handleSaveSnapshotNow}
              onRestoreSnapshot={handleRestoreSnapshot}
              onExportBackupFile={handleDirectExportBackupJson}
            />
            </ErrorBoundary>
          )}

          {activeNav === 'architecture' && (
            <ErrorBoundary sectionLabel="Encyclopedia">
            <ArchitectureView
              state={state}
              summary={summary}
              language={language}
              initialTopic={guideTopic}
              onFollowShortLink={handleFollowShortLink}
            />
            </ErrorBoundary>
          )}
            {showCommandPalette && (
          <CommandPalette
            open={showCommandPalette}
            onClose={() => setShowCommandPalette(false)}
            state={state}
            language={language}
            onNavigate={(section, subTab, focusId) =>
              applyNavigationIntent({ section, subTab, focusId, nonce: Date.now() })
            }
            onQuickAction={handleQuickAction}
            onOpenNewInvoice={handleOpenNewInvoice}
            onOpenDaybookClose={() => setShowDaybookModal(true)}
          />
        )}
      </Suspense>
        </main>
      </div>

      <FabSpeedDial actions={CREATE_ACTIONS} language={language} onSelect={handleQuickAction} />

      {/* Keyboard Shortcuts Modal */}
      <Modal
        open={showShortcutsModal}
        onClose={() => setShowShortcutsModal(false)}
        labelledBy="shortcuts-title"
        title={
          <span className="flex items-center gap-2">
            <Keyboard className="w-4 h-4 text-teal-700" aria-hidden="true" />
            {strings.actions.shortcuts}
          </span>
        }
        footer={
          <Button variant="secondary" size="sm" onClick={() => setShowShortcutsModal(false)}>
            {tx(language, 'Close', 'बन्द गर्नुहोस्')}
          </Button>
        }
      >
        <div className="divide-y divide-slate-100 text-xs">
          {KEYBOARD_SHORTCUTS.map((item) => (
            <div key={item.key} className="py-2.5 flex items-center justify-between gap-4">
              <span className="text-slate-700">{tx(language, item.en, item.ne)}</span>
              <kbd className="px-2 py-0.5 font-mono text-[11px] font-semibold text-slate-800 bg-slate-100 border border-slate-300 rounded">
                {item.key}
              </kbd>
            </div>
          ))}
        </div>
      </Modal>

      <Suspense fallback={null}>
        {showWorkspaceModal && (
          <WorkspaceSwitcherModal
            open={showWorkspaceModal}
            onClose={() => setShowWorkspaceModal(false)}
            language={language}
            activeWorkspaceId={activeWorkspaceId}
            workspaces={workspaces}
            onSwitchWorkspace={handleSwitchWorkspace}
            onCreateWorkspace={(input) => {
              void handleCreateWorkspace(input);
            }}
            onDeleteWorkspace={(id) => {
              void handleDeleteWorkspace(id);
            }}
          />
        )}
        {showDaybookModal && (
          <DaybookClosingModal
            open={showDaybookModal}
            onClose={() => setShowDaybookModal(false)}
            state={state}
            language={language}
            onConfirmCloseDaybook={(input) => {
              void handleConfirmCloseDaybook(input);
            }}
          />
        )}
        {pendingOverride && (
          <DaybookOverrideModal
            open={Boolean(pendingOverride)}
            onClose={() => setPendingOverride(null)}
            language={language}
            closedRecord={pendingOverride.closedRecord}
            targetDateAd={pendingOverride.targetDateAd}
            actionLabel={pendingOverride.actionLabel}
            onConfirmOverride={handleConfirmDaybookOverride}
          />
        )}
        {isLocked && pinConfig?.enabled && (
          <PinLockScreen
            config={pinConfig}
            companyName={state.company.legalName}
            language={language}
            onUnlock={(updated) => {
              savePinLockConfig(updated);
              setPinConfig(updated);
              setIsLocked(false);
            }}
            onUpdateConfig={(updated) => {
              savePinLockConfig(updated);
              setPinConfig(updated);
            }}
          />
        )}
      </Suspense>
    </div>
  );
}
