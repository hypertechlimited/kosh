import type React from 'react';
import {
  closeDaybook,
  createRecurringTemplate,
  getDueRecurringTemplates,
  postDueRecurringBatch,
  postRecurringTemplate,
  writeOffExpiredBatch,
} from '../core/automationEngine';
import { postMatchedBankReconBatch, type ReconMatchTargetType } from '../core/bankCsvImport';
import { adToBs, getTodayAdIso, resolveActiveDateAd } from '../core/bikramSambat';
import { computeTrialBalance } from '../core/doubleEntry';
import { tx } from '../core/i18n';
import {
  appendAuditLog,
  createFreshBusinessLedger,
  updateCompanyProfile,
  verifyAuditChain,
} from '../core/irdEngine';
import type { NavSection } from '../core/navigation';
import {
  isReadOnlyRole,
  redactSensitiveLedgerFields,
  type RestrictedAction,
  type StaffRole,
} from '../core/security';
import type {
  AutoBackupPolicy,
  BankReconEntry,
  CompanyProfile,
  KoshLedgerState,
  Language,
  ParkedPosCart,
  PosHotkeyConfig,
  PosQuickGridConfig,
  RecurringTemplate,
  TaxSlabScheme,
} from '../core/types';
import {
  createWorkspaceRecord,
  DEFAULT_WORKSPACE_ID,
  deleteWorkspaceData,
  loadWorkspaceRegistry,
  type LocalBackupSnapshot,
  recordLastBackupIso,
  resetKoshState,
  saveKoshState,
  saveLocalBackupSnapshot,
  setActiveWorkspaceId,
  type WorkspaceMeta,
} from '../storage/koshStore';

export interface WorkspaceActionDeps {
  state: KoshLedgerState;
  setState: React.Dispatch<React.SetStateAction<KoshLedgerState>>;
  language: Language;
  activeWorkspaceId: string;
  activeDateAd: string;
  activeStaffRole: StaffRole | null;
  revisionRef: React.MutableRefObject<number>;
  commitState: (next: KoshLedgerState, toastMsg?: string, opts?: { force?: boolean }) => void;
  showToast: (msg: string, ms?: number) => void;
  requirePermission: (action: RestrictedAction, msgEn?: string, msgNe?: string) => boolean;
  setActiveWorkspaceIdState: (workspaceId: string) => void;
  setWorkspaces: React.Dispatch<React.SetStateAction<WorkspaceMeta[]>>;
  setLastBackupIso: React.Dispatch<React.SetStateAction<string | null>>;
  setDismissedBackupBanner: React.Dispatch<React.SetStateAction<boolean>>;
  setConflictBanner: React.Dispatch<React.SetStateAction<string | null>>;
  setStorageWarning: React.Dispatch<React.SetStateAction<string | null>>;
  setNotice: React.Dispatch<React.SetStateAction<string | null>>;
  handleSelectNav: (nav: NavSection) => void;
  refreshVault: (workspaceId: string) => Promise<void>;
  onAfterReset?: () => void;
}

export function useWorkspaceActions(deps: WorkspaceActionDeps) {
  const {
    state,
    setState,
    language,
    activeWorkspaceId,
    activeDateAd,
    activeStaffRole,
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
    onAfterReset,
  } = deps;

  const ensureMutable = (): boolean => {
    if (isReadOnlyRole(activeStaffRole)) {
      showToast(
        tx(
          language,
          'Read-only Auditor account cannot create, edit, or post records.',
          'अडिटर (हेर्ने मात्र) खाताबाट विवरण परिवर्तन गर्न मिल्दैन।'
        ),
        4500
      );
      return false;
    }
    return true;
  };

  const handleUpdateTerminalId = (terminalId: string) => {
    if (!requirePermission('EDIT_COMPANY')) return;
    const clean = terminalId.trim().toUpperCase();
    const next: KoshLedgerState = {
      ...state,
      company: { ...state.company, terminalId: clean || undefined },
    };
    commitState(next, clean ? `Active Terminal ID set to ${clean}` : 'Cleared Terminal ID prefix');
  };

  const handleUpdateCompany = (updates: Partial<CompanyProfile>) => {
    if (!requirePermission('EDIT_COMPANY')) return;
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
    if (
      !requirePermission(
        'START_FRESH',
        'Owner PIN required to start fresh books.',
        'नयाँ खाता सुरु गर्न मालिकको पिन चाहिन्छ।'
      )
    ) {
      return;
    }
    const fresh = createFreshBusinessLedger(input);
    commitState(fresh, `Started clean business books for ${fresh.company.legalName}`);
    handleSelectNav('overview');
  };

  const handleApplyRestoredState = (restoredState: KoshLedgerState) => {
    if (
      !requirePermission(
        'RESTORE_BACKUP',
        'Owner PIN required to restore backups.',
        'ब्याकअप रिस्टोर गर्न मालिकको पिन चाहिन्छ।'
      )
    ) {
      return;
    }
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
    a.download = `kosh-backup-${state.company.panVatNo}-${getTodayAdIso()}.json`;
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

  const handleVerifyHealth = () => {
    const freshAudit = verifyAuditChain(state.auditLogs);
    const freshTb = computeTrialBalance(state.accounts, state.journalEntries);
    const ok = freshAudit.valid && freshTb.isBalanced;
    showToast(
      ok
        ? tx(
            language,
            `Ledger health OK — Trial Balance balanced & SHA-256 chain verified (${state.auditLogs.length} events).`,
            `खाता स्वास्थ्य ठीक छ — ट्रायल ब्यालेन्स सन्तुलित र SHA-256 चेन प्रमाणित (${state.auditLogs.length} इभेन्ट)।`
          )
        : tx(
            language,
            `Health warning — Trial Balance: ${freshTb.isBalanced ? 'OK' : 'Mismatch'}, Audit Chain: ${freshAudit.valid ? 'OK' : 'Broken'}.`,
            `स्वास्थ्य चेतावनी — ट्रायल ब्यालेन्स: ${freshTb.isBalanced ? 'ठीक' : 'असन्तुलित'}, अडिट चेन: ${freshAudit.valid ? 'ठीक' : 'त्रुटि'}।`
          )
    );
  };

  const handleResetDemo = async () => {
    if (
      !requirePermission(
        'START_FRESH',
        'Owner PIN required to reset this workspace.',
        'कार्यक्षेत्र खाली गर्न मालिकको पिन चाहिन्छ।'
      )
    ) {
      return;
    }
    const reset = await resetKoshState(activeWorkspaceId);
    revisionRef.current = 0;
    setState(reset);
    setConflictBanner(null);
    setStorageWarning(null);
    setWorkspaces(loadWorkspaceRegistry());
    onAfterReset?.();
    showToast(
      tx(
        language,
        'Workspace cleared. Register your business and owner to begin.',
        'कार्यक्षेत्र खाली भयो। व्यवसाय र मालिक दर्ता गरी सुरु गर्नुहोस्।'
      )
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
    if (
      !requirePermission(
        'START_FRESH',
        'Owner PIN required to create a new workspace.',
        'नयाँ कार्यक्षेत्र बनाउन मालिकको पिन चाहिन्छ।'
      )
    ) {
      return;
    }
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
    if (
      !requirePermission(
        'START_FRESH',
        'Owner PIN required to delete a workspace.',
        'कार्यक्षेत्र हटाउन मालिकको पिन चाहिन्छ।'
      )
    ) {
      return;
    }
    if (workspaceId === DEFAULT_WORKSPACE_ID) return;
    await deleteWorkspaceData(workspaceId);
    setWorkspaces(loadWorkspaceRegistry());
    showToast(tx(language, 'Workspace removed from browser storage.', 'कार्यक्षेत्र हटाइयो।'));
  };

  const handleCreateRecurring = (
    input: Omit<RecurringTemplate, 'id' | 'createdAtIso' | 'nextDueDateBs'>,
    options?: { postNow?: boolean }
  ) => {
    if (!ensureMutable()) return;
    const res = createRecurringTemplate(state, input);
    if (options?.postNow) {
      const posted = postRecurringTemplate(res.state, res.template.id);
      commitState(
        posted.state,
        tx(
          language,
          `Scheduled "${res.template.name}" & posted ${posted.refNo}.`,
          `"${res.template.name}" तालिका थपियो र भौचर ${posted.refNo} पोस्ट भयो।`
        )
      );
      return;
    }
    commitState(
      res.state,
      tx(language, `Scheduled recurring: ${res.template.name}`, `आवर्ती तालिका थपियो: ${res.template.name}`)
    );
  };

  const handleToggleRecurring = (templateId: string) => {
    if (!ensureMutable()) return;
    const next: KoshLedgerState = {
      ...state,
      recurringTemplates: (state.recurringTemplates ?? []).map((t) =>
        t.id === templateId ? { ...t, enabled: !t.enabled } : t
      ),
    };
    commitState(next);
  };

  const handleDeleteRecurring = (templateId: string) => {
    if (!ensureMutable()) return;
    const next: KoshLedgerState = {
      ...state,
      recurringTemplates: (state.recurringTemplates ?? []).filter((t) => t.id !== templateId),
    };
    commitState(next, tx(language, 'Deleted recurring schedule.', 'आवर्ती तालिका हटाइयो।'));
  };

  const handlePostRecurring = (templateIds: string[]) => {
    if (!ensureMutable()) return;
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
      showToast(
        tx(language, `Recurring failed: ${res.errors[0].error}`, `त्रुटि: ${res.errors[0].error}`),
        5000
      );
    } else {
      showToast(
        tx(
          language,
          'All selected schedules were already posted for this period.',
          'सबै तालिका यस अवधिका लागि पोस्ट भइसकेका छन्।'
        )
      );
    }
  };

  const handleUpdateBackupPolicy = (policy: AutoBackupPolicy) => {
    if (!ensureMutable()) return;
    commitState(
      { ...state, autoBackupPolicy: policy },
      tx(language, 'Updated local auto-backup policy.', 'स्थानीय स्वचालित ब्याकअप सेटिङ सुरक्षित भयो।')
    );
  };

  const handleSaveSnapshotNow = async () => {
    const meta = await saveLocalBackupSnapshot(activeWorkspaceId, state, 'MANUAL');
    if (meta) {
      await refreshVault(activeWorkspaceId);
      showToast(
        tx(language, `Saved vault snapshot (${meta.voucherCount} vouchers).`, 'भल्ट स्न्यापसट सुरक्षित भयो।')
      );
    } else {
      showToast(
        tx(language, 'Could not write snapshot to browser IndexedDB.', 'स्न्यापसट सुरक्षित गर्न सकिएन।')
      );
    }
  };

  const handleRestoreSnapshot = (snapshot: LocalBackupSnapshot) => {
    if (
      !requirePermission(
        'RESTORE_BACKUP',
        'Owner PIN required to restore snapshots.',
        'स्न्यापसट रिस्टोर गर्न मालिकको पिन चाहिन्छ।'
      )
    ) {
      return;
    }
    commitState(
      snapshot.state,
      tx(
        language,
        `Restored snapshot from ${snapshot.savedAtIso.slice(0, 10)}.`,
        'स्न्यापसट पुनर्स्थापना भयो।'
      ),
      { force: true }
    );
  };

  const handleConfirmCloseDaybook = async (input: {
    dateAd: string;
    countedDrawerCash: number;
    depositToBankAmount: number;
    note: string;
  }) => {
    if (!requirePermission('CLOSE_DAYBOOK')) return;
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
      matchTargetType?: ReconMatchTargetType;
      matchedPartyId?: string;
      matchedJournalVoucherNo?: string;
    }>
  ) => {
    if (!requirePermission('BANK_RECON')) return;
    const res = postMatchedBankReconBatch(state, items);
    if (res.postedCount > 0) {
      commitState(
        res.state,
        tx(
          language,
          `Reconciled ${res.postedCount} statement row(s)${res.verifiedInvoiceCount > 0 ? ` · ${res.verifiedInvoiceCount} invoice(s) Statement Matched` : ''}${res.autoSettledUdharoCount > 0 ? ` · ${res.autoSettledUdharoCount} Udharo bill(s) settled` : ''}${res.skippedCount > 0 ? ` · ${res.skippedCount} duplicate(s) skipped` : ''}.`,
          `${res.postedCount} बैंक विवरण मिलान भयो${res.verifiedInvoiceCount > 0 ? ` · ${res.verifiedInvoiceCount} बीजक प्रमाणित` : ''}${res.autoSettledUdharoCount > 0 ? ` · ${res.autoSettledUdharoCount} उधारो असुली` : ''}।`
        )
      );
    } else {
      showToast(
        res.errors[0] ||
          tx(language, 'No new rows posted (all skipped as duplicates).', 'कुनै नयाँ विवरण पोस्ट भएन।'),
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
    if (!ensureMutable()) return;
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
    if (!ensureMutable()) return;
    const dueIds = getDueRecurringTemplates(state, activeDateAd).map((t) => t.id);
    if (dueIds.length > 0) {
      handlePostRecurring(dueIds);
    }
  };

  const handleSaveOperatorName = (name: string) => {
    if (!requirePermission('EDIT_COMPANY')) return;
    const clean = name.trim();
    if (!clean) return;
    const next = updateCompanyProfile(state, { operatorName: clean });
    commitState(next, tx(language, `Active operator set to ${clean}.`, `सक्रिय अपरेटर: ${clean}`));
  };

  const handleSavePosQuickGrid = (config: PosQuickGridConfig) => {
    if (!ensureMutable()) return;
    const bsDate = adToBs(resolveActiveDateAd(state.company.activeDateAd)).formatted;
    const nextState: KoshLedgerState = {
      ...state,
      company: {
        ...state.company,
        posQuickGrid: config,
      },
      auditLogs: appendAuditLog(state.auditLogs, {
        timestampIso: new Date().toISOString(),
        dateBs: bsDate,
        action: 'UPDATE_POS_GRID',
        entityType: 'COMPANY',
        entityRef: state.company.panVatNo,
        actor: state.company.operatorName,
        summary: `Updated POS Quick-Item Grid (${config.tiles.length} pinned tile(s))`,
        payloadSnapshot: JSON.stringify({ showQuickGrid: config.showQuickGrid, count: config.tiles.length }),
      }),
    };
    commitState(
      nextState,
      tx(language, `Saved POS quick grid (${config.tiles.length} pinned).`, `POS छिटो सामान ग्रिड सुरक्षित भयो।`)
    );
  };

  const handleSaveParkedPosCarts = (carts: ParkedPosCart[]) => {
    if (!ensureMutable()) return;
    commitState({
      ...state,
      parkedPosCarts: carts,
    });
  };

  const handleSavePosHotkeys = (config: PosHotkeyConfig) => {
    if (!ensureMutable()) return;
    const bsDate = adToBs(resolveActiveDateAd(state.company.activeDateAd)).formatted;
    const nextState: KoshLedgerState = {
      ...state,
      company: {
        ...state.company,
        posHotkeys: config,
      },
      auditLogs: appendAuditLog(state.auditLogs, {
        timestampIso: new Date().toISOString(),
        dateBs: bsDate,
        action: 'UPDATE_POS_HOTKEYS',
        entityType: 'COMPANY',
        entityRef: state.company.panVatNo,
        actor: state.company.operatorName,
        summary: `Updated POS keyboard hotkeys (${Object.values(config).join(', ')})`,
        payloadSnapshot: JSON.stringify(config),
      }),
    };
    commitState(
      nextState,
      tx(language, 'Saved custom POS hotkeys.', 'POS सर्टकट कुञ्जीहरू सुरक्षित भए।')
    );
  };

  return {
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
    handleSavePosQuickGrid,
    handleSavePosHotkeys,
    handleSaveParkedPosCarts,
  };
}
