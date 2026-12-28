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
  Lock,
  Search,
  Truck,
} from 'lucide-react';
import {
  findClosedDaybookConflict,
  getDueRecurringTemplates,
  recordDaybookOverrideAudit,
} from './core/automationEngine';
import {
  adToBs,
  formatBsDisplay,
  formatFiscalYear,
  getTodayAdIso,
  resolveActiveDateAd,
  resolveActiveDateBs,
} from './core/bikramSambat';
import { computeFinancialSummary, computePartyBalances, computeTrialBalance } from './core/doubleEntry';
import { KOSH_I18N, tx } from './core/i18n';
import { verifyAuditChain, appendAuditLog, createFreshBusinessLedger } from './core/irdEngine';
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
  attachRecoveryKey,
  canAccessNav,
  canPerformAction,
  changeOwnPin,
  clearPinLockConfig,
  createPinLockConfig,
  getEffectiveRoleHomeNav,
  getStaffRoleLabel,
  isReadOnlyRole,
  loadPinLockConfig,
  PinLockConfig,
  RestrictedAction,
  savePinLockConfig,
  upsertStaffPinUser,
} from './core/security';
import { factoryWipeDevice } from './storage/deviceReset';
import { CREATE_ACTIONS, KEYBOARD_SHORTCUTS } from './core/appConfig';
import type { UnlockedStaffSession } from './components/PinLockScreen';
import type { OnboardingCompleteInput } from './components/onboarding/OnboardingWizard';
import { useSalesActions } from './hooks/useSalesActions';
import { useUdharoPaymentActions } from './hooks/useUdharoPaymentActions';
import { usePurchaseComplianceActions } from './hooks/usePurchaseComplianceActions';
import { useWorkspaceActions } from './hooks/useWorkspaceActions';
import { useOfflineOutbox } from './hooks/useOfflineOutbox';
import {
  AuditAction,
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
import { useTheme } from './hooks/useTheme';
import { useAutoLock } from './hooks/useAutoLock';
import { useGlobalShortcuts } from './hooks/useGlobalShortcuts';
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
const AccountSettingsView = lazy(() =>
  import('./components/settings/AccountSettingsView').then((m) => ({ default: m.AccountSettingsView }))
);
const ArchitectureView = lazy(() =>
  import('./components/ArchitectureView').then((m) => ({ default: m.ArchitectureView }))
);
const PinLockScreen = lazy(() =>
  import('./components/PinLockScreen').then((m) => ({ default: m.PinLockScreen }))
);
const CommandPalette = lazy(() =>
  import('./components/CommandPalette').then((m) => ({ default: m.CommandPalette }))
);
const OnboardingWizard = lazy(() =>
  import('./components/onboarding/OnboardingWizard').then((m) => ({ default: m.OnboardingWizard }))
);
const GatesDispatchView = lazy(() =>
  import('./components/gates/GatesDispatchView').then((m) => ({ default: m.GatesDispatchView }))
);
const OfflineOutboxDrawer = lazy(() =>
  import('./components/shell/OfflineOutboxDrawer').then((m) => ({ default: m.OfflineOutboxDrawer }))
);
import { PWAInstallButton } from './components/PWAInstallButton';
import { ErrorBoundary, Skeleton, SkeletonText } from './components/ui';
import { WorkspaceBanners } from './components/shell/WorkspaceBanners';
import { WorkspaceModals } from './components/shell/WorkspaceModals';
import { NavigationRail } from './components/shell/NavigationRail';
import { MobileBottomNav } from './components/shell/MobileBottomNav';
import { MobileNavDrawer } from './components/shell/MobileNavDrawer';
import { ProfileMenuPopover } from './components/shell/ProfileMenuPopover';
import {
  canSwitchLensFreely,
  getLensMobilePrimaryIds,
  LENS_STORAGE_KEY,
  partitionNavByLens,
  resolveEffectiveLens,
  WORKSPACE_LENS_CONFIGS,
  type WorkspaceLensSetting,
} from './core/workspaceLens';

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
  const [showCommandPalette, setShowCommandPalette] = useState(false);
  const [showOutboxModal, setShowOutboxModal] = useState(false);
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
  const [updateAvailable, setUpdateAvailable] = useState(false);
  const applyUpdateRef = useRef<(() => void) | null>(null);
  const mainRef = useRef<HTMLElement>(null);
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
  const outbox = useOfflineOutbox({
    workspaceId: activeWorkspaceId,
    isOnline,
    onSyncTrigger: async () => {
      if (syncCbmsRef.current) await syncCbmsRef.current();
    },
  });
  const { themeMode, setThemeMode } = useTheme();

  useEffect(() => {
    document.documentElement.lang = language;
  }, [language]);

  useEffect(() => {
    const onPreloadError = (event: Event) => {
      event.preventDefault();
      applyUpdateRef.current = () => window.location.reload();
      setUpdateAvailable(true);
    };
    window.addEventListener('vite:preloadError', onPreloadError);

    let active = true;
    let onControllerChange: (() => void) | null = null;
    if (import.meta.env.PROD && 'serviceWorker' in navigator) {
      const promptWithWaiting = (waiting: ServiceWorker) => {
        if (!active) return;
        applyUpdateRef.current = () => {
          if (!onControllerChange) {
            onControllerChange = () => window.location.reload();
            navigator.serviceWorker.addEventListener('controllerchange', onControllerChange, { once: true });
          }
          waiting.postMessage({ type: 'SKIP_WAITING' });
        };
        setUpdateAvailable(true);
      };

      navigator.serviceWorker
        .register(`${import.meta.env.BASE_URL}sw.js`)
        .then((reg) => {
          if (!active) return;
          if (reg.waiting && navigator.serviceWorker.controller) {
            promptWithWaiting(reg.waiting);
          }
          reg.addEventListener('updatefound', () => {
            const installing = reg.installing;
            if (!installing) return;
            installing.addEventListener('statechange', () => {
              if (installing.state === 'installed' && navigator.serviceWorker.controller) {
                promptWithWaiting(installing);
              }
            });
          });
        })
        .catch(() => {
          // ignore SW registration failure in restricted environments
        });
    }

    return () => {
      active = false;
      window.removeEventListener('vite:preloadError', onPreloadError);
      if (onControllerChange) {
        navigator.serviceWorker.removeEventListener('controllerchange', onControllerChange);
      }
    };
  }, []);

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
      // Gracefully redirect legacy compliance sub-tabs into Account & Settings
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
          tx(
            language,
            'Restricted section for your role.',
            'तपाईंको भूमिकाको लागि यो खण्ड सीमित छ।'
          )
        );
        return;
      }
      setActiveNav(resolvedIntent.section);
      setNavIntent(resolvedIntent);
      if (!resolvedIntent.focusId) {
        mainRef.current?.scrollTo({ top: 0, behavior: 'auto' });
      }
      if (resolvedIntent.guideTopic) {
        setGuideTopic(resolvedIntent.guideTopic);
      }
      if (resolvedIntent.openNewInvoice) {
        setShowNewInvoiceModal(true);
      }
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
        const { __recovered, __revision, ...ledger } = loaded;
        void __recovered;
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
    if (showNewInvoiceModal) {
      setShowNewInvoiceModal(false);
      return true;
    }
    if (mobileMenuOpen) {
      setMobileMenuOpen(false);
      return true;
    }
    return false;
  }, [
    mobileMenuOpen,
    showCommandPalette,
    showHelpDrawer,
    showManualDrawer,
    showNewInvoiceModal,
    showShortcutsModal,
  ]);

  const handleToggleCommandPalette = useCallback(() => {
    setShowCommandPalette((curr) => !curr);
  }, []);

  const handleToggleShortcuts = useCallback(() => {
    setShowShortcutsModal((curr) => !curr);
  }, []);

  useGlobalShortcuts({
    onToggleCommandPalette: handleToggleCommandPalette,
    onToggleShortcuts: handleToggleShortcuts,
    onOpenNewInvoice: handleOpenNewInvoice,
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

    if (toastMsg) {
      showToast(toastMsg);
    }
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

  const lockWorkspace = useCallback(() => {
    setActiveStaff(null);
    setIsLocked(true);
  }, []);

  // Idle timeout & optional tab-hide auto-lock when Session PIN lock is enabled
  useAutoLock({
    pinConfig,
    isLocked,
    onLock: lockWorkspace,
  });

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

  const handleSavePinConfig = (config: PinLockConfig) => {
    if (!requirePermission('MANAGE_SECURITY', 'Owner PIN required to update security.', 'सुरक्षा परिवर्तन गर्न मालिकको पिन चाहिन्छ।')) {
      return;
    }
    savePinLockConfig(config, activeWorkspaceId);
    setPinConfig(config);
    showToast(tx(language, 'Session PIN lock saved on this device.', 'यन्त्रमा सत्र PIN लक सुरक्षित भयो।'));
  };

  const handleClearPinConfig = () => {
    if (!requirePermission('MANAGE_SECURITY', 'Owner PIN required to disable PIN lock.', 'पिन लक हटाउन मालिकको पिन चाहिन्छ।')) {
      return;
    }
    clearPinLockConfig(activeWorkspaceId);
    setPinConfig(null);
    setActiveStaff(null);
    setIsLocked(false);
    showToast(tx(language, 'Session PIN lock disabled.', 'सत्र PIN लक हटाइयो।'));
  };

  const appendSecurityAudit = useCallback(
    (
      action: AuditAction,
      summary: string,
      actorName: string,
      meta?: Record<string, unknown>
    ) => {
      setState((prev) => {
        if (isLedgerUnregistered(prev)) return prev;
        const dateAd = resolveActiveDateAd(prev.company.activeDateAd);
        const dateBs = adToBs(dateAd).formatted;
        const next: KoshLedgerState = {
          ...prev,
          auditLogs: appendAuditLog(prev.auditLogs, {
            timestampIso: new Date().toISOString(),
            dateBs,
            action,
            entityType: 'SYSTEM',
            entityRef: prev.company.panVatNo,
            actor: actorName,
            summary,
            payloadSnapshot: JSON.stringify(meta ?? {}),
          }),
        };
        void saveKoshState(next, activeWorkspaceId, { expectedRevision: revisionRef.current }).then((res) =>
          handlePersistResult(res, false)
        );
        return next;
      });
    },
    [activeWorkspaceId, handlePersistResult]
  );

  const handleAuditStaffEvent = useCallback(
    (action: AuditAction, summary: string, meta?: Record<string, unknown>) => {
      appendSecurityAudit(
        action,
        summary,
        activeStaff?.name || state.company.operatorName || 'Owner',
        meta
      );
    },
    [activeStaff?.name, appendSecurityAudit, state.company.operatorName]
  );

  const handleChangeOwnPin = async (
    currentPin: string,
    newPin: string
  ): Promise<{ ok: boolean; error?: string }> => {
    if (!pinConfig || !activeStaff) {
      return { ok: false, error: tx(language, 'No active PIN session.', 'सक्रिय पिन सत्र छैन।') };
    }
    try {
      const updated = await changeOwnPin(pinConfig, activeStaff.id, currentPin, newPin);
      savePinLockConfig(updated, activeWorkspaceId);
      setPinConfig(updated);
      appendSecurityAudit(
        'STAFF_PIN_CHANGED',
        `${activeStaff.name} (${activeStaff.role}) changed their own PIN`,
        activeStaff.name,
        { userId: activeStaff.id, staffName: activeStaff.name, role: activeStaff.role, selfChange: true }
      );
      showToast(tx(language, 'Your PIN has been updated.', 'तपाईंको पिन अपडेट भयो।'));
      return { ok: true };
    } catch (err) {
      return {
        ok: false,
        error: err instanceof Error ? err.message : tx(language, 'Could not change PIN.', 'पिन बदल्न सकिएन।'),
      };
    }
  };

  const handleCompleteOnboarding = async (input: OnboardingCompleteInput) => {
    const freshBase = createFreshBusinessLedger({
      legalName: input.legalName,
      tradeName: input.tradeName,
      panVatNo: input.panVatNo,
      address: input.address,
      phone: input.phone,
      operatorName: input.ownerName,
      activeDateAd: input.activeDateAd,
      openingCash: input.openingCash,
      openingBank: input.openingBank,
      taxSlabScheme: input.taxSlabScheme,
      isVatRegistered: input.isVatRegistered,
      businessMode: input.businessMode,
    });
    const dateBs = adToBs(input.activeDateAd).formatted;
    const fresh: KoshLedgerState = {
      ...freshBase,
      auditLogs: appendAuditLog(freshBase.auditLogs, {
        timestampIso: new Date().toISOString(),
        dateBs,
        action: 'ONBOARDING_COMPLETED',
        entityType: 'COMPANY',
        entityRef: input.panVatNo,
        actor: input.ownerName,
        summary: `Registered business ${input.legalName} with owner ${input.ownerName} and ${input.initialStaff.length} staff account(s)`,
        payloadSnapshot: JSON.stringify({
          panVatNo: input.panVatNo,
          isVatRegistered: input.isVatRegistered,
          businessMode: input.businessMode,
          ownerName: input.ownerName,
          staffCount: input.initialStaff.length,
        }),
      }),
    };

    let nextPin = await createPinLockConfig(
      input.ownerPin,
      input.autoLockMinutes,
      input.ownerName,
      input.lockOnHide
    );
    for (const member of input.initialStaff) {
      nextPin = await upsertStaffPinUser(nextPin, {
        name: member.name,
        role: member.role,
        pin: member.pin,
      });
    }

    if (input.recoveryKey) {
      nextPin = await attachRecoveryKey(nextPin, input.recoveryKey);
    }

    savePinLockConfig(nextPin, activeWorkspaceId);
    setPinConfig(nextPin);
    const saved = await saveKoshState(fresh, activeWorkspaceId, { force: true });
    revisionRef.current = typeof saved.revision === 'number' ? saved.revision : 1;
    const registry = upsertWorkspaceMeta(loadWorkspaceRegistry(), activeWorkspaceId, fresh);
    saveWorkspaceRegistry(registry);
    setWorkspaces(registry);
    setState(fresh);
    setActiveStaff({ id: 'owner_primary', name: input.ownerName, role: 'OWNER' });
    setIsLocked(false);
    setActiveNav('overview');
    setNavIntent(null);
    showToast(
      tx(
        language,
        `Welcome to Kosh, ${input.ownerName}! ${input.legalName} is ready.`,
        `कोषमा स्वागत छ, ${input.ownerName}! ${input.legalName} तयार भयो।`
      ),
      4500
    );
  };

  const handleRestoreFromOnboarding = (restored: KoshLedgerState) => {
    void saveKoshState(restored, activeWorkspaceId, { force: true }).then((res) => {
      revisionRef.current = typeof res.revision === 'number' ? res.revision : 1;
      const registry = upsertWorkspaceMeta(loadWorkspaceRegistry(), activeWorkspaceId, restored);
      saveWorkspaceRegistry(registry);
      setWorkspaces(registry);
      setState(restored);
      setActiveNav('overview');
      showToast(
        tx(
          language,
          `Restored verified ledger for ${restored.company.legalName}.`,
          `${restored.company.legalName} को ब्याकअप पुनर्स्थापित भयो।`
        ),
        4500
      );
    });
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
    roleMatrix,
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
    handleIssueChallan,
    handleIssueChallanFromInvoice,
    handleUpdateChallanStatus,
    handleIssueGatePass,
    handleUpdateGatePassStatus,
    handleLogVehicleEntry,
    handleMarkVehicleExit,
    handleUpdateChallanVcts,
    handleConvertChallanToInvoice,
    handleCreateQuotation,
    handleConvertQuotation,
    handleCancelQuotation,
    handleIssueCreditNote,
    handlePrintInvoice,
    handleSyncCbms,
  } = useSalesActions(ledgerActionDeps);
  syncCbmsRef.current = handleSyncCbms;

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
    handleRecordCrmFollowUp,
    handleResolveCrmFollowUp,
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
    handleSaveCustomBankParser,
    handleRemoveCustomBankParser,
    handleInstallSignedPack,
    handleRemoveSignedPack,
    handlePinPublisherKey,
    handleRevokePublisherKey,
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
    onAfterReset: () => {
      clearPinLockConfig(activeWorkspaceId);
      setPinConfig(null);
      setActiveStaff(null);
      setIsLocked(false);
      setActiveNav('overview');
      setNavIntent(null);
    },
  });

  const handleFactoryWipe = async () => {
    if (!requirePermission('START_FRESH', 'Owner PIN required to wipe this device.', 'यन्त्र वाइप गर्न मालिकको पिन चाहिन्छ।')) {
      return;
    }
    await factoryWipeDevice();
    revisionRef.current = 0;
    setWorkspaces([]);
    setSnapshots([]);
    setPinConfig(null);
    setActiveStaff(null);
    setIsLocked(false);
    setActiveNav('overview');
    setNavIntent(null);
    setState(createEmptyKoshState());
    showToast(
      tx(
        language,
        'Device wiped cleanly. Register your business to begin again.',
        'यन्त्र सफा भयो। पुन: सुरु गर्न व्यवसाय दर्ता गर्नुहोस्।'
      ),
      4500
    );
  };

  const helpSetupChecks = useMemo(
    () => [
      {
        id: 'pan',
        labelEn: '9-digit PAN/VAT configured',
        labelNe: '९ अंकको PAN/VAT दर्ता',
        ok: /^\d{9}$/.test(state.company.panVatNo),
        slug: 'setup-company' as ShortLinkSlug,
      },
      {
        id: 'pin',
        labelEn: 'Session PIN lock enabled',
        labelNe: 'सत्र पिन लक सक्रिय',
        ok: Boolean(pinConfig?.enabled),
        slug: 'security-pin' as ShortLinkSlug,
      },
      {
        id: 'recovery',
        labelEn: 'Owner Recovery Key configured',
        labelNe: 'मालिक रिकभरी की सुरक्षित',
        ok: Boolean(pinConfig?.recoveryHash),
        slug: 'security-pin' as ShortLinkSlug,
      },
      {
        id: 'backup',
        labelEn: 'Recent offline backup',
        labelNe: 'हालको अफलाइन ब्याकअप',
        ok: !backupStatus.neverExported && !backupStatus.isOverdue,
        detailEn: backupStatus.neverExported ? 'No backup exported yet' : `${backupStatus.daysSinceBackup}d ago`,
        detailNe: backupStatus.neverExported ? 'ब्याकअप लिइएको छैन' : `${backupStatus.daysSinceBackup} दिनअघि`,
        slug: 'backup-restore' as ShortLinkSlug,
      },
      {
        id: 'tb',
        labelEn: 'Trial balance balanced',
        labelNe: 'सन्तुलन परीक्षण मिलेको',
        ok: tb.isBalanced,
        slug: 'khata-reports' as ShortLinkSlug,
      },
      {
        id: 'audit',
        labelEn: 'SHA-256 audit chain intact',
        labelNe: 'SHA-256 अडिट चेन शुद्ध',
        ok: auditCheck.valid,
        slug: 'khata-reports' as ShortLinkSlug,
      },
      {
        id: 'cbms',
        labelEn: 'CBMS queue synced',
        labelNe: 'CBMS कतार सिङ्क भएको',
        ok: pendingCbmsCount === 0,
        detailEn: pendingCbmsCount > 0 ? `${pendingCbmsCount} pending` : undefined,
        detailNe: pendingCbmsCount > 0 ? `${pendingCbmsCount} बाँकी` : undefined,
        slug: 'maskebari' as ShortLinkSlug,
      },
    ],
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

  const handlePrefillConsumed = useCallback(() => {
    setPrefillPurchase(null);
  }, []);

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
              onComplete={handleCompleteOnboarding}
              onRestoreBackup={handleRestoreFromOnboarding}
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
              appendSecurityAudit(
                'SESSION_UNLOCKED',
                `Session unlocked by ${user.name} (${user.role})`,
                user.name,
                { userId: user.id, staffName: user.name, role: user.role }
              );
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

      {/* Main Content Shell */}
      <div className="flex-1 flex flex-col min-w-0 min-h-0">
        <header className="h-14 pt-safe shrink-0 bg-white dark:bg-slate-900 border-b border-slate-200 dark:border-slate-800 px-3 sm:px-6 flex items-center justify-between gap-4 no-print">
          <div className="flex items-center gap-2.5 min-w-0">
            <img
              src={`${import.meta.env.BASE_URL}icon.svg`}
              alt={strings.brand}
              className="w-6 h-6 rounded sm:hidden shrink-0"
              referrerPolicy="no-referrer"
            />
            <div className="flex items-center gap-2 text-sm min-w-0">
              <span className="text-slate-400 dark:text-slate-500 hidden sm:inline whitespace-nowrap">{strings.brand}</span>
              <span className="text-slate-300 dark:text-slate-700 hidden sm:inline" aria-hidden="true">/</span>
              <h1 className="font-semibold text-slate-950 dark:text-slate-50 truncate whitespace-nowrap">{activeTitle}</h1>
            </div>
          </div>

          <div className="flex items-center gap-2 sm:gap-3 shrink-0">
            <span className="hidden md:inline text-xs text-slate-500 dark:text-slate-400 whitespace-nowrap font-mono tabular-nums">
              {todayBs} · {tx(language, 'FY', 'आ.व.')} {formatFiscalYear(state.company.fiscalYear, language)}
            </span>
            <button
              type="button"
              onClick={() => setShowCommandPalette(true)}
              aria-label={tx(language, 'Open quick search (Ctrl+K)', 'छिटो खोज खोल्नुहोस् (Ctrl+K)')}
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-slate-600 dark:text-slate-300 bg-slate-50 dark:bg-slate-800/80 border border-slate-200 dark:border-slate-700 rounded-md hover:bg-slate-100 dark:hover:bg-slate-800 hover:text-slate-950 dark:hover:text-slate-50 whitespace-nowrap transition-colors duration-(--duration-fast)"
            >
              <Search className="w-3.5 h-3.5 text-slate-500 dark:text-slate-400" aria-hidden="true" />
              <span className="hidden sm:inline">{tx(language, 'Search', 'खोज')}</span>
              <kbd className="hidden lg:inline px-1 py-0.5 text-xs font-mono text-slate-500 dark:text-slate-400 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded">
                Ctrl+K
              </kbd>
            </button>
            <div className="inline-flex items-center gap-1.5">
              <ProfileMenuPopover
                language={language}
                theme={themeMode === 'dark' ? 'dark' : 'light'}
                activeStaffId={activeStaff?.id ?? null}
                activeStaffName={activeStaff?.name ?? state.company.operatorName}
                activeStaffRole={activeStaff?.role ?? null}
                companyName={state.company.legalName}
                pinConfig={pinConfig}
                canAccessSettings={canAccessSettings}
                outboxCount={outbox.summary.totalActive}
                onOpenOutbox={() => setShowOutboxModal(true)}
                onSetLanguage={handleSetLanguage}
                onToggleTheme={() => setThemeMode(themeMode === 'dark' ? 'light' : 'dark')}
                onOpenWorkspaces={() => setShowWorkspaceModal(true)}
                onOpenSettings={() => applyNavigationIntent({ section: 'settings', subTab: 'profile', nonce: Date.now() })}
                onLockNow={lockWorkspace}
                onSavePinConfig={(next) => {
                  savePinLockConfig(next, activeWorkspaceId);
                  setPinConfig(next);
                }}
                onAuditStaffEvent={handleAuditStaffEvent}
              />
              {pinConfig?.enabled && (
                <button
                  type="button"
                  onClick={lockWorkspace}
                  aria-label={tx(language, 'Lock workspace with PIN', 'PIN द्वारा लक गर्नुहोस्')}
                  title={tx(language, 'Lock workspace', 'लक गर्नुहोस्')}
                  className="inline-flex items-center justify-center w-9 h-9 text-slate-600 dark:text-slate-300 border border-slate-200 dark:border-slate-700 rounded-md hover:bg-slate-50 dark:hover:bg-slate-800 hover:text-slate-900 dark:hover:text-slate-100 transition-colors duration-(--duration-fast)"
                >
                  <Lock className="w-4 h-4" aria-hidden="true" />
                </button>
              )}
            </div>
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
          updateAvailable={updateAvailable}
          onApplyUpdate={() => {
            if (applyUpdateRef.current) applyUpdateRef.current();
            else window.location.reload();
          }}
          onDismissUpdate={() => setUpdateAvailable(false)}
        />

        <main
          ref={mainRef}
          className="flex-1 overflow-y-auto overscroll-y-contain print:overflow-visible p-4 pb-8 sm:p-6 lg:p-8"
        >
          <div className="max-w-[1280px] w-full mx-auto">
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
          <div key={activeNav} className="kosh-view-enter">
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
              activeStaff={activeStaff}
              pinLockEnabled={Boolean(pinConfig?.enabled)}
              onNavigate={(section, subTab) =>
                subTab
                  ? applyNavigationIntent({ section, subTab, nonce: Date.now() })
                  : handleSelectNav(section)
              }
              onOpenNewInvoice={handleOpenNewInvoice}
              onSyncCbms={handleSyncCbms}
              onOpenAuditReport={() =>
                applyNavigationIntent({ section: 'reports', subTab: 'audit', nonce: Date.now() })
              }
              onPostAllDueRecurring={handlePostAllDueRecurring}
              onOpenGuide={handleOpenGuide}
              onFollowShortLink={handleFollowShortLink}
              createActions={visibleCreateActions}
              onQuickAction={handleQuickAction}
              backupStatus={backupStatus}
              onExportBackup={handleDirectExportBackupJson}
              onVerifyHealth={handleVerifyHealth}
              onOpenDaybookClose={() => setShowDaybookModal(true)}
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
              onIssueTransferChallan={(input) => {
                const item = state.inventory.find((i) => i.id === input.itemId);
                const dest = (state.godowns ?? []).find((g) => g.id === input.toGodownId);
                if (!item) return undefined;
                return handleIssueChallan({
                  dateAd: resolveActiveDateAd(state.company.activeDateAd),
                  purpose: 'STOCK_TRANSFER',
                  partyName: dest ? dest.name : input.toGodownId,
                  partyAddress: dest?.location,
                  partyPhone: dest?.phone,
                  fromGodownId: input.fromGodownId,
                  toGodownId: input.toGodownId,
                  ...(input.note ? { deliveryInfo: { deliveryNote: input.note } } : {}),
                  lines: [
                    {
                      itemId: item.id,
                      itemCode: item.sku,
                      description: item.name,
                      unit: item.unit,
                      quantity: input.qty,
                      estimatedValue: Number((input.qty * item.weightedAvgCost).toFixed(2)),
                    },
                  ],
                });
              }}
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
              onIssueChallan={handleIssueChallan}
              onIssueChallanFromInvoice={handleIssueChallanFromInvoice}
              onUpdateChallanStatus={handleUpdateChallanStatus}
              onIssueGatePass={handleIssueGatePass}
              onUpdateGatePassStatus={handleUpdateGatePassStatus}
            />
            </ErrorBoundary>
          )}

          {activeNav === 'gates' && (
            <ErrorBoundary sectionLabel="Gates & Dispatch">
            <GatesDispatchView
              state={state}
              language={language}
              activeStaffRole={activeStaff?.role ?? null}
              roleMatrix={roleMatrix}
              onLogVehicleEntry={handleLogVehicleEntry}
              onMarkVehicleExit={handleMarkVehicleExit}
              onIssueGatePass={handleIssueGatePass}
              onUpdateGatePassStatus={handleUpdateGatePassStatus}
              onIssueChallan={handleIssueChallan}
              onUpdateChallanStatus={handleUpdateChallanStatus}
              onUpdateChallanVcts={handleUpdateChallanVcts}
              onConvertChallanToInvoice={handleConvertChallanToInvoice}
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
              onRecordCrmFollowUp={handleRecordCrmFollowUp}
              onResolveCrmFollowUp={handleResolveCrmFollowUp}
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
              activeOperatorName={activeStaff?.name ?? state.company.operatorName}
              activeStaffRoleLabel={getStaffRoleLabel(activeStaff?.role ?? 'OWNER', language)}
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
              activeStaffRole={activeStaff?.role ?? null}
              onOpenGuide={handleOpenGuide}
              onOpenSettingsTab={(tab) =>
                applyNavigationIntent({ section: 'settings', subTab: tab, nonce: Date.now() })
              }
              onNavigate={(section, subTab) =>
                applyNavigationIntent({ section, subTab, nonce: Date.now() })
              }
              onSyncCbms={handleSyncCbms}
            />
            </ErrorBoundary>
          )}

          {activeNav === 'settings' && canAccessSettings && (
            <ErrorBoundary sectionLabel="Account & Settings">
            <AccountSettingsView
              state={state}
              workspaceId={activeWorkspaceId}
              workspaceCount={workspaces.length}
              language={language}
              themeMode={themeMode}
              requestedSubTab={subTabProp}
              focusTarget={focusProp}
              lastBackupIso={lastBackupIso ?? state.company.lastBackupExportIso ?? null}
              snapshotCount={snapshots.length}
              pinConfig={pinConfig}
              activeStaffId={activeStaff?.id ?? null}
              activeStaffName={activeStaff?.name ?? null}
              activeStaffRole={activeStaff?.role ?? null}
              onSetLanguage={handleSetLanguage}
              onSetThemeMode={setThemeMode}
              onSaveOperatorName={handleSaveOperatorName}
              onOpenWorkspaceModal={() => setShowWorkspaceModal(true)}
              onUpdateCompany={handleUpdateCompany}
              onUpdateTerminalId={handleUpdateTerminalId}
              onStartFreshLedger={handleStartFreshLedger}
              onSavePinConfig={handleSavePinConfig}
              onClearPinConfig={handleClearPinConfig}
              onChangeOwnPin={handleChangeOwnPin}
              onAuditStaffEvent={handleAuditStaffEvent}
              onLockNow={lockWorkspace}
              onBackupExported={handleBackupExported}
              onApplyRestoredState={handleApplyRestoredState}
              onSaveSnapshotNow={() => {
                void handleSaveSnapshotNow();
              }}
              onTogglePlugin={handleTogglePlugin}
              onSaveCustomBankParser={handleSaveCustomBankParser}
              onRemoveCustomBankParser={handleRemoveCustomBankParser}
              onInstallSignedPack={handleInstallSignedPack}
              onRemoveSignedPack={handleRemoveSignedPack}
              onPinPublisherKey={handlePinPublisherKey}
              onRevokePublisherKey={handleRevokePublisherKey}
              onOpenAuditReport={() =>
                applyNavigationIntent({ section: 'reports', subTab: 'audit', nonce: Date.now() })
              }
              onEnqueueOutbox={outbox.enqueue}
              onExportBackup={handleDirectExportBackupJson}
              onResetDemo={() => {
                void handleResetDemo();
              }}
              onFactoryWipe={() => {
                void handleFactoryWipe();
              }}
            />
            </ErrorBoundary>
          )}

          {activeNav === 'advisor' && canAccessNav(activeStaff?.role, 'advisor', roleMatrix) && (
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
            <ErrorBoundary sectionLabel="Architecture & Guide">
            <ArchitectureView
              state={state}
              summary={summary}
              language={language}
              initialTopic={guideTopic}
              onFollowShortLink={handleFollowShortLink}
            />
            </ErrorBoundary>
          )}
          </div>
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
            onOpenHelp={() => setShowHelpDrawer(true)}
          />
        )}
          </Suspense>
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
        onSwitchWorkspace={handleSwitchWorkspace}
        onCreateWorkspace={(input) => {
          void handleCreateWorkspace(input);
        }}
        onDeleteWorkspace={(id) => {
          void handleDeleteWorkspace(id);
        }}
        showDaybookModal={showDaybookModal}
        onCloseDaybook={() => setShowDaybookModal(false)}
        onConfirmCloseDaybook={(input) => {
          void handleConfirmCloseDaybook(input);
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
    </div>
  );
}
