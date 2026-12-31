import { useCallback, useMemo, useState, type RefObject } from 'react';
import {
  BarChart3,
  FileText,
  LayoutDashboard,
  Puzzle,
  Receipt,
  ShieldCheck,
  ShoppingBag,
  Truck,
  Users,
  Workflow,
} from 'lucide-react';
import { CREATE_ACTIONS } from '../core/appConfig';
import { tx, type KOSH_I18N } from '../core/i18n';
import {
  type GuideTopicId,
  type NavSection,
  type NavigationIntent,
  resolveShortLink,
  type ShortLinkSlug,
} from '../core/navigation';
import {
  canAccessNav,
  getEffectiveRoleHomeNav,
  isReadOnlyRole,
  type RolePermissionMatrix,
  type StaffRole,
} from '../core/security';
import type { Language } from '../core/types';
import {
  getLensMobilePrimaryIds,
  LENS_STORAGE_KEY,
  partitionNavByLens,
  resolveEffectiveLens,
  WORKSPACE_LENS_CONFIGS,
  type WorkspaceLensSetting,
} from '../core/workspaceLens';

export function useAppNavigation(params: {
  strings: (typeof KOSH_I18N)['en'];
  language: Language;
  activeStaffRole?: StaffRole | null;
  roleMatrix?: RolePermissionMatrix;
  mainRef: RefObject<HTMLElement | null>;
  showToast: (msg: string, ms?: number) => void;
}) {
  const { strings, language, activeStaffRole, roleMatrix, mainRef, showToast } = params;

  const [activeNav, setActiveNav] = useState<NavSection>('overview');
  const [navIntent, setNavIntent] = useState<NavigationIntent | null>(null);
  const [guideTopic, setGuideTopic] = useState<GuideTopicId>('start');
  const [showManualDrawer, setShowManualDrawer] = useState(false);
  const [showHelpDrawer, setShowHelpDrawer] = useState(false);
  const [showNewInvoiceModal, setShowNewInvoiceModal] = useState(false);
  const [showShortcutsModal, setShowShortcutsModal] = useState(false);
  const [showDailySummaryModal, setShowDailySummaryModal] = useState(false);
  const [showCommandPalette, setShowCommandPalette] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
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
      return all.filter((item) => canAccessNav(activeStaffRole, item.id, roleMatrix));
    },
    [strings, activeStaffRole, roleMatrix]
  );

  const effectiveLens = useMemo(
    () => resolveEffectiveLens(lensSetting, activeStaffRole),
    [lensSetting, activeStaffRole]
  );

  const lensNav = useMemo(
    () => partitionNavByLens(navItems, effectiveLens, activeStaffRole, roleMatrix),
    [navItems, effectiveLens, activeStaffRole, roleMatrix]
  );

  const mobilePrimaryIds = useMemo(
    () => getLensMobilePrimaryIds(effectiveLens, activeStaffRole, roleMatrix),
    [effectiveLens, activeStaffRole, roleMatrix]
  );

  const visibleCreateActions = useMemo(
    () => CREATE_ACTIONS.filter((a) => canAccessNav(activeStaffRole, a.section, roleMatrix)),
    [activeStaffRole, roleMatrix]
  );

  const handleSelectLens = useCallback(
    (nextLens: WorkspaceLensSetting) => {
      setLensSetting(nextLens);
      try {
        window.localStorage.setItem(LENS_STORAGE_KEY, nextLens);
      } catch {
        // ignore storage errors
      }
      const resolved = resolveEffectiveLens(nextLens, activeStaffRole);
      const targetNav = WORKSPACE_LENS_CONFIGS[resolved].defaultNav;
      if (canAccessNav(activeStaffRole, targetNav, roleMatrix)) {
        setActiveNav(targetNav);
        setNavIntent(null);
      }
    },
    [activeStaffRole, roleMatrix]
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

      if (!canAccessNav(activeStaffRole, resolvedIntent.section, roleMatrix)) {
        const homeNav = getEffectiveRoleHomeNav(activeStaffRole, roleMatrix) as NavSection;
        setActiveNav(homeNav);
        setNavIntent(null);
        mainRef.current?.scrollTo({ top: 0, behavior: 'auto' });
        showToast(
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
    [activeStaffRole, roleMatrix, language, mainRef, showToast]
  );

  const handleSelectNav = useCallback(
    (section: NavSection) => {
      if (!canAccessNav(activeStaffRole, section, roleMatrix)) {
        const homeNav = getEffectiveRoleHomeNav(activeStaffRole, roleMatrix) as NavSection;
        setActiveNav(homeNav);
        setNavIntent(null);
        setMobileMenuOpen(false);
        mainRef.current?.scrollTo({ top: 0, behavior: 'auto' });
        showToast(
          tx(language, 'Restricted section for your role.', 'तपाईंको भूमिकाको लागि यो खण्ड सीमित छ।')
        );
        return;
      }
      setActiveNav(section);
      setNavIntent(null);
      setMobileMenuOpen(false);
      mainRef.current?.scrollTo({ top: 0, behavior: 'auto' });
    },
    [activeStaffRole, roleMatrix, language, mainRef, showToast]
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
    if (isReadOnlyRole(activeStaffRole)) return;
    setActiveNav('invoices');
    setShowNewInvoiceModal(true);
  }, [activeStaffRole]);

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
  }, [
    mobileMenuOpen,
    showCommandPalette,
    showDailySummaryModal,
    showHelpDrawer,
    showManualDrawer,
    showNewInvoiceModal,
    showShortcutsModal,
  ]);

  return {
    activeNav, setActiveNav,
    navIntent, setNavIntent,
    guideTopic, setGuideTopic,
    showManualDrawer, setShowManualDrawer,
    showHelpDrawer, setShowHelpDrawer,
    showNewInvoiceModal, setShowNewInvoiceModal,
    showShortcutsModal, setShowShortcutsModal,
    showDailySummaryModal, setShowDailySummaryModal,
    showCommandPalette, setShowCommandPalette,
    mobileMenuOpen, setMobileMenuOpen,
    lensSetting, effectiveLens, lensNav, mobilePrimaryIds,
    navItems, visibleCreateActions,
    handleSelectLens, applyNavigationIntent, handleSelectNav,
    handleFollowShortLink, handleOpenGuide, handleOpenFullManual,
    handleOpenNewInvoice, handleQuickAction, handleEscapeTopLayer,
  };
}
