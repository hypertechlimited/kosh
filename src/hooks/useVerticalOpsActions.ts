import { tx } from '../core/i18n';
import { BUSINESS_MODE_PRESETS } from '../core/customization';
import { syncPluginsForBusinessMode } from '../core/plugins/harness';
import type {
  BusinessModePreset,
  DailyVerticalStatus,
  ProjectStatus,
  RestaurantOrderStatus,
} from '../core/types';
import {
  recordBatchTraceEvent,
  type RecordBatchEventInput,
} from '../core/verticals/batchTraceEngine';
import {
  addProjectBoqLine,
  createConstructionProject,
  recordProjectCost,
  recordProjectMuster,
  updateProjectStatusOrBilled,
  type AddProjectBoqInput,
  type CreateProjectInput,
  type RecordProjectCostInput,
  type RecordProjectMusterInput,
} from '../core/verticals/constructionEngine';
import {
  recordDailyVerticalEntry,
  updateDailyVerticalStatus,
  type RecordDailyVerticalInput,
} from '../core/verticals/dailyVerticalsEngine';
import {
  recordFleetFuelLog,
  recordFuelPumpShift,
  type RecordFleetFuelInput,
  type RecordFuelShiftInput,
} from '../core/verticals/petrolPumpEngine';
import {
  advanceRestaurantOrderStatus,
  createRestaurantOrder,
  type CreateRestaurantOrderInput,
} from '../core/verticals/restaurantEngine';
import {
  approveAndPostVoucherDraft,
  dismissVoucherDraft,
  generatePendingVoucherDrafts,
} from '../core/verticals/voucherBridge';
import type { RestrictedAction } from '../core/security';
import { assertHookMutable, type LedgerActionDeps } from './types';

export function useVerticalOpsActions(deps: LedgerActionDeps) {
  const {
    state,
    language,
    activeActorName,
    activeStaffRole,
    roleMatrix,
    commitState,
    withActiveActor,
    restoreCompanyOperator,
  } = deps;

  const actor = activeActorName ?? state.company.operatorName;

  const ensureAction = (action: RestrictedAction) => {
    assertHookMutable(activeStaffRole, language, action, roleMatrix);
  };

  const handleRecordFuelShift = (input: RecordFuelShiftInput) => {
    ensureAction('VERTICAL_FUEL_OPS');
    const res = recordFuelPumpShift(withActiveActor(state), { ...input, actor });
    commitState(
      restoreCompanyOperator(res.state, state),
      tx(language, `Logged fuel shift ${res.shift.shiftNo}`, `इन्धन सिफ्ट ${res.shift.shiftNo} दर्ता भयो`)
    );
  };

  const handleRecordFleetFuel = (input: RecordFleetFuelInput) => {
    ensureAction('VERTICAL_FUEL_OPS');
    const res = recordFleetFuelLog(withActiveActor(state), { ...input, actor });
    commitState(
      restoreCompanyOperator(res.state, state),
      tx(language, `Logged fuel entry ${res.entry.logNo}`, `सवारी इन्धन लग ${res.entry.logNo} दर्ता भयो`)
    );
  };

  const handleCreateProject = (input: CreateProjectInput) => {
    ensureAction('VERTICAL_PROJECT_OPS');
    const res = createConstructionProject(withActiveActor(state), { ...input, actor });
    commitState(
      restoreCompanyOperator(res.state, state),
      tx(language, `Created project ${res.project.code}`, `परियोजना ${res.project.code} थपियो`)
    );
  };

  const handleAddProjectBoq = (input: AddProjectBoqInput) => {
    ensureAction('VERTICAL_PROJECT_OPS');
    const res = addProjectBoqLine(withActiveActor(state), { ...input, actor });
    commitState(
      restoreCompanyOperator(res.state, state),
      tx(language, `Added BOQ ${res.line.code}`, `BOQ ${res.line.code} थपियो`)
    );
  };

  const handleRecordProjectCost = (input: RecordProjectCostInput) => {
    ensureAction('VERTICAL_PROJECT_OPS');
    const res = recordProjectCost(withActiveActor(state), { ...input, actor });
    commitState(
      restoreCompanyOperator(res.state, state),
      tx(language, `Recorded project cost ${res.cost.entryNo}`, `खर्च ${res.cost.entryNo} दर्ता भयो`)
    );
  };

  const handleRecordProjectMuster = (input: RecordProjectMusterInput) => {
    ensureAction('VERTICAL_PROJECT_OPS');
    const res = recordProjectMuster(withActiveActor(state), { ...input, actor });
    commitState(
      restoreCompanyOperator(res.state, state),
      tx(language, `Logged muster roll (${res.muster.workerCount} workers)`, `ज्याला दर्ता भयो (${res.muster.workerCount} जना)`)
    );
  };

  const handleUpdateProject = (input: { projectId: string; status?: ProjectStatus; addBilledAmount?: number }) => {
    ensureAction('VERTICAL_PROJECT_OPS');
    const next = updateProjectStatusOrBilled(withActiveActor(state), { ...input, actor });
    commitState(
      restoreCompanyOperator(next, state),
      tx(language, 'Updated project record.', 'परियोजना विवरण अद्यावधिक भयो।')
    );
  };

  const handleCreateRestaurantOrder = (input: CreateRestaurantOrderInput) => {
    ensureAction('VERTICAL_RESTAURANT_OPS');
    const res = createRestaurantOrder(withActiveActor(state), { ...input, actor });
    commitState(
      restoreCompanyOperator(res.state, state),
      tx(language, `Created ${res.order.orderNo} / ${res.order.kotNo}`, `${res.order.orderNo} / ${res.order.kotNo} बन्यो`)
    );
  };

  const handleAdvanceRestaurantOrder = (input: {
    orderId: string;
    nextStatus: RestaurantOrderStatus;
    paymentMode?: 'CASH' | 'BANK_QR' | 'UDHARO_CREDIT';
  }) => {
    ensureAction('VERTICAL_RESTAURANT_OPS');
    const res = advanceRestaurantOrderStatus(withActiveActor(state), { ...input, actor });
    commitState(
      restoreCompanyOperator(res.state, state),
      tx(language, `Order ${res.order.orderNo} → ${input.nextStatus}`, `अर्डर ${res.order.orderNo} → ${input.nextStatus}`)
    );
  };

  const handleRecordBatchEvent = (input: RecordBatchEventInput) => {
    ensureAction('VERTICAL_BATCH_OPS');
    const res = recordBatchTraceEvent(withActiveActor(state), { ...input, actor });
    commitState(
      restoreCompanyOperator(res.state, state),
      tx(language, `Logged batch event ${res.event.eventNo}`, `ब्याच घटना ${res.event.eventNo} दर्ता भयो`)
    );
  };

  const handleRecordDailyVertical = (input: RecordDailyVerticalInput) => {
    ensureAction('VERTICAL_SERVICE_OPS');
    const res = recordDailyVerticalEntry(withActiveActor(state), { ...input, actor });
    commitState(
      restoreCompanyOperator(res.state, state),
      tx(language, `Recorded ${res.record.recordNo}`, `${res.record.recordNo} दर्ता भयो`)
    );
  };

  const handleUpdateDailyVerticalStatus = (input: { recordId: string; status: DailyVerticalStatus }) => {
    ensureAction('VERTICAL_SERVICE_OPS');
    const next = updateDailyVerticalStatus(withActiveActor(state), { ...input, actor });
    commitState(
      restoreCompanyOperator(next, state),
      tx(language, `Updated status → ${input.status}`, `अवस्था अद्यावधिक भयो → ${input.status}`)
    );
  };

  const handleSyncBusinessMode = (mode: BusinessModePreset) => {
    ensureAction('EDIT_COMPANY');
    const profile = BUSINESS_MODE_PRESETS[mode];
    const res = syncPluginsForBusinessMode(
      withActiveActor(state),
      mode,
      profile.recommendedPluginIds,
      actor
    );
    commitState(
      restoreCompanyOperator(res.state, state),
      tx(
        language,
        `Applied ${profile.labelEn} (+${res.enabledAdded.length} / -${res.disabledRemoved.length})`,
        `${profile.labelNe} लागू भयो (+${res.enabledAdded.length} / -${res.disabledRemoved.length})`
      )
    );
  };

  const handleProposeVoucherDrafts = () => {
    ensureAction('VERTICAL_POST_DRAFT');
    const res = generatePendingVoucherDrafts(withActiveActor(state), { actor });
    if (res.created.length === 0) {
      commitState(
        state,
        tx(language, 'No new unposted records found.', 'नयाँ ड्राफ्ट योग्य अभिलेख भेटिएन।')
      );
      return 0;
    }
    commitState(
      restoreCompanyOperator(res.state, state),
      tx(
        language,
        `Proposed ${res.created.length} balanced draft voucher(s) for review.`,
        `${res.created.length} सन्तुलित ड्राफ्ट भौचर समीक्षाका लागि तयार भए।`
      )
    );
    return res.created.length;
  };

  const handleApproveVoucherDraft = (draftId: string) => {
    ensureAction('VERTICAL_POST_DRAFT');
    const res = approveAndPostVoucherDraft(withActiveActor(state), draftId, { actor });
    commitState(
      restoreCompanyOperator(res.state, state),
      tx(
        language,
        `Posted GL voucher ${res.voucherNo} from draft ${res.draft.draftNo}.`,
        `ड्राफ्ट ${res.draft.draftNo} बाट भौचर ${res.voucherNo} खातामा पोस्ट भयो।`
      )
    );
    return res.voucherNo;
  };

  const handleDismissVoucherDraft = (draftId: string, reason?: string) => {
    ensureAction('VERTICAL_POST_DRAFT');
    const res = dismissVoucherDraft(withActiveActor(state), draftId, { reason, actor });
    commitState(
      restoreCompanyOperator(res.state, state),
      tx(
        language,
        `Dismissed draft ${res.draft.draftNo}.`,
        `ड्राफ्ट ${res.draft.draftNo} अस्वीकृत गरियो।`
      )
    );
  };

  return {
    handleRecordFuelShift,
    handleRecordFleetFuel,
    handleCreateProject,
    handleAddProjectBoq,
    handleRecordProjectCost,
    handleRecordProjectMuster,
    handleUpdateProject,
    handleCreateRestaurantOrder,
    handleAdvanceRestaurantOrder,
    handleRecordBatchEvent,
    handleRecordDailyVertical,
    handleUpdateDailyVerticalStatus,
    handleSyncBusinessMode,
    handleProposeVoucherDrafts,
    handleApproveVoucherDraft,
    handleDismissVoucherDraft,
  };
}
