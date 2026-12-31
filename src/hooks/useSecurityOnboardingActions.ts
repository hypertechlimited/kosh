import { useCallback, type Dispatch, type MutableRefObject, type SetStateAction } from 'react';
import { adToBs, resolveActiveDateAd } from '../core/bikramSambat';
import { BUSINESS_MODE_PRESETS } from '../core/customization';
import { tx } from '../core/i18n';
import { createEmptyKoshState, isLedgerUnregistered } from '../core/emptyLedger';
import { appendAuditLog, createFreshBusinessLedger } from '../core/irdEngine';
import { syncPluginsForBusinessMode } from '../core/plugins/harness';
import type { NavSection, NavigationIntent } from '../core/navigation';
import {
  attachRecoveryKey,
  changeOwnPin,
  clearPinLockConfig,
  createPinLockConfig,
  getEffectiveRoleHomeNav,
  normalizeRecoveryKey,
  PinLockConfig,
  RestrictedAction,
  savePinLockConfig,
  upsertStaffPinUser,
} from '../core/security';
import type { AuditAction, KoshLedgerState, Language } from '../core/types';
import type { OnboardingCompleteInput } from '../components/onboarding/OnboardingWizard';
import type { UnlockedStaffSession } from '../components/PinLockScreen';
import { factoryWipeDevice } from '../storage/deviceReset';
import {
  clearWorkspaceAtRestKey,
  clearWorkspaceDekBundle,
  loadKoshState,
  loadWorkspaceRegistry,
  LocalBackupSnapshot,
  provisionWorkspaceDekForUsers,
  saveKoshState,
  saveWorkspaceRegistry,
  upsertWorkspaceMeta,
  WorkspaceMeta,
  wrapActiveDekForUser,
} from '../storage/koshStore';

export interface UseSecurityOnboardingActionsParams {
  state: KoshLedgerState;
  setState: Dispatch<SetStateAction<KoshLedgerState>>;
  language: Language;
  activeWorkspaceId: string;
  pinConfig: PinLockConfig | null;
  setPinConfig: Dispatch<SetStateAction<PinLockConfig | null>>;
  setIsLocked: Dispatch<SetStateAction<boolean>>;
  activeStaff: UnlockedStaffSession | null;
  setActiveStaff: Dispatch<SetStateAction<UnlockedStaffSession | null>>;
  setWorkspaces: Dispatch<SetStateAction<WorkspaceMeta[]>>;
  setSnapshots: Dispatch<SetStateAction<LocalBackupSnapshot[]>>;
  setActiveNav: Dispatch<SetStateAction<NavSection>>;
  setNavIntent: Dispatch<SetStateAction<NavigationIntent | null>>;
  revisionRef: MutableRefObject<number>;
  atRestLockedRef: MutableRefObject<boolean>;
  setAtRestLocked: Dispatch<SetStateAction<boolean>>;
  setConflictBanner: Dispatch<SetStateAction<string | null>>;
  showToast: (msg: string, ms?: number) => void;
  requirePermission: (action: RestrictedAction, labelEn?: string, labelNe?: string) => boolean;
  handlePersistResult: (
    res: { ok: boolean; conflict?: boolean; revision?: number; error?: string },
    refreshMeta?: boolean
  ) => void;
}

export function useSecurityOnboardingActions({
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
  atRestLockedRef,
  setAtRestLocked,
  setConflictBanner,
  showToast,
  requirePermission,
  handlePersistResult,
}: UseSecurityOnboardingActionsParams) {
  const handleSavePinConfig = (config: PinLockConfig) => {
    if (
      !requirePermission(
        'MANAGE_SECURITY',
        'Owner PIN required to update security.',
        'सुरक्षा परिवर्तन गर्न मालिकको पिन चाहिन्छ।'
      )
    ) {
      return;
    }
    savePinLockConfig(config, activeWorkspaceId);
    setPinConfig(config);
    showToast(tx(language, 'Session PIN lock saved on this device.', 'यन्त्रमा सत्र PIN लक सुरक्षित भयो।'));
  };

  const handleClearPinConfig = () => {
    if (
      !requirePermission(
        'MANAGE_SECURITY',
        'Owner PIN required to disable PIN lock.',
        'पिन लक हटाउन मालिकको पिन चाहिन्छ।'
      )
    ) {
      return;
    }
    clearPinLockConfig(activeWorkspaceId);
    clearWorkspaceAtRestKey(activeWorkspaceId);
    clearWorkspaceDekBundle(activeWorkspaceId);
    setPinConfig(null);
    setActiveStaff(null);
    setIsLocked(false);
    // Re-persist unsealed ledger snapshot so disabling PIN lock leaves IDB readable on next reload
    if (!isLedgerUnregistered(state)) {
      void saveKoshState(state, activeWorkspaceId, { force: true }).then((res) =>
        handlePersistResult(res, false)
      );
    }
    showToast(tx(language, 'Session PIN lock disabled.', 'सत्र PIN लक हटाइयो।'));
  };

  const appendSecurityAudit = useCallback(
    (action: AuditAction, summary: string, actorName: string, meta?: Record<string, unknown>) => {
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
    [activeWorkspaceId, handlePersistResult, revisionRef, setState]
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
      await wrapActiveDekForUser({
        workspaceId: activeWorkspaceId,
        userId: activeStaff.id,
        secret: newPin,
        iterations: updated.iterations,
      }).catch(() => {});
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
      ...(input.tradeName ? { tradeName: input.tradeName } : {}),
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
    const preset = BUSINESS_MODE_PRESETS[input.businessMode];
    const synced = syncPluginsForBusinessMode(
      freshBase,
      input.businessMode,
      preset.recommendedPluginIds,
      input.ownerName
    );
    const dateBs = adToBs(input.activeDateAd).formatted;
    const fresh: KoshLedgerState = {
      ...synced.state,
      auditLogs: appendAuditLog(synced.state.auditLogs, {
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

    const dekUsers: Array<{ userId: string; secret: string }> = [
      { userId: 'owner_primary', secret: input.ownerPin },
    ];
    for (let idx = 0; idx < input.initialStaff.length; idx += 1) {
      const staffMember = input.initialStaff[idx];
      const createdUser = (nextPin.staffUsers ?? []).find(
        (u) => u.name === staffMember.name && u.role === staffMember.role
      );
      if (createdUser) {
        dekUsers.push({ userId: createdUser.id, secret: staffMember.pin });
      }
    }
    if (input.recoveryKey) {
      dekUsers.push({
        userId: '__recovery_key__',
        secret: normalizeRecoveryKey(input.recoveryKey),
      });
    }
    await provisionWorkspaceDekForUsers({
      workspaceId: activeWorkspaceId,
      users: dekUsers,
      iterations: nextPin.iterations,
    }).catch(() => {});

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

  const handleFactoryWipe = async () => {
    if (
      !requirePermission(
        'START_FRESH',
        'Owner PIN required to wipe this device.',
        'यन्त्र वाइप गर्न मालिकको पिन चाहिन्छ।'
      )
    ) {
      return;
    }
    await factoryWipeDevice();
    clearWorkspaceDekBundle(activeWorkspaceId);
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

  const handleUnlockWorkspace = useCallback(
    async (updated: PinLockConfig, user: UnlockedStaffSession) => {
      savePinLockConfig(updated, activeWorkspaceId);
      setPinConfig(updated);
      if (atRestLockedRef.current) {
        const reloaded = await loadKoshState(activeWorkspaceId);
        const { __recovered, __revision, __atRestLocked, ...ledger } = reloaded;
        void __recovered;
        const stillLocked = Boolean(__atRestLocked);
        atRestLockedRef.current = stillLocked;
        setAtRestLocked(stillLocked);
        if (stillLocked) {
          throw new Error(
            tx(
              language,
              'Could not decrypt stored workspace ledger.',
              'सुरक्षित कार्यक्षेत्र खाता खोल्न सकिएन।'
            )
          );
        }
        revisionRef.current = typeof __revision === 'number' ? __revision : 0;
        setState(ledger);
        setConflictBanner(null);
      }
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
    },
    [
      activeWorkspaceId,
      appendSecurityAudit,
      atRestLockedRef,
      language,
      revisionRef,
      setActiveNav,
      setActiveStaff,
      setAtRestLocked,
      setConflictBanner,
      setIsLocked,
      setNavIntent,
      setPinConfig,
      setState,
    ]
  );

  return {
    handleSavePinConfig,
    handleClearPinConfig,
    appendSecurityAudit,
    handleAuditStaffEvent,
    handleChangeOwnPin,
    handleCompleteOnboarding,
    handleRestoreFromOnboarding,
    handleFactoryWipe,
    handleUnlockWorkspace,
  };
}
