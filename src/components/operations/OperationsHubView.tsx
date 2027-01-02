import React, { lazy, Suspense, useEffect, useMemo, useState } from 'react';
import { resolveActiveDateAd } from '../../core/bikramSambat';
import { tx } from '../../core/i18n';
import { getEnabledPluginIds, getRegisteredPlugins } from '../../core/plugins/harness';
import {
  canPerformAction,
  isReadOnlyRole,
  type RolePermissionMatrix,
  type StaffRole,
} from '../../core/security';
import type { KoshLedgerState, Language } from '../../core/types';
import { getVerticalOps } from '../../core/verticals/storeHelpers';
import { buildPendingDraftCandidates } from '../../core/verticals/voucherBridge';
import type { useVerticalOpsActions } from '../../hooks/useVerticalOpsActions';
import { SegmentedTabs, StatusLabel } from '../ui';
import { BatchTraceabilityPanel } from './BatchTraceabilityPanel';
import { ConstructionProjectsPanel } from './ConstructionProjectsPanel';
import { DailyServicesPanel } from './DailyServicesPanel';
import { PetrolPumpPanel } from './PetrolPumpPanel';
import { PluginCatalogPanel } from './PluginCatalogPanel';
import { RestaurantOrdersPanel } from './RestaurantOrdersPanel';
import { VoucherDraftsPanel } from './VoucherDraftsPanel';

const B2bServiceWorkbenchPanel = lazy(() =>
  import('./B2bServiceWorkbenchPanel').then((m) => ({ default: m.B2bServiceWorkbenchPanel }))
);

export type OperationsTabId =
  | 'petrol'
  | 'construction'
  | 'restaurant'
  | 'batch'
  | 'services'
  | 'b2b'
  | 'drafts'
  | 'catalog';

const VALID_TABS: readonly OperationsTabId[] = [
  'petrol',
  'construction',
  'restaurant',
  'batch',
  'services',
  'b2b',
  'drafts',
  'catalog',
];

interface OperationsHubViewProps {
  state: KoshLedgerState;
  language: Language;
  activeStaffRole: StaffRole | null;
  roleMatrix?: RolePermissionMatrix;
  requestedSubTab?: string;
  ops: ReturnType<typeof useVerticalOpsActions>;
  onTogglePlugin: (pluginId: string, enabled: boolean) => void;
}

export const OperationsHubView: React.FC<OperationsHubViewProps> = ({
  state,
  language,
  activeStaffRole,
  roleMatrix,
  requestedSubTab,
  ops,
  onTogglePlugin,
}) => {
  const [activeTab, setActiveTab] = useState<OperationsTabId>(() =>
    requestedSubTab && VALID_TABS.includes(requestedSubTab as OperationsTabId)
      ? (requestedSubTab as OperationsTabId)
      : 'petrol'
  );

  useEffect(() => {
    if (requestedSubTab && VALID_TABS.includes(requestedSubTab as OperationsTabId)) {
      setActiveTab(requestedSubTab as OperationsTabId);
    }
  }, [requestedSubTab]);

  const vOps = useMemo(() => getVerticalOps(state), [state]);
  const drafts = useMemo(() => vOps.voucherDrafts ?? [], [vOps.voucherDrafts]);
  const pendingDraftCount = useMemo(
    () => drafts.filter((d) => d.status === 'PENDING').length,
    [drafts]
  );
  const unproposedCount = useMemo(
    () => buildPendingDraftCandidates(state).length,
    [state]
  );
  const activeDateAd = resolveActiveDateAd(state.company.activeDateAd);
  const globalReadOnly = Boolean(activeStaffRole && isReadOnlyRole(activeStaffRole));
  const canFuel = !globalReadOnly && canPerformAction(activeStaffRole, 'VERTICAL_FUEL_OPS', roleMatrix);
  const canProject = !globalReadOnly && canPerformAction(activeStaffRole, 'VERTICAL_PROJECT_OPS', roleMatrix);
  const canRestaurant = !globalReadOnly && canPerformAction(activeStaffRole, 'VERTICAL_RESTAURANT_OPS', roleMatrix);
  const canBatch = !globalReadOnly && canPerformAction(activeStaffRole, 'VERTICAL_BATCH_OPS', roleMatrix);
  const canServices = !globalReadOnly && canPerformAction(activeStaffRole, 'VERTICAL_SERVICE_OPS', roleMatrix);
  const canPostDraft = !globalReadOnly && canPerformAction(activeStaffRole, 'VERTICAL_POST_DRAFT', roleMatrix);
  const canConfigure = !globalReadOnly && canPerformAction(activeStaffRole, 'EDIT_COMPANY', roleMatrix);

  const totalPlugins = useMemo(() => getRegisteredPlugins([], state.company).length, [state.company]);
  const enabledPlugins = useMemo(() => getEnabledPluginIds(state.company).length, [state.company]);
  const draftBadgeCount = pendingDraftCount + unproposedCount;

  const tabs = [
    { id: 'petrol' as const, label: tx(language, 'Petrol & Fuel', 'पेट्रोल र इन्धन') },
    { id: 'construction' as const, label: tx(language, 'Construction Projects', 'निर्माण परियोजना') },
    { id: 'restaurant' as const, label: tx(language, 'Restaurant & KOT', 'रेस्टुरेन्ट र KOT') },
    { id: 'batch' as const, label: tx(language, 'Batch Tracking', 'ब्याच ट्रेसिङ') },
    { id: 'services' as const, label: tx(language, 'Daily Services (7)', 'दैनिक सेवा (७)') },
    { id: 'b2b' as const, label: tx(language, 'B2B Workbench', 'B2B कार्यक्षेत्र') },
    {
      id: 'drafts' as const,
      label:
        draftBadgeCount > 0
          ? tx(language, `Draft Vouchers (${draftBadgeCount})`, `ड्राफ्ट भौचर (${draftBadgeCount})`)
          : tx(language, 'Draft Vouchers', 'ड्राफ्ट भौचर'),
    },
    { id: 'catalog' as const, label: tx(language, `Plugins (${enabledPlugins}/${totalPlugins})`, `प्लगइन (${enabledPlugins}/${totalPlugins})`) },
  ];

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="text-lg font-semibold text-ink-primary">
            {tx(language, 'Daily Life Operations & Plugin Harness', 'दैनिक व्यवसाय अपरेसन र प्लगइन हार्नेस')}
          </h2>
          <p className="text-xs text-ink-muted mt-0.5">
            {tx(
              language,
              'Offline-first operational ledgers isolated from your sealed double-entry Trial Balance.',
              'अफलाइन संचालन अभिलेख — दोहोरो लेखा सन्तुलन (Dr = Cr) बाट पूर्ण सुरक्षित।'
            )}
          </p>
        </div>
        <div className="flex items-center gap-3">
          {globalReadOnly ? (
            <StatusLabel tone="caution" showIcon={false}>
              {tx(language, 'Read-only role', 'हेर्ने मात्र अनुमति')}
            </StatusLabel>
          ) : null}
          <StatusLabel tone="positive" showIcon>
            {tx(language, `${enabledPlugins}/${totalPlugins} plugins active`, `${enabledPlugins}/${totalPlugins} प्लगइन सक्रिय`)}
          </StatusLabel>
        </div>
      </div>

      <SegmentedTabs
        items={tabs}
        value={activeTab}
        onChange={setActiveTab}
        ariaLabel={tx(language, 'Operations verticals', 'व्यवसाय शाखा')}
      />

      {activeTab === 'petrol' && (
        <PetrolPumpPanel
          shifts={vOps.fuelShifts}
          fleetLogs={vOps.fleetFuelLogs}
          projects={vOps.projects}
          language={language}
          defaultOperator={state.company.operatorName}
          readOnly={!canFuel}
          onRecordShift={ops.handleRecordFuelShift}
          onRecordFleetLog={ops.handleRecordFleetFuel}
        />
      )}

      {activeTab === 'construction' && (
        <ConstructionProjectsPanel
          projects={vOps.projects}
          costs={vOps.projectCosts}
          musters={vOps.projectMusters}
          language={language}
          readOnly={!canProject}
          onCreateProject={ops.handleCreateProject}
          onAddBoq={ops.handleAddProjectBoq}
          onRecordCost={ops.handleRecordProjectCost}
          onRecordMuster={ops.handleRecordProjectMuster}
          onUpdateProject={ops.handleUpdateProject}
        />
      )}

      {activeTab === 'restaurant' && (
        <RestaurantOrdersPanel
          orders={vOps.restaurantOrders}
          language={language}
          readOnly={!canRestaurant}
          onCreateOrder={ops.handleCreateRestaurantOrder}
          onAdvanceOrder={ops.handleAdvanceRestaurantOrder}
        />
      )}

      {activeTab === 'batch' && (
        <BatchTraceabilityPanel
          records={vOps.batchTraces}
          activeDateAd={activeDateAd}
          language={language}
          readOnly={!canBatch}
          onRecordEvent={ops.handleRecordBatchEvent}
        />
      )}

      {activeTab === 'services' && (
        <DailyServicesPanel
          records={vOps.dailyRecords}
          language={language}
          readOnly={!canServices}
          onRecordEntry={ops.handleRecordDailyVertical}
          onUpdateStatus={ops.handleUpdateDailyVerticalStatus}
        />
      )}

      {activeTab === 'b2b' && (
        <Suspense fallback={<div className="p-4 text-xs text-ink-muted">{tx(language, 'Loading B2B workbench…', 'B2B कार्यक्षेत्र लोड हुँदै…')}</div>}>
          <B2bServiceWorkbenchPanel
            language={language}
            activeStaffRole={activeStaffRole}
            {...(roleMatrix ? { roleMatrix } : {})}
          />
        </Suspense>
      )}

      {activeTab === 'drafts' && (
        <VoucherDraftsPanel
          drafts={drafts}
          unproposedCount={unproposedCount}
          accounts={state.accounts}
          language={language}
          canPostDraft={canPostDraft}
          onProposeDrafts={ops.handleProposeVoucherDrafts}
          onApproveDraft={ops.handleApproveVoucherDraft}
          onDismissDraft={ops.handleDismissVoucherDraft}
        />
      )}

      {activeTab === 'catalog' && (
        <PluginCatalogPanel
          state={state}
          language={language}
          readOnly={!canConfigure}
          onTogglePlugin={onTogglePlugin}
          onSyncBusinessMode={ops.handleSyncBusinessMode}
          onJumpToTab={setActiveTab}
        />
      )}
    </div>
  );
};
