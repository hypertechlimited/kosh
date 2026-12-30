import { adToBs, resolveActiveDateAd } from '../bikramSambat';
import { fromPaisa, roundNpr, toPaisa } from '../money';
import type {
  ConstructionProject,
  KoshLedgerState,
  ProjectBoqLine,
  ProjectCostCategory,
  ProjectCostEntry,
  ProjectMusterEntry,
  ProjectStatus,
} from '../types';
import { commitVerticalOps, getVerticalOps, nextVerticalSeq } from './storeHelpers';

export interface CreateProjectInput {
  code?: string;
  name: string;
  clientName: string;
  location: string;
  contractValue: number;
  budgetAmount: number;
  startDateBs?: string;
  targetEndDateBs?: string;
  dateAd?: string;
  actor?: string;
  timestampIso?: string;
}

export interface AddProjectBoqInput {
  projectId: string;
  code: string;
  description: string;
  unit: string;
  plannedQty: number;
  unitRate: number;
  actor?: string;
  timestampIso?: string;
}

export interface RecordProjectCostInput {
  projectId: string;
  dateAd?: string;
  category: ProjectCostCategory;
  description: string;
  vendorOrParty?: string;
  quantity: number;
  unit: string;
  unitRate: number;
  batchNo?: string;
  billRef?: string;
  actor?: string;
  timestampIso?: string;
}

export interface RecordProjectMusterInput {
  projectId: string;
  dateAd?: string;
  crewLabel: string;
  workerCount: number;
  dailyWageRate: number;
  overtimeAmount?: number;
  paidStatus: 'PAID' | 'PAYABLE';
  actor?: string;
  timestampIso?: string;
}

export interface ProjectFinancialSummary {
  project: ConstructionProject;
  costByCategory: Record<ProjectCostCategory, number>;
  directCostTotal: number;
  laborMusterTotal: number;
  totalSpent: number;
  remainingBudget: number;
  budgetBurnPct: number;
  boqPlannedTotal: number;
  boqCompletedTotal: number;
  boqCompletionPct: number;
  unbilledEarnedValue: number;
  isOverBudget: boolean;
  isNearBudget: boolean;
}

export function createConstructionProject(
  state: KoshLedgerState,
  input: CreateProjectInput
): { state: KoshLedgerState; project: ConstructionProject } {
  const name = input.name.trim();
  if (!name) throw new Error('Project name is required.');
  if (!Number.isFinite(input.budgetAmount) || input.budgetAmount <= 0) {
    throw new Error('Project budget must be greater than zero.');
  }

  const dateAd = resolveActiveDateAd(input.dateAd ?? state.company.activeDateAd);
  const dateBs = adToBs(dateAd).formatted;
  const store = getVerticalOps(state);
  const seqRes = nextVerticalSeq(store.nextSeq, 'PROJECT');
  const code = (input.code?.trim() || `PRJ-${String(seqRes.seq).padStart(3, '0')}`).toUpperCase();

  const project: ConstructionProject = {
    id: `prj_${seqRes.seq}_${dateAd.replace(/-/g, '')}`,
    code,
    name,
    clientName: input.clientName.trim() || 'Internal Client',
    location: input.location.trim() || 'Site',
    contractValue: roundNpr(Math.max(0, input.contractValue)),
    budgetAmount: roundNpr(input.budgetAmount),
    billedAmount: 0,
    startDateBs: input.startDateBs?.trim() || dateBs,
    ...(input.targetEndDateBs?.trim() ? { targetEndDateBs: input.targetEndDateBs.trim() } : {}),
    status: 'ACTIVE',
    boqLines: [],
    createdAtIso: input.timestampIso ?? new Date().toISOString(),
  };

  return {
    project,
    state: commitVerticalOps(
      state,
      { ...store, projects: [project, ...store.projects], nextSeq: seqRes.updated },
      {
        entityRef: code,
        summary: `Created project ${code} — ${name}`,
        payload: { code, name, budgetAmount: project.budgetAmount, contractValue: project.contractValue },
        dateAd,
        actor: input.actor,
        timestampIso: input.timestampIso,
      }
    ),
  };
}

export function updateProjectStatusOrBilled(
  state: KoshLedgerState,
  input: { projectId: string; status?: ProjectStatus; addBilledAmount?: number; actor?: string }
): KoshLedgerState {
  const store = getVerticalOps(state);
  const target = store.projects.find((p) => p.id === input.projectId);
  if (!target) throw new Error('Project not found.');
  const addBilled =
    typeof input.addBilledAmount === 'number' && Number.isFinite(input.addBilledAmount) && input.addBilledAmount > 0
      ? input.addBilledAmount
      : 0;
  const updated: ConstructionProject = {
    ...target,
    ...(input.status ? { status: input.status } : {}),
    billedAmount: fromPaisa(toPaisa(target.billedAmount) + toPaisa(addBilled)),
  };
  return commitVerticalOps(
    state,
    { ...store, projects: store.projects.map((p) => (p.id === target.id ? updated : p)) },
    {
      entityRef: target.code,
      summary: `Updated project ${target.code} (${updated.status}, billed NPR ${updated.billedAmount.toFixed(2)})`,
      payload: { code: target.code, status: updated.status, billedAmount: updated.billedAmount },
      actor: input.actor,
    }
  );
}

export function addProjectBoqLine(
  state: KoshLedgerState,
  input: AddProjectBoqInput
): { state: KoshLedgerState; line: ProjectBoqLine } {
  const store = getVerticalOps(state);
  const target = store.projects.find((p) => p.id === input.projectId);
  if (!target) throw new Error('Project not found.');
  if (!input.description.trim()) throw new Error('BOQ description is required.');
  if (!Number.isFinite(input.plannedQty) || input.plannedQty <= 0) {
    throw new Error('Planned quantity must be greater than zero.');
  }

  const line: ProjectBoqLine = {
    id: `boq_${target.boqLines.length + 1}_${input.code.trim().toLowerCase().replace(/[^a-z0-9]/g, '') || 'item'}`,
    code: (input.code.trim() || `BOQ-${target.boqLines.length + 1}`).toUpperCase(),
    description: input.description.trim(),
    unit: input.unit.trim() || 'Unit',
    plannedQty: roundNpr(input.plannedQty),
    completedQty: 0,
    unitRate: roundNpr(Math.max(0, input.unitRate)),
  };

  const updatedProject: ConstructionProject = {
    ...target,
    boqLines: [...target.boqLines, line],
  };

  return {
    line,
    state: commitVerticalOps(
      state,
      { ...store, projects: store.projects.map((p) => (p.id === target.id ? updatedProject : p)) },
      {
        entityRef: `${target.code}:${line.code}`,
        summary: `Added BOQ ${line.code} to ${target.code}`,
        payload: { projectCode: target.code, boqCode: line.code, plannedQty: line.plannedQty },
        actor: input.actor,
        timestampIso: input.timestampIso,
      }
    ),
  };
}

export function recordProjectCost(
  state: KoshLedgerState,
  input: RecordProjectCostInput
): { state: KoshLedgerState; cost: ProjectCostEntry } {
  const store = getVerticalOps(state);
  const project = store.projects.find((p) => p.id === input.projectId);
  if (!project) throw new Error('Project not found.');
  if (!input.description.trim()) throw new Error('Cost description is required.');
  if (!Number.isFinite(input.quantity) || input.quantity <= 0) {
    throw new Error('Quantity must be greater than zero.');
  }
  if (!Number.isFinite(input.unitRate) || input.unitRate < 0) {
    throw new Error('Unit rate cannot be negative.');
  }

  const dateAd = resolveActiveDateAd(input.dateAd ?? state.company.activeDateAd);
  const dateBs = adToBs(dateAd).formatted;
  const seqRes = nextVerticalSeq(store.nextSeq, 'PROJECT_COST');
  const entryNo = `PC-${String(seqRes.seq).padStart(4, '0')}`;
  const quantity = roundNpr(input.quantity);
  const unitRate = roundNpr(input.unitRate);
  const totalCost = fromPaisa(Math.round(toPaisa(quantity) * unitRate));

  const cost: ProjectCostEntry = {
    id: `pc_${seqRes.seq}_${dateAd.replace(/-/g, '')}`,
    projectId: project.id,
    entryNo,
    dateAd,
    dateBs,
    category: input.category,
    description: input.description.trim(),
    ...(input.vendorOrParty?.trim() ? { vendorOrParty: input.vendorOrParty.trim() } : {}),
    quantity,
    unit: input.unit.trim() || 'Unit',
    unitRate,
    totalCost,
    ...(input.batchNo?.trim() ? { batchNo: input.batchNo.trim().toUpperCase() } : {}),
    ...(input.billRef?.trim() ? { billRef: input.billRef.trim() } : {}),
    createdAtIso: input.timestampIso ?? new Date().toISOString(),
  };

  return {
    cost,
    state: commitVerticalOps(
      state,
      { ...store, projectCosts: [cost, ...store.projectCosts], nextSeq: seqRes.updated },
      {
        entityRef: entryNo,
        summary: `Logged ${input.category} cost ${entryNo} on ${project.code} (NPR ${totalCost.toFixed(2)})`,
        payload: { entryNo, projectCode: project.code, category: input.category, totalCost },
        dateAd,
        actor: input.actor,
        timestampIso: input.timestampIso,
      }
    ),
  };
}

export function recordProjectMuster(
  state: KoshLedgerState,
  input: RecordProjectMusterInput
): { state: KoshLedgerState; muster: ProjectMusterEntry } {
  const store = getVerticalOps(state);
  const project = store.projects.find((p) => p.id === input.projectId);
  if (!project) throw new Error('Project not found.');
  if (!Number.isFinite(input.workerCount) || input.workerCount <= 0) {
    throw new Error('Worker headcount must be at least 1.');
  }
  if (!Number.isFinite(input.dailyWageRate) || input.dailyWageRate <= 0) {
    throw new Error('Daily wage rate must be greater than zero.');
  }

  const dateAd = resolveActiveDateAd(input.dateAd ?? state.company.activeDateAd);
  const dateBs = adToBs(dateAd).formatted;
  const seqRes = nextVerticalSeq(store.nextSeq, 'PROJECT_MUSTER');
  const overtimeAmount = roundNpr(Math.max(0, input.overtimeAmount ?? 0));
  const totalWage = fromPaisa(
    Math.round(toPaisa(input.dailyWageRate) * input.workerCount) + toPaisa(overtimeAmount)
  );

  const muster: ProjectMusterEntry = {
    id: `pm_${seqRes.seq}_${dateAd.replace(/-/g, '')}`,
    projectId: project.id,
    dateAd,
    dateBs,
    crewLabel: input.crewLabel.trim() || 'Site Crew',
    workerCount: Math.round(input.workerCount),
    dailyWageRate: roundNpr(input.dailyWageRate),
    overtimeAmount,
    totalWage,
    paidStatus: input.paidStatus,
    createdAtIso: input.timestampIso ?? new Date().toISOString(),
  };

  return {
    muster,
    state: commitVerticalOps(
      state,
      { ...store, projectMusters: [muster, ...store.projectMusters], nextSeq: seqRes.updated },
      {
        entityRef: `${project.code}:M-${seqRes.seq}`,
        summary: `Logged muster roll on ${project.code} (${muster.workerCount} workers · NPR ${totalWage.toFixed(2)})`,
        payload: { projectCode: project.code, workerCount: muster.workerCount, totalWage },
        dateAd,
        actor: input.actor,
        timestampIso: input.timestampIso,
      }
    ),
  };
}

export function summarizeProject(
  project: ConstructionProject,
  costs: readonly ProjectCostEntry[],
  musters: readonly ProjectMusterEntry[]
): ProjectFinancialSummary {
  const costByCategory: Record<ProjectCostCategory, number> = {
    MATERIAL: 0,
    FUEL: 0,
    LABOR: 0,
    EQUIPMENT: 0,
    SUBCONTRACT: 0,
    OVERHEAD: 0,
  };

  let directCostPaisa = 0;
  for (const c of costs) {
    if (c.projectId !== project.id) continue;
    directCostPaisa += toPaisa(c.totalCost);
    costByCategory[c.category] = roundNpr(costByCategory[c.category] + c.totalCost);
  }

  let laborMusterPaisa = 0;
  for (const m of musters) {
    if (m.projectId !== project.id) continue;
    laborMusterPaisa += toPaisa(m.totalWage);
    costByCategory.LABOR = roundNpr(costByCategory.LABOR + m.totalWage);
  }

  const totalSpentPaisa = directCostPaisa + laborMusterPaisa;
  const budgetPaisa = toPaisa(project.budgetAmount);
  const totalSpent = fromPaisa(totalSpentPaisa);
  const remainingBudget = fromPaisa(budgetPaisa - totalSpentPaisa);
  const budgetBurnPct =
    budgetPaisa > 0 ? Math.round((totalSpentPaisa / budgetPaisa) * 1000) / 10 : 0;

  let boqPlannedPaisa = 0;
  let boqCompletedPaisa = 0;
  for (const line of project.boqLines) {
    boqPlannedPaisa += Math.round(toPaisa(line.plannedQty) * line.unitRate);
    boqCompletedPaisa += Math.round(toPaisa(line.completedQty) * line.unitRate);
  }
  const boqCompletionPct =
    boqPlannedPaisa > 0 ? Math.round((boqCompletedPaisa / boqPlannedPaisa) * 1000) / 10 : 0;

  const earnedValue = boqCompletedPaisa > 0 ? fromPaisa(boqCompletedPaisa) : totalSpent;
  const unbilledEarnedValue = roundNpr(Math.max(0, earnedValue - project.billedAmount));

  return {
    project,
    costByCategory,
    directCostTotal: fromPaisa(directCostPaisa),
    laborMusterTotal: fromPaisa(laborMusterPaisa),
    totalSpent,
    remainingBudget,
    budgetBurnPct,
    boqPlannedTotal: fromPaisa(boqPlannedPaisa),
    boqCompletedTotal: fromPaisa(boqCompletedPaisa),
    boqCompletionPct,
    unbilledEarnedValue,
    isOverBudget: totalSpentPaisa > budgetPaisa,
    isNearBudget: budgetBurnPct >= 85,
  };
}
