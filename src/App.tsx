import { useCallback, useEffect, useMemo, useRef, useState, lazy, Suspense } from 'react';
import { LayoutDashboard, ShoppingBag, FileText, Users, Receipt, BarChart3, ShieldCheck, Workflow, Truck, Puzzle } from 'lucide-react';
import {
  findClosedDaybookConflict,
  getDueRecurringTemplates,
  recordDaybookOverrideAudit,
} from './core/automationEngine';
import {
  formatBsDisplay,
  getTodayAdIso,
  resolveActiveDateAd,
  resolveActiveDateBs,
} from './core/bikramSambat';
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
import { createEmptyKoshState, isLedgerUnregistered } from './core/emptyLedger';
import {
  canAccessNav,
  canPerformAction,
  clearPinLockConfig,
  getEffectiveRoleHomeNav,
  getStaffRoleLabel,
  isReadOnlyRole,
  loadPinLockConfig,
  PinLockConfig,
  RestrictedAction,
  savePinLockConfig,
} from './core/security';
import { CREATE_ACTIONS, KEYBOARD_SHORTCUTS } from './core/appConfig';
import { getFilingDeadlines } from './core/shareTemplates';
import { buildHelpSetupChecks } from './core/setupChecks';
import type { UnlockedStaffSession } from './components/PinLockScreen';
import { useSalesActions } from './hooks/useSalesActions';
import { useUdharoPaymentActions } from './hooks/useUdharoPaymentActions';
import { usePurchaseComplianceActions } from './hooks/usePurchaseComplianceActions';
import { useVerticalOpsActions } from './hooks/useVerticalOpsActions';
import { useWorkspaceActions } from './hooks/useWorkspaceActions';
import { useOfflineOutbox } from './hooks/useOfflineOutbox';
import { useOnlineStatus } from './hooks/useOnlineStatus';
import { useTheme } from './hooks/useTheme';
import { useAutoLock } from './hooks/useAutoLock';
import { useGlobalShortcuts } from './hooks/useGlobalShortcuts';
import { useServiceWorkerUpdate } from './hooks/useServiceWorkerUpdate';
import { useSecurityOnboardingActions } from './hooks/useSecurityOnboardingActions';
import { useBillSummaryLinkParam } from './hooks/useBillSummaryLinkParam';
import { DaybookClosingRecord, KoshLedgerState, Language } from './core/types';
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
  clearWorkspaceAtRestKey,
  saveLocalBackupSnapshot,
  saveWorkspaceRegistry,
  subscribeToStateUpdates,
  upsertWorkspaceMeta,
  WorkspaceMeta,
} from './storage/koshStore';
import { ErrorBoundary, Skeleton } from './components/ui';
import { WorkspaceBanners } from './components/shell/WorkspaceBanners';
import { WorkspaceModals } from './components/shell/WorkspaceModals';
import { NavigationRail } from './components/shell/NavigationRail';
import { MobileBottomNav } from './components/shell/MobileBottomNav';
import { MobileNavDrawer } from './components/shell/MobileNavDrawer';
import { ShellHeader } from './components/shell/ShellHeader';
import { MainViewRouter } from './components/shell/MainViewRouter';
import {
  canSwitchLensFreely,
  getLensMobilePrimaryIds,
  LENS_STORAGE_KEY,
  partitionNavByLens,
  resolveEffectiveLens,
  WORKSPACE_LENS_CONFIGS,
  type WorkspaceLensSetting,
} from './core/workspaceLens';

const PinLockScreen = lazy(() => import('./components/PinLockScreen').then((m) => ({ default: m.PinLockScreen })));
const OnboardingWizard = lazy(() => import('./components/onboarding/OnboardingWizard').then((m) => ({ default: m.OnboardingWizard })));
const OfflineOutboxDrawer = lazy(() => import('./components/shell/OfflineOutboxDrawer').then((m) => ({ default: m.OfflineOutboxDrawer })));
const DailySalesSummaryModal = lazy(() => import('./components/overview/DailySalesSummaryModal').then((m) => ({ default: m.DailySalesSummaryModal })));
const BillSummaryModal = lazy(() => import('./components/invoices/BillSummaryModal').then((m) => ({ default: m.BillSummaryModal })));

const LANG_STORAGE_KEY = 'kosh_lang';
const SIDEBAR_COLLAPSED_KEY = 'kosh_sidebar_collapsed';

export default function App() {
  const [state, setState] = useState<KoshLedgerState>(() => createEmptyKoshState());
  const [hydrated, setHydrated] = useState(false);
  const [activeNav, setActiveNav] = useState<NavSection>('overview');
  const [navIntent, setNavIntent] = useState<NavigationIntent | null>(null);
  const [guideTopic, setGuideTopic] = useState<GuideTopicId>('start');
  const [showManualDrawer, setShowManualDrawer] = useState(false);
  const [showHelpDrawer, setShowHelpDrawer] = useState(false);
  const [activeWorkspaceId, setActiveWorkspaceIdState] = useState<string>(() =>
    getActiveWorkspaceId()
  );
  const [workspaces, setWorkspaces] = useState<WorkspaceMeta[]>(() => loadWorkspaceRegistry());
  const [snapshots, setSnapshots] = useState<LocalBackupSnapshot[]>([]);
  const [showNewInvoiceModal, setShowNewInvoiceModal] = useState(false);
  const [showShortcutsModal, setShowShortcutsModal] = useState(false);
  const [showWorkspaceModal, setShowWorkspaceModal] = useState(false);
  const [showDaybookModal, setShowDaybookModal] = useState(false);
  const [showDailySummaryModal, setShowDailySummaryModal] = useState(false);
  const [showCommandPalette, setShowCommandPalette] = useState(false);
  const [showOutboxModal, setShowOutboxModal] = useState(false);
  const { billSummaryToken, clearBillSummaryToken } = useBillSummaryLinkParam();
  const syncCbmsRef = useRef<(() => Promise<void>) | null>(null);
  const [prefillPurchase, setPrefillPurchase] = useState<{
    itemId: string;
    qty: number;
    supplierId?: string;
    estimatedUnitCost?: number;
    nonce: number;
  } | null>(null);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [sidebarCollapsed, setSidebarCollapsed] = useState<boolean>(() => {
    try {
      return window.localStorage.getItem(SIDEBAR_COLLAPSED_KEY) === 'true';
    } catch {
      return false;
    }
  });
  const [lensSetting, setLensSetting] = useState<WorkspaceLensSetting>(() => {
    try {
      const saved = window.localStorage.getItem(LENS_STORAGE_KEY);
      if (saved === 'SHOP' || saved === 'ACCOUNTANT' || saved === 'OWNER' || saved === 'AUTO') {
        return saved;
      }
    } catch {
      // ignore storage errors
    }
    return 'AUTO';
  });
  const [notice, setNotice] = useState<string | null>(null);
  const [storageWarning, setStorageWarning] = useState<string | null>(null);
  const [conflictBanner, setConflictBanner] = useState<string | null>(null);
  const [pinConfig, setPinConfig] = useState<PinLockConfig | null>(() => loadPinLockConfig(activeWorkspaceId));
  const [isLocked, setIsLocked] = useState<boolean>(() => Boolean(loadPinLockConfig(activeWorkspaceId)?.enabled));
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
  const mainRef = useRef<HTMLElement>(null);
  const revisionRef = useRef<number>(0);
  const atRestLockedRef = useRef<boolean>(false);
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
  const outbox = useOfflineOutbox({
    workspaceId: activeWorkspaceId,
    isOnline,
    onSyncTrigger: async () => {
      if (syncCbmsRef.current) await syncCbmsRef.current();
    },
  });
  const { themeMode, setThemeMode } = useTheme();
  const { updateAvailable, applyUpdate, dismissUpdate } = useServiceWorkerUpdate();

  useEffect(() => {
    document.documentElement.lang = language;
  }, [language]);

  const strings = KOSH_I18N[language];
  const backupStatus = useMemo(
    () => computeBackupOverdueDays(lastBackupIso ?? state.company.lastBackupExportIso ?? null, new Date().toISOString(), firstSeenIso),
    [lastBackupIso, state.company.lastBackupExportIso, firstSeenIso]
  );

  const roleMatrix = pinConfig?.roleMatrix;
  const canAccessSettings = !activeStaff || activeStaff.role === 'OWNER';

  const navItems = useMemo(
    (): { id: NavSection; label: string; icon: typeof LayoutDashboard }[] => {
      const all: { id: NavSection; label: string; icon: typeof LayoutDashboard }[] = [
        { id: 'overview', label: strings.nav.overview, icon: LayoutDashboard },
        { id: 'pos', label: strings.nav.pos, icon: ShoppingBag },
        { id: 'invoices', label: strings.nav.invoices, icon: FileText },
        { id: 'gates', label: strings.nav.gates, icon: Truck },
        { id: 'udharo', label: strings.nav.udharo, icon: Users },
        { id: 'purchases', label: strings.nav.purchases, icon: Receipt },
        { id: 'reports', label: strings.nav.reports, icon: BarChart3 },
        { id: 'compliance', label: strings.nav.compliance, icon: ShieldCheck },
        { id: 'advisor', label: strings.nav.advisor, icon: Workflow },
        { id: 'operations', label: strings.nav.operations, icon: Puzzle },
      ];
      return all.filter((item) => canAccessNav(activeStaff?.role, item.id, roleMatrix));
    },
    [strings, activeStaff?.role, roleMatrix]
  );

  const effectiveLens = useMemo(
    () => resolveEffectiveLens(lensSetting, activeStaff?.role),
    [lensSetting, activeStaff?.role]
  );

  const lensNav = useMemo(
    () => partitionNavByLens(navItems, effectiveLens, activeStaff?.role, roleMatrix),
    [navItems, effectiveLens, activeStaff?.role, roleMatrix]
  );

  const mobilePrimaryIds = useMemo(
    () => getLensMobilePrimaryIds(effectiveLens, activeStaff?.role, roleMatrix),
    [effectiveLens, activeStaff?.role, roleMatrix]
  );

  const handleSelectLens = useCallback(
    (nextLens: WorkspaceLensSetting) => {
      setLensSetting(nextLens);
      try {
        window.localStorage.setItem(LENS_STORAGE_KEY, nextLens);
      } catch {
        // ignore storage errors
      }
      const resolved = resolveEffectiveLens(nextLens, activeStaff?.role);
      const targetNav = WORKSPACE_LENS_CONFIGS[resolved].defaultNav;
      if (canAccessNav(activeStaff?.role, targetNav, roleMatrix)) {
        setActiveNav(targetNav);
        setNavIntent(null);
      }
    },
    [activeStaff?.role, roleMatrix]
  );

  const visibleCreateActions = useMemo(
    () => CREATE_ACTIONS.filter((a) => canAccessNav(activeStaff?.role, a.section, roleMatrix)),
    [activeStaff?.role, roleMatrix]
  );

  const applyNavigationIntent = useCallback(
    (intent: NavigationIntent) => {
      const legacyMap: Record<string, string> = {
        company: 'business',
        studio: 'print',
        plugs: 'system',
        backup: 'sync',
      };
      const resolvedIntent: NavigationIntent =
        intent.section === 'compliance' && intent.subTab && legacyMap[intent.subTab]
          ? { ...intent, section: 'settings', subTab: legacyMap[intent.subTab] }
          : intent;

      if (!canAccessNav(activeStaff?.role, resolvedIntent.section, roleMatrix)) {
        const homeNav = getEffectiveRoleHomeNav(activeStaff?.role, roleMatrix) as NavSection;
        setActiveNav(homeNav);
        setNavIntent(null);
        mainRef.current?.scrollTo({ top: 0, behavior: 'auto' });
        setNotice(
          tx(language, 'Restricted section for your role.', 'तपाईंको भूमिकाको लागि यो खण्ड सीमित छ।')
        );
        return;
      }
      setActiveNav(resolvedIntent.section);
      setNavIntent(resolvedIntent);
      if (!resolvedIntent.focusId) {
        mainRef.current?.scrollTo({ top: 0, behavior: 'auto' });
      }
      if (resolvedIntent.guideTopic) setGuideTopic(resolvedIntent.guideTopic);
      if (resolvedIntent.openNewInvoice) setShowNewInvoiceModal(true);
    },
    [activeStaff?.role, roleMatrix, language]
  );

  useEffect(() => {
    const wsPin = loadPinLockConfig(activeWorkspaceId);
    setPinConfig(wsPin);
    setActiveStaff(null);
    setIsLocked(Boolean(wsPin?.enabled));
  }, [activeWorkspaceId]);

  useEffect(() => {
    let mounted = true;
    loadKoshState(activeWorkspaceId).then((loaded) => {
      if (mounted) {
        const { __recovered, __revision, __atRestLocked, ...ledger } = loaded;
        void __recovered;
        atRestLockedRef.current = Boolean(__atRestLocked);
        revisionRef.current = typeof __revision === 'number' ? __revision : 0;
        setState(ledger);
        setConflictBanner(null);
        if (!isLedgerUnregistered(ledger)) {
          const registry = upsertWorkspaceMeta(loadWorkspaceRegistry(), activeWorkspaceId, ledger);
          saveWorkspaceRegistry(registry);
          setWorkspaces(registry);
        }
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
          const { __recovered, __revision, __atRestLocked, ...ledger } = fresh;
          void __recovered;
          atRestLockedRef.current = Boolean(__atRestLocked);
          revisionRef.current = typeof __revision === 'number' ? __revision : revisionRef.current;
          setState(ledger);
          setConflictBanner(null);
        }
      });
    });

    const initialHashIntent = parseKoshHash(window.location.hash);
    if (initialHashIntent) applyNavigationIntent(initialHashIntent);

    const onHashChange = () => {
      const parsed = parseKoshHash(window.location.hash);
      if (parsed) applyNavigationIntent(parsed);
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
        if (el) el.scrollIntoView({ behavior: 'smooth', block: 'center' });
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

  const handleToggleSidebar = useCallback(() => {
    setSidebarCollapsed((prev) => {
      const next = !prev;
      try {
        window.localStorage.setItem(SIDEBAR_COLLAPSED_KEY, String(next));
      } catch {
        // ignore storage quota errors
      }
      return next;
    });
  }, []);

  const handleSelectNav = useCallback(
    (section: NavSection) => {
      if (!canAccessNav(activeStaff?.role, section, roleMatrix)) {
        const homeNav = getEffectiveRoleHomeNav(activeStaff?.role, roleMatrix) as NavSection;
        setActiveNav(homeNav);
        setNavIntent(null);
        setMobileMenuOpen(false);
        mainRef.current?.scrollTo({ top: 0, behavior: 'auto' });
        setNotice(
          tx(language, 'Restricted section for your role.', 'तपाईंको भूमिकाको लागि यो खण्ड सीमित छ।')
        );
        return;
      }
      setActiveNav(section);
      setNavIntent(null);
      setMobileMenuOpen(false);
      mainRef.current?.scrollTo({ top: 0, behavior: 'auto' });
    },
    [activeStaff?.role, roleMatrix, language]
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

  const handleEscapeTopLayer = useCallback(() => {
    if (showCommandPalette) {
      setShowCommandPalette(false);
      return true;
    }
    if (showHelpDrawer) {
      setShowHelpDrawer(false);
      return true;
    }
    if (showManualDrawer) {
      setShowManualDrawer(false);
      return true;
    }
    if (showShortcutsModal) {
      setShowShortcutsModal(false);
      return true;
    }
    if (showDailySummaryModal) {
      setShowDailySummaryModal(false);
      return true;
    }
    if (showNewInvoiceModal) {
      setShowNewInvoiceModal(false);
      return true;
    }
    if (mobileMenuOpen) {
      setMobileMenuOpen(false);
      return true;
    }
    return false;
  }, [mobileMenuOpen, showCommandPalette, showDailySummaryModal, showHelpDrawer, showManualDrawer, showNewInvoiceModal, showShortcutsModal]);

  const handleToggleCommandPalette = useCallback(() => setShowCommandPalette((curr) => !curr), []);
  const handleToggleShortcuts = useCallback(() => setShowShortcutsModal((curr) => !curr), []);
  const handleOpenDailySummary = useCallback(() => setShowDailySummaryModal(true), []);

  useGlobalShortcuts({
    onToggleCommandPalette: handleToggleCommandPalette,
    onToggleShortcuts: handleToggleShortcuts,
    onOpenNewInvoice: handleOpenNewInvoice,
    onOpenDailySummary: handleOpenDailySummary,
    onSelectNav: handleSelectNav,
    onEscapeTopLayer: handleEscapeTopLayer,
  });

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

  const handlePersistResult = useCallback(
    (res: { ok: boolean; conflict?: boolean; revision?: number; error?: string }, refreshMeta = false) => {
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
        setStorageWarning(
          res.error ||
            tx(
              language,
              'IndexedDB could not save your latest change. Export an emergency backup JSON immediately before closing this tab.',
              'तपाईंको पछिल्लो परिवर्तन सुरक्षित गर्न सकिएन। यो ट्याब बन्द गर्नुअघि तुरुन्त ब्याकअप JSON निर्यात गर्नुहोस्।'
            )
        );
        return;
      }
      if (typeof res.revision === 'number') revisionRef.current = res.revision;
      if (refreshMeta) {
        setConflictBanner(null);
        setStorageWarning(null);
        setWorkspaces(loadWorkspaceRegistry());
      }
    },
    [language]
  );

  const commitState = (next: KoshLedgerState, toastMsg?: string, options?: { force?: boolean }) => {
    if (isReadOnlyRole(activeStaff?.role)) {
      showToast(
        tx(language, 'Read-only Auditor access cannot modify accounting books.', 'अडिटर (हेर्ने मात्र) खाताबाट विवरण परिवर्तन गर्न मिल्दैन।'),
        4000
      );
      return;
    }
    setState(next);
    void saveKoshState(
      next,
      activeWorkspaceId,
      options?.force ? { force: true } : { expectedRevision: revisionRef.current }
    ).then((res) => handlePersistResult(res, true));

    const policy = next.autoBackupPolicy;
    if (policy && policy.schedule !== 'MANUAL') {
      const todayKey = getTodayAdIso();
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

    if (toastMsg) showToast(toastMsg);
  };

  const activeDateAd = resolveActiveDateAd(state.company.activeDateAd);
  const todayBs = useMemo(
    () => formatBsDisplay(resolveActiveDateBs(activeDateAd), language),
    [activeDateAd, language]
  );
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
  const useBulkWorker = state.journalEntries.length > 250 || state.auditLogs.length > 250;
  const syncTb = useMemo(
    () => (useBulkWorker ? null : computeTrialBalance(state.accounts, state.journalEntries)),
    [useBulkWorker, state.accounts, state.journalEntries]
  );
  const syncAudit = useMemo(
    () => (useBulkWorker ? null : verifyAuditChain(state.auditLogs)),
    [useBulkWorker, state.auditLogs]
  );
  const [workerIntegrity, setWorkerIntegrity] = useState<{
    trialBalance: ReturnType<typeof computeTrialBalance>;
    auditCheck: ReturnType<typeof verifyAuditChain>;
  } | null>(null);
  useEffect(() => {
    if (!useBulkWorker) return;
    let cancelled = false;
    void import('./core/ledgerWorkerClient').then(({ runIntegrityCheckInWorker }) =>
      runIntegrityCheckInWorker(state.accounts, state.journalEntries, state.auditLogs).then(
        (snap) => {
          if (!cancelled) setWorkerIntegrity(snap);
        }
      )
    );
    return () => {
      cancelled = true;
    };
  }, [useBulkWorker, state.accounts, state.journalEntries, state.auditLogs]);

  const tb = syncTb ?? workerIntegrity?.trialBalance ?? {
    rows: [],
    totalDebit: 0,
    totalCredit: 0,
    isBalanced: true,
    difference: 0,
  };
  const auditCheck = syncAudit ?? workerIntegrity?.auditCheck ?? {
    valid: true,
    checkedCount: 0,
  };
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
  const overdueFilingCount = useMemo(
    () => getFilingDeadlines(state, activeDateAd).filter((d) => d.status === 'OVERDUE').length,
    [state, activeDateAd]
  );

  const lockWorkspace = useCallback(() => {
    clearWorkspaceAtRestKey(activeWorkspaceId);
    setActiveStaff(null);
    setIsLocked(true);
  }, [activeWorkspaceId]);

  useAutoLock({ pinConfig, isLocked, onLock: lockWorkspace });

  const requirePermission = (action: RestrictedAction, labelEn?: string, labelNe?: string): boolean => {
    if (canPerformAction(activeStaff?.role, action, roleMatrix)) return true;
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

  const securityOnboarding = useSecurityOnboardingActions({
    state,
    setState,
    language,
    activeWorkspaceId,
    pinConfig,
    setPinConfig,
    setIsLocked,
    activeStaff,
    setActiveStaff,
    setWorkspaces,
    setSnapshots,
    setActiveNav,
    setNavIntent,
    revisionRef,
    showToast,
    requirePermission,
    handlePersistResult,
  });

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
    if (
      !requirePermission(
        'DAYBOOK_OVERRIDE',
        'Owner PIN required to override a closed daybook.',
        'बन्द दिन खाता सच्याउन मालिकको पिन चाहिन्छ।'
      )
    ) {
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
    roleMatrix,
    isOnline,
    commitState,
    setNotice,
    withActiveActor,
    restoreCompanyOperator,
    runWithDaybookGuard,
  };

  const sales = useSalesActions(ledgerActionDeps);
  syncCbmsRef.current = sales.handleSyncCbms;
  const udharo = useUdharoPaymentActions(ledgerActionDeps);
  const purchases = usePurchaseComplianceActions(ledgerActionDeps);
  const verticalOps = useVerticalOpsActions(ledgerActionDeps);
  const workspace = useWorkspaceActions({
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
    onAfterReset: () => {
      clearPinLockConfig(activeWorkspaceId);
      setPinConfig(null);
      setActiveStaff(null);
      setIsLocked(false);
      setActiveNav('overview');
      setNavIntent(null);
    },
  });

  const helpSetupChecks = useMemo(
    () =>
      buildHelpSetupChecks({
        panVatNo: state.company.panVatNo,
        pinEnabled: Boolean(pinConfig?.enabled),
        recoveryConfigured: Boolean(pinConfig?.recoveryHash),
        neverExported: backupStatus.neverExported,
        backupOverdue: backupStatus.isOverdue,
        daysSinceBackup: backupStatus.daysSinceBackup,
        trialBalanceBalanced: tb.isBalanced,
        auditValid: auditCheck.valid,
        pendingCbmsCount,
      }),
    [
      state.company.panVatNo,
      pinConfig?.enabled,
      pinConfig?.recoveryHash,
      backupStatus.neverExported,
      backupStatus.isOverdue,
      backupStatus.daysSinceBackup,
      tb.isBalanced,
      auditCheck.valid,
      pendingCbmsCount,
    ]
  );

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

  const handlePrefillConsumed = useCallback(() => setPrefillPurchase(null), []);

  const activeTitle =
    activeNav === 'settings'
      ? strings.nav.settings
      : activeNav === 'architecture'
        ? strings.nav.architecture
        : (navItems.find((n) => n.id === activeNav)?.label ?? strings.nav.overview);
  const subTabProp = navIntent && navIntent.section === activeNav ? navIntent.subTab : undefined;
  const focusProp = navIntent && navIntent.section === activeNav ? navIntent.focusId : undefined;
  const needsOnboarding = hydrated && isLedgerUnregistered(state);

  if (!hydrated) {
    return (
      <div
        className="h-dvh w-full bg-slate-50 dark:bg-slate-950 flex items-center justify-center p-6"
        data-hydrated="false"
      >
        <div className="w-full max-w-md space-y-3">
          <Skeleton className="h-10 w-40 mx-auto" />
          <Skeleton className="h-48 w-full" />
        </div>
      </div>
    );
  }

  if (needsOnboarding) {
    return (
      <div data-hydrated="true" data-onboarding="true">
        <Suspense
          fallback={
            <div className="min-h-screen bg-slate-50 dark:bg-slate-950 flex items-center justify-center p-6">
              <div className="w-full max-w-md space-y-3">
                <Skeleton className="h-10 w-48" />
                <Skeleton className="h-64 w-full" />
              </div>
            </div>
          }
        >
          <ErrorBoundary sectionLabel="Business Registration">
            <OnboardingWizard
              language={language}
              onSetLanguage={handleSetLanguage}
              onComplete={securityOnboarding.handleCompleteOnboarding}
              onRestoreBackup={securityOnboarding.handleRestoreFromOnboarding}
            />
          </ErrorBoundary>
        </Suspense>
      </div>
    );
  }

  if (isLocked && pinConfig?.enabled) {
    return (
      <div data-hydrated="true" data-locked="true">
        <Suspense
          fallback={
            <div className="min-h-screen bg-slate-100 dark:bg-slate-950 flex items-center justify-center p-6">
              <Skeleton className="h-64 w-full max-w-md" />
            </div>
          }
        >
          <PinLockScreen
            config={pinConfig}
            companyName={state.company.legalName}
            language={language}
            onUnlock={(updated, user) => {
              savePinLockConfig(updated, activeWorkspaceId);
              setPinConfig(updated);
              setActiveStaff(user);
              setIsLocked(false);
              const finishUnlock = () => {
                securityOnboarding.appendSecurityAudit(
                  'SESSION_UNLOCKED',
                  `Session unlocked by ${user.name} (${user.role})`,
                  user.name,
                  { userId: user.id, staffName: user.name, role: user.role }
                );
              };
              if (atRestLockedRef.current) {
                void loadKoshState(activeWorkspaceId).then((reloaded) => {
                  const { __recovered, __revision, __atRestLocked, ...ledger } = reloaded;
                  void __recovered;
                  atRestLockedRef.current = Boolean(__atRestLocked);
                  revisionRef.current = typeof __revision === 'number' ? __revision : 0;
                  setState(ledger);
                  setConflictBanner(null);
                  if (!__atRestLocked) finishUnlock();
                });
              } else {
                finishUnlock();
              }
              const homeNav = getEffectiveRoleHomeNav(user.role, updated.roleMatrix) as NavSection;
              setActiveNav(homeNav);
              setNavIntent(null);
            }}
            onUpdateConfig={(updated) => {
              savePinLockConfig(updated, activeWorkspaceId);
              setPinConfig(updated);
            }}
          />
        </Suspense>
      </div>
    );
  }

  return (
    <div
      className="h-dvh w-full overflow-hidden flex bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100 print:h-auto print:overflow-visible"
      data-hydrated={hydrated ? 'true' : 'false'}
    >
      <NavigationRail
        brand={strings.brand}
        language={language}
        navItems={lensNav.primary}
        secondaryNavItems={lensNav.secondary}
        activeNav={activeNav}
        dueRecurringCount={dueRecurringCount}
        collapsed={sidebarCollapsed}
        effectiveLens={effectiveLens}
        lensSetting={lensSetting}
        canSwitchLens={canSwitchLensFreely(activeStaff?.role)}
        onSelectLens={handleSelectLens}
        onToggleCollapse={handleToggleSidebar}
        onSelectNav={handleSelectNav}
        onOpenSettings={() => handleSelectNav('settings')}
        onOpenHelp={() => setShowHelpDrawer(true)}
        canAccessSettings={canAccessSettings}
        settingsLabel={strings.nav.settings}
        helpLabel={strings.nav.help}
        onSetLanguage={handleSetLanguage}
        companyLegalName={state.company.legalName}
        companyBranchName={state.company.branchName}
        panVatNo={state.company.panVatNo}
        fiscalYear={state.company.fiscalYear}
        workspaceCount={workspaces.length}
        onOpenWorkspaceModal={() => setShowWorkspaceModal(true)}
      />

      <MobileNavDrawer
        open={mobileMenuOpen}
        brand={strings.brand}
        language={language}
        navItems={navItems}
        activeNav={activeNav}
        dueRecurringCount={dueRecurringCount}
        canCloseDaybook={!activeStaff || canPerformAction(activeStaff.role, 'CLOSE_DAYBOOK', roleMatrix)}
        canAccessSettings={canAccessSettings}
        settingsLabel={strings.nav.settings}
        helpLabel={strings.nav.help}
        onClose={() => setMobileMenuOpen(false)}
        onSelectNav={handleSelectNav}
        onOpenSettings={() => handleSelectNav('settings')}
        onOpenHelp={() => {
          setMobileMenuOpen(false);
          setShowHelpDrawer(true);
        }}
        onOpenWorkspaces={() => setShowWorkspaceModal(true)}
        onOpenDaybook={() => setShowDaybookModal(true)}
        onSetLanguage={handleSetLanguage}
      />

      <div className="flex-1 flex flex-col min-w-0 min-h-0">
        <ShellHeader
          brand={strings.brand}
          activeTitle={activeTitle}
          language={language}
          todayBs={todayBs}
          fiscalYear={state.company.fiscalYear}
          themeMode={themeMode}
          activeStaffId={activeStaff?.id ?? null}
          activeStaffName={activeStaff?.name ?? state.company.operatorName}
          activeStaffRole={activeStaff?.role ?? null}
          companyName={state.company.legalName}
          pinConfig={pinConfig}
          canAccessSettings={canAccessSettings}
          outboxCount={outbox.summary.totalActive}
          pendingCbmsCount={pendingCbmsCount}
          trialBalanceBalanced={tb.isBalanced}
          auditValid={auditCheck.valid}
          overdueFilingCount={overdueFilingCount}
          onOpenInvoicesStatus={() =>
            applyNavigationIntent({ section: 'invoices', nonce: Date.now() })
          }
          onOpenComplianceStatus={() =>
            applyNavigationIntent({
              section: !tb.isBalanced || !auditCheck.valid ? 'reports' : 'compliance',
              subTab: !tb.isBalanced ? 'trial' : !auditCheck.valid ? 'audit' : undefined,
              nonce: Date.now(),
            })
          }
          onOpenCommandPalette={() => setShowCommandPalette(true)}
          onOpenOutbox={() => setShowOutboxModal(true)}
          onSetLanguage={handleSetLanguage}
          onToggleTheme={() => setThemeMode(themeMode === 'dark' ? 'light' : 'dark')}
          onOpenWorkspaces={() => setShowWorkspaceModal(true)}
          onOpenProfileSettings={() =>
            applyNavigationIntent({ section: 'settings', subTab: 'profile', nonce: Date.now() })
          }
          onLockNow={lockWorkspace}
          onSavePinConfig={(next) => {
            savePinLockConfig(next, activeWorkspaceId);
            setPinConfig(next);
          }}
          onAuditStaffEvent={securityOnboarding.handleAuditStaffEvent}
        />

        <WorkspaceBanners
          language={language}
          isOnline={isOnline}
          offlineBannerText={strings.status.offlineBanner}
          backupStatus={backupStatus}
          dismissedBackupBanner={dismissedBackupBanner}
          onExportBackupJson={workspace.handleDirectExportBackupJson}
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
          updateAvailable={updateAvailable}
          onApplyUpdate={applyUpdate}
          onDismissUpdate={dismissUpdate}
        />

        <main
          ref={mainRef}
          className="flex-1 overflow-y-auto overscroll-y-contain print:overflow-visible p-4 pb-20 md:pb-8 sm:p-6 lg:p-8"
        >
          <div className="max-w-[1280px] w-full mx-auto">
            <MainViewRouter
              activeNav={activeNav}
              state={state}
              strings={strings}
              language={language}
              activeWorkspaceId={activeWorkspaceId}
              workspaceCount={workspaces.length}
              themeMode={themeMode}
              subTabProp={subTabProp}
              focusProp={focusProp}
              guideTopic={guideTopic}
              summary={summary}
              partyBalances={partyBalances}
              trialBalanceBalanced={tb.isBalanced}
              auditValid={auditCheck.valid}
              pendingCbmsCount={pendingCbmsCount}
              dueRecurringCount={dueRecurringCount}
              activeStaff={activeStaff}
              pinConfig={pinConfig}
              roleMatrix={roleMatrix}
              canAccessSettings={canAccessSettings}
              visibleCreateActions={visibleCreateActions}
              backupStatus={backupStatus}
              lastBackupIso={lastBackupIso}
              snapshots={snapshots}
              showNewInvoiceModal={showNewInvoiceModal}
              showCommandPalette={showCommandPalette}
              prefillPurchase={prefillPurchase}
              sales={sales}
              udharo={udharo}
              purchases={purchases}
              verticalOps={verticalOps}
              workspace={workspace}
              onSelectNav={handleSelectNav}
              onApplyNavigationIntent={applyNavigationIntent}
              onOpenNewInvoice={handleOpenNewInvoice}
              onOpenNewInvoiceModal={() => setShowNewInvoiceModal(true)}
              onCloseNewInvoiceModal={() => setShowNewInvoiceModal(false)}
              onOpenDailySummary={handleOpenDailySummary}
              onCloseCommandPalette={() => setShowCommandPalette(false)}
              onOpenHelpDrawer={() => setShowHelpDrawer(true)}
              onOpenDaybookModal={() => setShowDaybookModal(true)}
              onOpenWorkspaceModal={() => setShowWorkspaceModal(true)}
              onOpenGuide={handleOpenGuide}
              onFollowShortLink={handleFollowShortLink}
              onQuickAction={handleQuickAction}
              onPrefillPurchase={handlePrefillPurchase}
              onPrefillConsumed={handlePrefillConsumed}
              onSetLanguage={handleSetLanguage}
              onSetThemeMode={setThemeMode}
              onSavePinConfig={securityOnboarding.handleSavePinConfig}
              onClearPinConfig={securityOnboarding.handleClearPinConfig}
              onChangeOwnPin={securityOnboarding.handleChangeOwnPin}
              onAuditStaffEvent={securityOnboarding.handleAuditStaffEvent}
              onLockWorkspace={lockWorkspace}
              onEnqueueOutbox={outbox.enqueue}
              onFactoryWipe={securityOnboarding.handleFactoryWipe}
            />
          </div>
        </main>

        <MobileBottomNav
          language={language}
          navItems={navItems}
          primaryIds={mobilePrimaryIds}
          activeNav={activeNav}
          onSelectNav={handleSelectNav}
          onOpenMore={() => setMobileMenuOpen(true)}
        />
      </div>

      <WorkspaceModals
        language={language}
        state={state}
        shortcuts={KEYBOARD_SHORTCUTS}
        shortcutsTitleLabel={strings.actions.shortcuts}
        activeNav={activeNav}
        activeStaffRole={activeStaff?.role ?? null}
        helpSetupChecks={helpSetupChecks}
        showShortcutsModal={showShortcutsModal}
        onCloseShortcuts={() => setShowShortcutsModal(false)}
        showWorkspaceModal={showWorkspaceModal}
        onCloseWorkspace={() => setShowWorkspaceModal(false)}
        activeWorkspaceId={activeWorkspaceId}
        workspaces={workspaces}
        onSwitchWorkspace={workspace.handleSwitchWorkspace}
        onCreateWorkspace={(input) => {
          void workspace.handleCreateWorkspace(input);
        }}
        onDeleteWorkspace={(id) => {
          void workspace.handleDeleteWorkspace(id);
        }}
        showDaybookModal={showDaybookModal}
        onCloseDaybook={() => setShowDaybookModal(false)}
        onConfirmCloseDaybook={(input) => {
          void workspace.handleConfirmCloseDaybook(input);
        }}
        pendingOverride={pendingOverride}
        onCloseOverride={() => setPendingOverride(null)}
        onConfirmOverride={handleConfirmDaybookOverride}
        showManualDrawer={showManualDrawer}
        guideTopic={guideTopic}
        onCloseManual={() => setShowManualDrawer(false)}
        onOpenFullManual={handleOpenFullManual}
        onFollowShortLink={handleFollowShortLink}
        showHelpDrawer={showHelpDrawer}
        onCloseHelp={() => setShowHelpDrawer(false)}
        onOpenChapter={handleOpenGuide}
      />

      {showOutboxModal && (
        <Suspense fallback={null}>
          <OfflineOutboxDrawer
            open={showOutboxModal}
            onClose={() => setShowOutboxModal(false)}
            language={language}
            isOnline={isOnline}
            queue={outbox.queue}
            flushing={outbox.flushing}
            canManage={!activeStaff || !isReadOnlyRole(activeStaff.role)}
            onFlushAll={() => {
              void outbox.flush();
            }}
            onRetryItem={outbox.retryItem}
            onDiscardItem={outbox.discardItem}
            onClearSent={outbox.clearSent}
          />
        </Suspense>
      )}
      {showDailySummaryModal && (
        <Suspense fallback={null}>
          <DailySalesSummaryModal open={showDailySummaryModal} onClose={() => setShowDailySummaryModal(false)} state={state} dateAd={activeDateAd} operatorName={activeStaff?.name ?? state.company.operatorName} language={language} />
        </Suspense>
      )}
      {billSummaryToken && (
        <Suspense fallback={null}>
          <BillSummaryModal token={billSummaryToken} onClose={clearBillSummaryToken} language={language} />
        </Suspense>
      )}
    </div>
  );
}
