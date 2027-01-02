import React, { lazy, Suspense } from 'react';
import { resolveActiveDateAd } from '../../core/bikramSambat';
import type { computePartyBalances, FinancialSummary } from '../../core/doubleEntry';
import type { KOSH_I18N } from '../../core/i18n';
import type { GuideTopicId, NavSection, NavigationIntent, ShortLinkSlug } from '../../core/navigation';
import { canAccessNav, getStaffRoleLabel, type PinLockConfig, type RolePermissionMatrix } from '../../core/security';
import { roundNpr } from '../../core/money';
import type { AuditAction, KoshLedgerState, Language } from '../../core/types';
import type { CREATE_ACTIONS } from '../../core/appConfig';
import type { computeBackupOverdueDays, LocalBackupSnapshot } from '../../storage/koshStore';
import type { UnlockedStaffSession } from '../PinLockScreen';
import type { PurchasePrefill } from '../PurchasesTdsView';
import type { useSalesActions } from '../../hooks/useSalesActions';
import type { useUdharoPaymentActions } from '../../hooks/useUdharoPaymentActions';
import type { usePurchaseComplianceActions } from '../../hooks/usePurchaseComplianceActions';
import type { useVerticalOpsActions } from '../../hooks/useVerticalOpsActions';
import type { useWorkspaceActions } from '../../hooks/useWorkspaceActions';
import type { useOfflineOutbox } from '../../hooks/useOfflineOutbox';
import { ErrorBoundary, Skeleton, SkeletonText } from '../ui';

const OverviewView = lazy(() => import('../OverviewView').then((m) => ({ default: m.OverviewView })));
const InventoryPosView = lazy(() =>
  import('../InventoryPosView').then((m) => ({ default: m.InventoryPosView }))
);
const InvoicesView = lazy(() => import('../InvoicesView').then((m) => ({ default: m.InvoicesView })));
const UdharoView = lazy(() => import('../UdharoView').then((m) => ({ default: m.UdharoView })));
const PurchasesTdsView = lazy(() =>
  import('../PurchasesTdsView').then((m) => ({ default: m.PurchasesTdsView }))
);
const ReportsView = lazy(() => import('../ReportsView').then((m) => ({ default: m.ReportsView })));
const IrdComplianceView = lazy(() =>
  import('../IrdComplianceView').then((m) => ({ default: m.IrdComplianceView }))
);
const TaxAdvisorView = lazy(() =>
  import('../TaxAdvisorView').then((m) => ({ default: m.TaxAdvisorView }))
);
const AccountSettingsView = lazy(() =>
  import('../settings/AccountSettingsView').then((m) => ({ default: m.AccountSettingsView }))
);
const ArchitectureView = lazy(() =>
  import('../ArchitectureView').then((m) => ({ default: m.ArchitectureView }))
);
const CommandPalette = lazy(() =>
  import('../CommandPalette').then((m) => ({ default: m.CommandPalette }))
);
const GatesDispatchView = lazy(() =>
  import('../gates/GatesDispatchView').then((m) => ({ default: m.GatesDispatchView }))
);
const OperationsHubView = lazy(() =>
  import('../operations/OperationsHubView').then((m) => ({ default: m.OperationsHubView }))
);

export interface MainViewRouterProps {
  activeNav: NavSection;
  state: KoshLedgerState;
  strings: (typeof KOSH_I18N)[Language];
  language: Language;
  activeWorkspaceId: string;
  workspaceCount: number;
  themeMode: 'light' | 'dark' | 'system';
  subTabProp?: string;
  focusProp?: string;
  guideTopic: GuideTopicId;
  summary: FinancialSummary;
  partyBalances: ReturnType<typeof computePartyBalances>;
  trialBalanceBalanced: boolean;
  auditValid: boolean;
  pendingCbmsCount: number;
  dueRecurringCount: number;
  activeStaff: UnlockedStaffSession | null;
  pinConfig: PinLockConfig | null;
  roleMatrix?: RolePermissionMatrix;
  canAccessSettings: boolean;
  visibleCreateActions: (typeof CREATE_ACTIONS)[number][];
  backupStatus: ReturnType<typeof computeBackupOverdueDays>;
  lastBackupIso: string | null;
  snapshots: LocalBackupSnapshot[];
  showNewInvoiceModal: boolean;
  showCommandPalette: boolean;
  prefillPurchase: PurchasePrefill | null;
  sales: ReturnType<typeof useSalesActions>;
  udharo: ReturnType<typeof useUdharoPaymentActions>;
  purchases: ReturnType<typeof usePurchaseComplianceActions>;
  verticalOps: ReturnType<typeof useVerticalOpsActions>;
  workspace: ReturnType<typeof useWorkspaceActions>;
  onSelectNav: (section: NavSection) => void;
  onApplyNavigationIntent: (intent: NavigationIntent) => void;
  onOpenNewInvoice: () => void;
  onOpenNewInvoiceModal: () => void;
  onCloseNewInvoiceModal: () => void;
  onOpenDailySummary?: () => void;
  onCloseCommandPalette: () => void;
  onOpenHelpDrawer: () => void;
  onOpenDaybookModal: () => void;
  onOpenWorkspaceModal: () => void;
  onOpenGuide: (topic?: GuideTopicId) => void;
  onFollowShortLink: (slug: ShortLinkSlug) => void;
  onQuickAction: (slug: ShortLinkSlug) => void;
  onPrefillPurchase: (itemId: string, qty: number, supplierId?: string) => void;
  onPrefillConsumed: () => void;
  onSetLanguage: (lang: Language) => void;
  onSetThemeMode: (mode: 'light' | 'dark' | 'system') => void;
  onSavePinConfig: (cfg: PinLockConfig) => void;
  onClearPinConfig: () => void;
  onChangeOwnPin: (currentPin: string, newPin: string) => Promise<{ ok: boolean; error?: string }>;
  onAuditStaffEvent: (action: AuditAction, summary: string, meta?: Record<string, unknown>) => void;
  onLockWorkspace: () => void;
  onEnqueueOutbox: ReturnType<typeof useOfflineOutbox>['enqueue'];
  onFactoryWipe: () => Promise<void>;
}

export const MainViewRouter: React.FC<MainViewRouterProps> = ({
  activeNav,
  state,
  strings,
  language,
  activeWorkspaceId,
  workspaceCount,
  themeMode,
  subTabProp,
  focusProp,
  guideTopic,
  summary,
  partyBalances,
  trialBalanceBalanced,
  auditValid,
  pendingCbmsCount,
  dueRecurringCount,
  activeStaff,
  pinConfig,
  roleMatrix,
  canAccessSettings,
  visibleCreateActions,
  backupStatus,
  lastBackupIso,
  snapshots,
  showNewInvoiceModal,
  showCommandPalette,
  prefillPurchase,
  sales,
  udharo,
  purchases,
  verticalOps,
  workspace,
  onSelectNav,
  onApplyNavigationIntent,
  onOpenNewInvoice,
  onOpenNewInvoiceModal,
  onCloseNewInvoiceModal,
  onOpenDailySummary,
  onCloseCommandPalette,
  onOpenHelpDrawer,
  onOpenDaybookModal,
  onOpenWorkspaceModal,
  onOpenGuide,
  onFollowShortLink,
  onQuickAction,
  onPrefillPurchase,
  onPrefillConsumed,
  onSetLanguage,
  onSetThemeMode,
  onSavePinConfig,
  onClearPinConfig,
  onChangeOwnPin,
  onAuditStaffEvent,
  onLockWorkspace,
  onEnqueueOutbox,
  onFactoryWipe,
}) => (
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
            trialBalanceBalanced={trialBalanceBalanced}
            auditValid={auditValid}
            pendingCbmsCount={pendingCbmsCount}
            dueRecurringCount={dueRecurringCount}
            language={language}
            activeStaff={activeStaff}
            pinLockEnabled={Boolean(pinConfig?.enabled)}
            onNavigate={(section, subTab, focusId) =>
              subTab || focusId
                ? onApplyNavigationIntent({
                    section,
                    ...(subTab ? { subTab } : {}),
                    ...(focusId ? { focusId } : {}),
                    nonce: Date.now(),
                  })
                : onSelectNav(section)
            }
            onOpenNewInvoice={onOpenNewInvoice}
            {...(onOpenDailySummary ? { onOpenDailySummary } : {})}
            onSyncCbms={sales.handleSyncCbms}
            onOpenAuditReport={() =>
              onApplyNavigationIntent({ section: 'reports', subTab: 'audit', nonce: Date.now() })
            }
            onPostAllDueRecurring={workspace.handlePostAllDueRecurring}
            onCreateRecurring={workspace.handleCreateRecurring}
            onToggleRecurring={workspace.handleToggleRecurring}
            onDeleteRecurring={workspace.handleDeleteRecurring}
            onPostRecurring={workspace.handlePostRecurring}
            onReorderLowStock={(itemId, qty, supplierId) =>
              onPrefillPurchase?.(itemId, qty, supplierId)
            }
            onOpenGuide={onOpenGuide}
            onFollowShortLink={onFollowShortLink}
            createActions={visibleCreateActions}
            onQuickAction={onQuickAction}
            backupStatus={backupStatus}
            onExportBackup={workspace.handleDirectExportBackupJson}
            onVerifyHealth={workspace.handleVerifyHealth}
            onOpenDaybookClose={onOpenDaybookModal}
          />
        </ErrorBoundary>
      )}

      {activeNav === 'pos' && (
        <ErrorBoundary sectionLabel="Inventory & POS">
          <InventoryPosView
            state={state}
            language={language}
            activeStaffRole={activeStaff?.role ?? null}
            {...(activeStaff?.name ?? state.company.operatorName
              ? { activeOperatorName: activeStaff?.name ?? state.company.operatorName }
              : {})}
            {...(subTabProp ? { requestedSubTab: subTabProp } : {})}
            {...(focusProp ? { focusTarget: focusProp } : {})}
            onOpenGuide={onOpenGuide}
            onPostPosInvoice={sales.handleCreateInvoice}
            onAddSku={sales.handleAddSku}
            onBulkImportSkus={sales.handleBulkImportSkus}
            onPostStockAdjustment={sales.handlePostStockAdjustment}
            onPostBomAssembly={sales.handlePostBomAssembly}
            onWriteOffBatch={workspace.handleWriteOffBatch}
            onPrefillPurchase={onPrefillPurchase}
            onAddGodown={sales.handleAddGodown}
            onTransferGodown={sales.handleTransferGodown}
            onDispatchTransferVoucher={sales.handleDispatchTransferVoucher}
            onReceiveTransferVoucher={sales.handleReceiveTransferVoucher}
            onCancelTransferVoucher={sales.handleCancelTransferVoucher}
            onSavePosQuickGrid={workspace.handleSavePosQuickGrid}
            onSavePosHotkeys={workspace.handleSavePosHotkeys}
            onAddParty={udharo.handleAddParty}
            onSaveParkedPosCarts={workspace.handleSaveParkedPosCarts}
            onIssueTransferChallan={(input) => {
              const item = state.inventory.find((i) => i.id === input.itemId);
              const dest = (state.godowns ?? []).find((g) => g.id === input.toGodownId);
              if (!item) return undefined;
              return sales.handleIssueChallan({
                dateAd: resolveActiveDateAd(state.company.activeDateAd),
                purpose: 'STOCK_TRANSFER',
                partyName: dest ? dest.name : input.toGodownId,
                ...(dest?.location ? { partyAddress: dest.location } : {}),
                ...(dest?.phone ? { partyPhone: dest.phone } : {}),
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
                    estimatedValue: roundNpr(input.qty * item.weightedAvgCost),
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
            {...(focusProp ? { focusTarget: focusProp } : {})}
            showNewModal={showNewInvoiceModal}
            onCloseNewModal={onCloseNewInvoiceModal}
            onOpenNewModal={onOpenNewInvoiceModal}
            onOpenGuide={onOpenGuide}
            onCreateInvoice={sales.handleCreateInvoice}
            onCreateQuotation={sales.handleCreateQuotation}
            onConvertQuotation={sales.handleConvertQuotation}
            onCancelQuotation={sales.handleCancelQuotation}
            onIssueCreditNote={sales.handleIssueCreditNote}
            onPrintInvoice={sales.handlePrintInvoice}
            onIssueChallan={sales.handleIssueChallan}
            onIssueChallanFromInvoice={sales.handleIssueChallanFromInvoice}
            onUpdateChallanStatus={sales.handleUpdateChallanStatus}
            onIssueGatePass={sales.handleIssueGatePass}
            onUpdateGatePassStatus={sales.handleUpdateGatePassStatus}
            onAddParty={udharo.handleAddParty}
            onAddSku={sales.handleAddSku}
          />
        </ErrorBoundary>
      )}

      {activeNav === 'gates' && (
        <ErrorBoundary sectionLabel="Gates & Dispatch">
          <GatesDispatchView
            state={state}
            language={language}
            activeStaffRole={activeStaff?.role ?? null}
            {...(roleMatrix ? { roleMatrix } : {})}
            onLogVehicleEntry={sales.handleLogVehicleEntry}
            onMarkVehicleExit={sales.handleMarkVehicleExit}
            onIssueGatePass={sales.handleIssueGatePass}
            onUpdateGatePassStatus={sales.handleUpdateGatePassStatus}
            onIssueChallan={sales.handleIssueChallan}
            onUpdateChallanStatus={sales.handleUpdateChallanStatus}
            onUpdateChallanVcts={sales.handleUpdateChallanVcts}
            onConvertChallanToInvoice={sales.handleConvertChallanToInvoice}
          />
        </ErrorBoundary>
      )}

      {activeNav === 'udharo' && (
        <ErrorBoundary sectionLabel="Udharo Khata">
          <UdharoView
            state={state}
            partyBalances={partyBalances}
            language={language}
            {...(subTabProp ? { requestedSubTab: subTabProp } : {})}
            {...(focusProp ? { focusTarget: focusProp } : {})}
            onOpenGuide={onOpenGuide}
            onAddParty={udharo.handleAddParty}
            onUpdateParty={udharo.handleUpdateParty}
            onBulkImportParties={udharo.handleBulkImportParties}
            onSettleUdharo={udharo.handleSettleUdharo}
            onRecordBankRecon={udharo.handleRecordBankRecon}
            onBatchBankRecon={workspace.handleBatchBankRecon}
            onReconcileCashDrawer={udharo.handleReconcileCashDrawer}
            onRecordPdc={udharo.handleRecordPdc}
            onDepositPdc={udharo.handleDepositPdc}
            onClearPdc={udharo.handleClearPdc}
            onBouncePdc={udharo.handleBouncePdc}
            onRecordAdvance={udharo.handleRecordAdvance}
            onApplyAdvance={udharo.handleApplyAdvance}
            onSaveMerchantQr={udharo.handleSaveMerchantQr}
            onSaveMerchantEmvCo={udharo.handleSaveMerchantEmvCo}
            onRecordCrmFollowUp={udharo.handleRecordCrmFollowUp}
            onResolveCrmFollowUp={udharo.handleResolveCrmFollowUp}
          />
        </ErrorBoundary>
      )}

      {activeNav === 'purchases' && (
        <ErrorBoundary sectionLabel="Purchases & TDS">
          <PurchasesTdsView
            state={state}
            language={language}
            {...(subTabProp ? { requestedSubTab: subTabProp } : {})}
            {...(focusProp ? { focusTarget: focusProp } : {})}
            prefillPurchase={prefillPurchase}
            onPrefillConsumed={onPrefillConsumed}
            onOpenGuide={onOpenGuide}
            onRecordPurchase={purchases.handleRecordPurchase}
            onIssueDebitNote={purchases.handleIssueDebitNote}
            onDepositTds={purchases.handleDepositTds}
            onDepositPayrollStatutory={purchases.handleDepositPayrollStatutory}
            onPostPayroll={purchases.handlePostPayroll}
            onCreatePo={purchases.handleCreatePo}
            onReceiveGrn={purchases.handleReceiveGrn}
            onConvertGrn={purchases.handleConvertGrn}
            onCancelPo={purchases.handleCancelPo}
            onApplyTaxRulePack={purchases.handleApplyTaxRulePack}
            onAddParty={udharo.handleAddParty}
            onAddSku={sales.handleAddSku}
            activeStaffRole={activeStaff?.role ?? null}
          />
        </ErrorBoundary>
      )}

      {activeNav === 'reports' && (
        <ErrorBoundary sectionLabel="Reports & Assets">
          <ReportsView
            state={state}
            language={language}
            {...(activeStaff?.name ?? state.company.operatorName
              ? { activeOperatorName: activeStaff?.name ?? state.company.operatorName }
              : {})}
            activeStaffRoleLabel={getStaffRoleLabel(activeStaff?.role ?? 'OWNER', language)}
            {...(subTabProp ? { requestedSubTab: subTabProp } : {})}
            {...(focusProp ? { focusTarget: focusProp } : {})}
            onOpenGuide={onOpenGuide}
            onAddFixedAsset={purchases.handleAddFixedAsset}
            onRunDepreciation={purchases.handleRunDepreciation}
            onDisposeFixedAsset={purchases.handleDisposeFixedAsset}
            onCreateCustomAccount={purchases.handleCreateCustomAccount}
            onPostManualJournal={purchases.handlePostManualJournal}
            onCloseFiscalYear={purchases.handleCloseFiscalYear}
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
            {...(subTabProp ? { requestedSubTab: subTabProp } : {})}
            activeStaffRole={activeStaff?.role ?? null}
            onOpenGuide={onOpenGuide}
            onOpenSettingsTab={(tab) =>
              onApplyNavigationIntent({ section: 'settings', subTab: tab, nonce: Date.now() })
            }
            onNavigate={(section, subTab) =>
              onApplyNavigationIntent({
                section,
                ...(subTab ? { subTab } : {}),
                nonce: Date.now(),
              })
            }
            onSyncCbms={sales.handleSyncCbms}
          />
        </ErrorBoundary>
      )}

      {activeNav === 'settings' && canAccessSettings && (
        <ErrorBoundary sectionLabel="Account & Settings">
          <AccountSettingsView
            state={state}
            workspaceId={activeWorkspaceId}
            workspaceCount={workspaceCount}
            language={language}
            themeMode={themeMode}
            {...(subTabProp ? { requestedSubTab: subTabProp } : {})}
            {...(focusProp ? { focusTarget: focusProp } : {})}
            lastBackupIso={lastBackupIso ?? state.company.lastBackupExportIso ?? null}
            snapshotCount={snapshots.length}
            pinConfig={pinConfig}
            activeStaffId={activeStaff?.id ?? null}
            activeStaffName={activeStaff?.name ?? null}
            activeStaffRole={activeStaff?.role ?? null}
            onSetLanguage={onSetLanguage}
            onSetThemeMode={onSetThemeMode}
            onSaveOperatorName={workspace.handleSaveOperatorName}
            onOpenWorkspaceModal={onOpenWorkspaceModal}
            onUpdateCompany={workspace.handleUpdateCompany}
            onUpdateTerminalId={workspace.handleUpdateTerminalId}
            onStartFreshLedger={workspace.handleStartFreshLedger}
            onSavePinConfig={onSavePinConfig}
            onClearPinConfig={onClearPinConfig}
            onChangeOwnPin={onChangeOwnPin}
            onAuditStaffEvent={onAuditStaffEvent}
            onLockNow={onLockWorkspace}
            onBackupExported={workspace.handleBackupExported}
            onApplyRestoredState={workspace.handleApplyRestoredState}
            onSaveSnapshotNow={() => {
              void workspace.handleSaveSnapshotNow();
            }}
            onTogglePlugin={purchases.handleTogglePlugin}
            onSaveCustomBankParser={purchases.handleSaveCustomBankParser}
            onRemoveCustomBankParser={purchases.handleRemoveCustomBankParser}
            onInstallSignedPack={purchases.handleInstallSignedPack}
            onRemoveSignedPack={purchases.handleRemoveSignedPack}
            onPinPublisherKey={purchases.handlePinPublisherKey}
            onRevokePublisherKey={purchases.handleRevokePublisherKey}
            onOpenAuditReport={() =>
              onApplyNavigationIntent({ section: 'reports', subTab: 'audit', nonce: Date.now() })
            }
            onEnqueueOutbox={onEnqueueOutbox}
            onExportBackup={workspace.handleDirectExportBackupJson}
            onResetDemo={() => {
              void workspace.handleResetDemo();
            }}
            onFactoryWipe={() => {
              void onFactoryWipe();
            }}
          />
        </ErrorBoundary>
      )}

      {activeNav === 'advisor' && canAccessNav(activeStaff?.role, 'advisor', roleMatrix) && (
        <ErrorBoundary sectionLabel="Automation Hub">
          <TaxAdvisorView
            state={state}
            language={language}
            {...(subTabProp ? { requestedSubTab: subTabProp } : {})}
            {...(focusProp ? { focusTarget: focusProp } : {})}
            snapshots={snapshots}
            onOpenGuide={onOpenGuide}
            onNavigate={(section, subTab) =>
              onApplyNavigationIntent({
                section,
                ...(subTab ? { subTab } : {}),
                nonce: Date.now(),
              })
            }
            onOpenDaybookClose={onOpenDaybookModal}
            onCreateRecurring={workspace.handleCreateRecurring}
            onToggleRecurring={workspace.handleToggleRecurring}
            onDeleteRecurring={workspace.handleDeleteRecurring}
            onPostRecurring={workspace.handlePostRecurring}
            onUpdateBackupPolicy={workspace.handleUpdateBackupPolicy}
            onSaveSnapshotNow={workspace.handleSaveSnapshotNow}
            onRestoreSnapshot={workspace.handleRestoreSnapshot}
            onExportBackupFile={workspace.handleDirectExportBackupJson}
          />
        </ErrorBoundary>
      )}

      {activeNav === 'operations' && (
        <ErrorBoundary sectionLabel="Plugins & Operations">
          <OperationsHubView
            state={state}
            language={language}
            activeStaffRole={activeStaff?.role ?? null}
            {...(roleMatrix ? { roleMatrix } : {})}
            {...(subTabProp ? { requestedSubTab: subTabProp } : {})}
            ops={verticalOps}
            onTogglePlugin={purchases.handleTogglePlugin}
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
            onFollowShortLink={onFollowShortLink}
          />
        </ErrorBoundary>
      )}
    </div>
    {showCommandPalette && (
      <CommandPalette
        open={showCommandPalette}
        onClose={onCloseCommandPalette}
        state={state}
        language={language}
        onNavigate={(section, subTab, focusId) =>
          onApplyNavigationIntent({
            section,
            ...(subTab ? { subTab } : {}),
            ...(focusId ? { focusId } : {}),
            nonce: Date.now(),
          })
        }
        onQuickAction={onQuickAction}
        onOpenNewInvoice={onOpenNewInvoice}
        onOpenDaybookClose={onOpenDaybookModal}
        onOpenHelp={onOpenHelpDrawer}
      />
    )}
  </Suspense>
);
