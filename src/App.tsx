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
  Building2,
  CalendarCheck2,
  Lock,
  Search,
  UserCheck,
} from 'lucide-react';
import {
  findClosedDaybookConflict,
  getDueRecurringTemplates,
  recordDaybookOverrideAudit,
} from './core/automationEngine';
import { adToBs } from './core/bikramSambat';
import { computeFinancialSummary, computePartyBalances, computeTrialBalance } from './core/doubleEntry';
import { KOSH_I18N, tx } from './core/i18n';
import { verifyAuditChain } from './core/irdEngine';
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
  canAccessNav,
  canPerformAction,
  clearPinLockConfig,
  getStaffRoleLabel,
  isReadOnlyRole,
  loadPinLockConfig,
  PinLockConfig,
  RestrictedAction,
  savePinLockConfig,
} from './core/security';
import { CREATE_ACTIONS, KEYBOARD_SHORTCUTS } from './core/appConfig';
import type { UnlockedStaffSession } from './components/PinLockScreen';
import { useSalesActions } from './hooks/useSalesActions';
import { useUdharoPaymentActions } from './hooks/useUdharoPaymentActions';
import { usePurchaseComplianceActions } from './hooks/usePurchaseComplianceActions';
import { useWorkspaceActions } from './hooks/useWorkspaceActions';
import {
  DaybookClosingRecord,
  KoshLedgerState,
  Language,
} from './core/types';
import {
  computeBackupOverdueDays,
  ensureFirstSeenIso,
  estimateStorageCapacity,
  getActiveWorkspaceId,
  getLastBackupIso,
  loadBackupVault,
  loadKoshState,
  loadWorkspaceRegistry,
  LocalBackupSnapshot,
  requestPersistentStorage,
  saveKoshState,
  saveLocalBackupSnapshot,
  saveWorkspaceRegistry,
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
const ManualQuickDrawer = lazy(() =>
  import('./components/guide/ManualQuickDrawer').then((m) => ({ default: m.ManualQuickDrawer }))
);
import { PWAInstallButton } from './components/PWAInstallButton';
import { FabSpeedDial } from './components/FabSpeedDial';
import { ErrorBoundary, Skeleton, SkeletonText } from './components/ui';
import { WorkspaceBanners } from './components/shell/WorkspaceBanners';
import { ShortcutsModal } from './components/shell/ShortcutsModal';

const LANG_STORAGE_KEY = 'kosh_lang';

export default function App() {
  const [state, setState] = useState<KoshLedgerState>(() => createInitialKoshState());
  const [hydrated, setHydrated] = useState(false);
  const [activeNav, setActiveNav] = useState<NavSection>('overview');
  const [navIntent, setNavIntent] = useState<NavigationIntent | null>(null);
  const [guideTopic, setGuideTopic] = useState<GuideTopicId>('start');
  const [showManualDrawer, setShowManualDrawer] = useState(false);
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
  const [activeStaff, setActiveStaff] = useState<UnlockedStaffSession | null>(null);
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
    (): { id: NavSection; label: string; icon: typeof LayoutDashboard }[] => {
      const all: { id: NavSection; label: string; icon: typeof LayoutDashboard }[] = [
        { id: 'overview', label: strings.nav.overview, icon: LayoutDashboard },
        { id: 'pos', label: strings.nav.pos, icon: ShoppingBag },
        { id: 'invoices', label: strings.nav.invoices, icon: FileText },
        { id: 'udharo', label: strings.nav.udharo, icon: Users },
        { id: 'purchases', label: strings.nav.purchases, icon: Receipt },
        { id: 'reports', label: strings.nav.reports, icon: BarChart3 },
        { id: 'compliance', label: strings.nav.compliance, icon: ShieldCheck },
        { id: 'advisor', label: strings.nav.advisor, icon: Workflow },
        { id: 'architecture', label: strings.nav.architecture, icon: BookOpen },
      ];
      return all.filter((item) => canAccessNav(activeStaff?.role, item.id));
    },
    [strings, activeStaff?.role]
  );

  const visibleCreateActions = useMemo(
    () => CREATE_ACTIONS.filter((a) => canAccessNav(activeStaff?.role, a.section)),
    [activeStaff?.role]
  );

  const applyNavigationIntent = useCallback(
    (intent: NavigationIntent) => {
      if (!canAccessNav(activeStaff?.role, intent.section)) {
        setActiveNav('pos');
        setNavIntent(null);
        setNotice(
          tx(
            language,
            'Restricted section for your role. Opened POS billing.',
            'तपाईंको भूमिकाको लागि यो खण्ड सीमित छ। POS बिलिङ खोलियो।'
          )
        );
        return;
      }
      setActiveNav(intent.section);
      setNavIntent(intent);
      if (intent.guideTopic) {
        setGuideTopic(intent.guideTopic);
      }
      if (intent.openNewInvoice) {
        setShowNewInvoiceModal(true);
      }
    },
    [activeStaff?.role, language]
  );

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
    void estimateStorageCapacity().then((cap) => {
      if (!mounted || !cap.supported || cap.level === 'ok') return;
      setStorageWarning((existing) =>
        existing ??
        tx(
          language,
          `Device storage is ${cap.usedPercent}% full. Export an offline JSON backup and prune old snapshots soon.`,
          `यन्त्रको स्टोरेज ${cap.usedPercent}% भरिएको छ। अफलाइन JSON ब्याकअप डाउनलोड गरी पुराना स्न्यापसट हटाउनुहोस्।`
        )
      );
    });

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

  const handleSelectNav = useCallback(
    (section: NavSection) => {
      if (!canAccessNav(activeStaff?.role, section)) {
        setActiveNav('pos');
        setNavIntent(null);
        setMobileMenuOpen(false);
        setNotice(
          tx(
            language,
            'Restricted section for your role.',
            'तपाईंको भूमिकाको लागि यो खण्ड सीमित छ।'
          )
        );
        return;
      }
      setActiveNav(section);
      setNavIntent(null);
      setMobileMenuOpen(false);
    },
    [activeStaff?.role, language]
  );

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
    setShowManualDrawer(true);
  }, []);

  const handleOpenFullManual = useCallback((topic: GuideTopicId = 'start') => {
    setShowManualDrawer(false);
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
    if (isReadOnlyRole(activeStaff?.role)) return;
    setActiveNav('invoices');
    setShowNewInvoiceModal(true);
  }, [activeStaff?.role]);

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
    if (isReadOnlyRole(activeStaff?.role)) {
      showToast(
        tx(
          language,
          'Read-only Auditor access cannot modify accounting books.',
          'अडिटर (हेर्ने मात्र) खाताबाट विवरण परिवर्तन गर्न मिल्दैन।'
        ),
        4000
      );
      return;
    }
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
        state.debitNotes ?? [],
        state.pdcCheques ?? [],
        state.advances ?? []
      ),
    [
      state.parties,
      state.invoices,
      state.creditNotes,
      state.purchases,
      state.udharoSettlements,
      state.debitNotes,
      state.pdcCheques,
      state.advances,
    ]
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

  const requirePermission = (action: RestrictedAction, labelEn?: string, labelNe?: string): boolean => {
    if (canPerformAction(activeStaff?.role, action)) return true;
    const roleText = activeStaff ? getStaffRoleLabel(activeStaff.role, language) : 'Staff';
    showToast(
      tx(
        language,
        `Permission denied for ${roleText}. ${labelEn ?? 'Owner/Accountant PIN required.'}`,
        `${roleText} लाई अनुमति छैन। ${labelNe ?? 'मालिक/लेखापालको पिन चाहिन्छ।'}`
      ),
      4500
    );
    return false;
  };

  const handleSavePinConfig = (config: PinLockConfig) => {
    if (!requirePermission('MANAGE_SECURITY', 'Owner PIN required to update security.', 'सुरक्षा परिवर्तन गर्न मालिकको पिन चाहिन्छ।')) {
      return;
    }
    savePinLockConfig(config);
    setPinConfig(config);
    showToast(tx(language, 'Session PIN lock saved on this device.', 'यन्त्रमा सत्र PIN लक सुरक्षित भयो।'));
  };

  const handleClearPinConfig = () => {
    if (!requirePermission('MANAGE_SECURITY', 'Owner PIN required to disable PIN lock.', 'पिन लक हटाउन मालिकको पिन चाहिन्छ।')) {
      return;
    }
    clearPinLockConfig();
    setPinConfig(null);
    setActiveStaff(null);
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
    if (!requirePermission('DAYBOOK_OVERRIDE', 'Owner PIN required to override a closed daybook.', 'बन्द दिन खाता सच्याउन मालिकको पिन चाहिन्छ।')) {
      return;
    }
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

  const withActiveActor = (base: KoshLedgerState): KoshLedgerState =>
    activeStaff?.name
      ? { ...base, company: { ...base.company, operatorName: activeStaff.name } }
      : base;

  const restoreCompanyOperator = (next: KoshLedgerState, original: KoshLedgerState): KoshLedgerState =>
    activeStaff?.name && next.company.operatorName !== original.company.operatorName
      ? { ...next, company: { ...next.company, operatorName: original.company.operatorName } }
      : next;

  const ledgerActionDeps = {
    state,
    language,
    activeWorkspaceId,
    activeDateAd,
    activeActorName: activeStaff?.name,
    activeStaffRole: activeStaff?.role ?? null,
    isOnline,
    commitState,
    setNotice,
    withActiveActor,
    restoreCompanyOperator,
    runWithDaybookGuard,
  };

  const {
    handleCreateInvoice,
    handleAddSku,
    handleBulkImportSkus,
    handlePostStockAdjustment,
    handleAddGodown,
    handleTransferGodown,
    handleCreateQuotation,
    handleConvertQuotation,
    handleCancelQuotation,
    handleIssueCreditNote,
    handlePrintInvoice,
    handleSyncCbms,
  } = useSalesActions(ledgerActionDeps);

  const {
    handleAddParty,
    handleUpdateParty,
    handleBulkImportParties,
    handleSettleUdharo,
    handleRecordPdc,
    handleDepositPdc,
    handleClearPdc,
    handleBouncePdc,
    handleRecordAdvance,
    handleApplyAdvance,
    handleSaveMerchantQr,
    handleSaveMerchantEmvCo,
    handleRecordBankRecon,
    handleReconcileCashDrawer,
  } = useUdharoPaymentActions(ledgerActionDeps);

  const {
    handleRecordPurchase,
    handleCreatePo,
    handleReceiveGrn,
    handleConvertGrn,
    handleCancelPo,
    handleIssueDebitNote,
    handleDepositTds,
    handleDepositPayrollStatutory,
    handlePostPayroll,
    handleAddFixedAsset,
    handleRunDepreciation,
    handleDisposeFixedAsset,
    handleCreateCustomAccount,
    handlePostManualJournal,
    handleCloseFiscalYear,
    handleApplyTaxRulePack,
    handleTogglePlugin,
  } = usePurchaseComplianceActions(ledgerActionDeps);

  const {
    handleUpdateTerminalId,
    handleUpdateCompany,
    handleStartFreshLedger,
    handleApplyRestoredState,
    handleBackupExported,
    handleDirectExportBackupJson,
    handleVerifyHealth,
    handleResetDemo,
    handleSwitchWorkspace,
    handleCreateWorkspace,
    handleDeleteWorkspace,
    handleCreateRecurring,
    handleToggleRecurring,
    handleDeleteRecurring,
    handlePostRecurring,
    handleUpdateBackupPolicy,
    handleSaveSnapshotNow,
    handleRestoreSnapshot,
    handleConfirmCloseDaybook,
    handleBatchBankRecon,
    handleWriteOffBatch,
    handlePostAllDueRecurring,
    handleSaveOperatorName,
  } = useWorkspaceActions({
    state,
    setState,
    language,
    activeWorkspaceId,
    activeDateAd,
    activeStaffRole: activeStaff?.role ?? null,
    revisionRef,
    commitState,
    showToast,
    requirePermission,
    setActiveWorkspaceIdState,
    setWorkspaces,
    setLastBackupIso,
    setDismissedBackupBanner,
    setConflictBanner,
    setStorageWarning,
    setNotice,
    handleSelectNav,
    refreshVault,
    operatorDraft,
    setEditingOperator,
  });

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
                  <span className="font-mono tabular-nums text-xs font-semibold text-amber-700">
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
                className={`px-2 py-1 text-xs font-medium rounded-xs ${
                  language === 'en' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                EN
              </button>
              <button
                type="button"
                aria-pressed={language === 'ne'}
                onClick={() => handleSetLanguage('ne')}
                className={`px-2 py-1 text-xs font-medium rounded-xs ${
                  language === 'ne' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                ने
              </button>
            </div>

            <button
              type="button"
              onClick={() => setShowShortcutsModal(true)}
              className="inline-flex items-center gap-1 px-2 py-1 text-xs font-medium text-slate-600 hover:text-slate-900 border border-slate-200 rounded bg-white"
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
                placeholder={tx(language, 'Operator / cashier name', 'अपरेटर नाम')}
                aria-label={tx(language, 'Operator or cashier name', 'अपरेटर नाम')}
                className="flex-1 min-w-0 px-2 py-1 text-xs bg-white border border-teal-400 rounded outline-none"
              />
              <button
                type="submit"
                className="px-2 py-1 text-xs font-medium text-white bg-teal-700 rounded hover:bg-teal-800 shrink-0"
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
              className="w-full flex items-center justify-between gap-2 px-2 py-1.5 rounded-md bg-slate-50 border border-slate-200 hover:bg-slate-100 text-xs text-slate-700"
              title={tx(language, 'Switch active cashier / operator stamped on new entries', 'नयाँ प्रविष्टिमा रहने अपरेटर नाम बदल्नुहोस्')}
            >
              <span className="flex items-center gap-1.5 min-w-0">
                <UserCheck className="w-3.5 h-3.5 text-teal-700 shrink-0" aria-hidden="true" />
                <span className="truncate font-medium">
                  {state.company.operatorName || tx(language, 'Set operator', 'अपरेटर राख्नुहोस्')}
                </span>
              </span>
              <span className="text-xs text-teal-700 shrink-0">{tx(language, 'Switch', 'बदल')}</span>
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
            <p className="text-teal-700 text-xs font-medium pl-5">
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
          <aside className="relative w-72 max-w-[85vw] bg-white h-full border-r border-slate-200 flex flex-col z-10">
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
              <div className="flex flex-col gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setMobileMenuOpen(false);
                    setShowWorkspaceModal(true);
                  }}
                  className="min-h-11 w-full inline-flex items-center justify-center gap-2 px-3 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-md hover:bg-slate-50 transition-colors duration-150"
                >
                  <Building2 className="w-3.5 h-3.5 text-teal-700 shrink-0" aria-hidden="true" />
                  <span className="whitespace-nowrap">{tx(language, 'Workspaces', 'कार्यक्षेत्र')}</span>
                </button>
                {(!activeStaff || canPerformAction(activeStaff.role, 'CLOSE_DAYBOOK')) && (
                  <button
                    type="button"
                    onClick={() => {
                      setMobileMenuOpen(false);
                      setShowDaybookModal(true);
                    }}
                    className="min-h-11 w-full inline-flex items-center justify-center gap-2 px-3 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-md hover:bg-slate-50 transition-colors duration-150"
                  >
                    <CalendarCheck2 className="w-3.5 h-3.5 text-teal-700 shrink-0" aria-hidden="true" />
                    <span className="whitespace-nowrap">{tx(language, 'Close Daybook', 'दिन खाता बन्द')}</span>
                  </button>
                )}
              </div>
              <div className="flex items-center justify-between">
                <div className="inline-flex items-center p-0.5 bg-slate-100 border border-slate-200 rounded" role="group" aria-label="Mobile language switcher">
                  <button
                    type="button"
                    aria-pressed={language === 'en'}
                    onClick={() => handleSetLanguage('en')}
                    className={`px-2 py-1 text-xs font-medium rounded-xs ${
                      language === 'en' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600'
                    }`}
                  >
                    EN
                  </button>
                  <button
                    type="button"
                    aria-pressed={language === 'ne'}
                    onClick={() => handleSetLanguage('ne')}
                    className={`px-2 py-1 text-xs font-medium rounded-xs ${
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
                  className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-slate-600 border border-slate-200 rounded"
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
              <kbd className="hidden lg:inline px-1 py-0.5 text-xs font-mono text-slate-500 bg-white border border-slate-200 rounded">
                Ctrl+K
              </kbd>
            </button>
            {(!activeStaff || canPerformAction(activeStaff.role, 'CLOSE_DAYBOOK')) && (
              <button
                type="button"
                onClick={() => setShowDaybookModal(true)}
                className="hidden sm:inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-md hover:bg-slate-50 whitespace-nowrap"
              >
                <CalendarCheck2 className="w-3.5 h-3.5 text-teal-700" aria-hidden="true" />
                {tx(language, 'Close Daybook', 'दिन खाता बन्द')}
              </button>
            )}
            {pinConfig?.enabled && (
              <div className="inline-flex items-center gap-1.5">
                {activeStaff && (
                  <span
                    className="hidden md:inline-flex items-center gap-1 px-2 py-1 text-xs font-medium text-teal-900 bg-teal-50 border border-teal-200 rounded-md whitespace-nowrap"
                    title={`${activeStaff.name} (${getStaffRoleLabel(activeStaff.role, language)})`}
                  >
                    <UserCheck className="w-3.5 h-3.5 text-teal-700" aria-hidden="true" />
                    <span>{activeStaff.name}</span>
                    <span className="text-teal-700">· {getStaffRoleLabel(activeStaff.role, language)}</span>
                  </span>
                )}
                <button
                  type="button"
                  onClick={() => {
                    setActiveStaff(null);
                    setIsLocked(true);
                  }}
                  aria-label={tx(language, 'Lock workspace with PIN', 'PIN द्वारा लक गर्नुहोस्')}
                  title={tx(language, 'Lock workspace', 'लक गर्नुहोस्')}
                  className="inline-flex items-center justify-center w-9 h-9 text-slate-600 bg-white border border-slate-200 rounded-md hover:bg-slate-50 hover:text-slate-900"
                >
                  <Lock className="w-4 h-4" aria-hidden="true" />
                </button>
              </div>
            )}
            <PWAInstallButton language={language} />
          </div>
        </header>

        <WorkspaceBanners
          language={language}
          isOnline={isOnline}
          offlineBannerText={strings.status.offlineBanner}
          backupStatus={backupStatus}
          dismissedBackupBanner={dismissedBackupBanner}
          onExportBackupJson={handleDirectExportBackupJson}
          onDismissBackupBanner={() => setDismissedBackupBanner(true)}
          conflictBanner={conflictBanner}
          onReloadLatest={() => {
            void handleReloadLatestWorkspace();
          }}
          storageWarning={storageWarning}
          notice={notice}
          showGuideReturn={Boolean(navIntent?.fromGuide && activeNav !== 'architecture')}
          backToEncyclopediaLabel={strings.actions.backToEncyclopedia}
          onBackToGuide={() => handleOpenGuide(guideTopic)}
          onDismissGuideReturn={() => setNavIntent(null)}
        />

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
              backupStatus={backupStatus}
              onExportBackup={handleDirectExportBackupJson}
              onVerifyHealth={handleVerifyHealth}
            />
            </ErrorBoundary>
          )}

          {activeNav === 'pos' && (
            <ErrorBoundary sectionLabel="Inventory & POS">
            <InventoryPosView
              state={state}
              language={language}
              activeStaffRole={activeStaff?.role ?? null}
              activeOperatorName={activeStaff?.name ?? state.company.operatorName}
              requestedSubTab={subTabProp}
              focusTarget={focusProp}
              onOpenGuide={handleOpenGuide}
              onPostPosInvoice={handleCreateInvoice}
              onAddSku={handleAddSku}
              onBulkImportSkus={handleBulkImportSkus}
              onPostStockAdjustment={handlePostStockAdjustment}
              onWriteOffBatch={handleWriteOffBatch}
              onPrefillPurchase={handlePrefillPurchase}
              onAddGodown={handleAddGodown}
              onTransferGodown={handleTransferGodown}
            />
            </ErrorBoundary>
          )}

          {activeNav === 'invoices' && (
            <ErrorBoundary sectionLabel="Invoices">
            <InvoicesView
              state={state}
              language={language}
              activeStaffRole={activeStaff?.role ?? null}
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
              onRecordPdc={handleRecordPdc}
              onDepositPdc={handleDepositPdc}
              onClearPdc={handleClearPdc}
              onBouncePdc={handleBouncePdc}
              onRecordAdvance={handleRecordAdvance}
              onApplyAdvance={handleApplyAdvance}
              onSaveMerchantQr={handleSaveMerchantQr}
              onSaveMerchantEmvCo={handleSaveMerchantEmvCo}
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
              onCreatePo={handleCreatePo}
              onReceiveGrn={handleReceiveGrn}
              onConvertGrn={handleConvertGrn}
              onCancelPo={handleCancelPo}
              onApplyTaxRulePack={handleApplyTaxRulePack}
              activeStaffRole={activeStaff?.role ?? null}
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
              workspaceId={activeWorkspaceId}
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
              onTogglePlugin={handleTogglePlugin}
              pinConfig={pinConfig}
              activeStaffRole={activeStaff?.role ?? null}
              onSavePinConfig={handleSavePinConfig}
              onClearPinConfig={handleClearPinConfig}
              onLockNow={() => {
                setActiveStaff(null);
                setIsLocked(true);
              }}
            />
            </ErrorBoundary>
          )}

          {activeNav === 'advisor' && (
            <ErrorBoundary sectionLabel="Automation Hub">
            <TaxAdvisorView
              state={state}
              language={language}
              requestedSubTab={subTabProp}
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

      {!mobileMenuOpen && !isReadOnlyRole(activeStaff?.role) && (
        <FabSpeedDial actions={visibleCreateActions} language={language} onSelect={handleQuickAction} />
      )}

      <ShortcutsModal
        open={showShortcutsModal}
        onClose={() => setShowShortcutsModal(false)}
        titleLabel={strings.actions.shortcuts}
        language={language}
        shortcuts={KEYBOARD_SHORTCUTS}
      />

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
            onUnlock={(updated, user) => {
              savePinLockConfig(updated);
              setPinConfig(updated);
              setActiveStaff(user);
              setIsLocked(false);
              if (user.role === 'CASHIER') {
                setActiveNav('pos');
                setNavIntent(null);
              }
            }}
            onUpdateConfig={(updated) => {
              savePinLockConfig(updated);
              setPinConfig(updated);
            }}
          />
        )}
        {showManualDrawer && (
          <ManualQuickDrawer
            open={showManualDrawer}
            topic={guideTopic}
            language={language}
            onClose={() => setShowManualDrawer(false)}
            onOpenFullManual={handleOpenFullManual}
            onFollowShortLink={handleFollowShortLink}
          />
        )}
      </Suspense>
    </div>
  );
}
