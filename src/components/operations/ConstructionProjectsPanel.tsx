import React, { useMemo, useState } from 'react';
import { FolderKanban, Plus, Users } from 'lucide-react';
import { formatNpr } from '../../core/bikramSambat';
import { tx } from '../../core/i18n';
import type {
  ConstructionProject,
  Language,
  ProjectCostCategory,
  ProjectCostEntry,
  ProjectMusterEntry,
  ProjectStatus,
} from '../../core/types';
import {
  summarizeProject,
  type AddProjectBoqInput,
  type CreateProjectInput,
  type RecordProjectCostInput,
  type RecordProjectMusterInput,
} from '../../core/verticals/constructionEngine';
import {
  Button,
  DataTable,
  Modal,
  SegmentedTabs,
  SelectField,
  StatusLabel,
  TextField,
  type DataTableColumn,
} from '../ui';

interface ConstructionProjectsPanelProps {
  projects: readonly ConstructionProject[];
  costs: readonly ProjectCostEntry[];
  musters: readonly ProjectMusterEntry[];
  language: Language;
  readOnly: boolean;
  onCreateProject: (input: CreateProjectInput) => void;
  onAddBoq: (input: AddProjectBoqInput) => void;
  onRecordCost: (input: RecordProjectCostInput) => void;
  onRecordMuster: (input: RecordProjectMusterInput) => void;
  onUpdateProject: (input: { projectId: string; status?: ProjectStatus; addBilledAmount?: number }) => void;
}

const CATEGORIES: ProjectCostCategory[] = [
  'MATERIAL',
  'FUEL',
  'LABOR',
  'EQUIPMENT',
  'SUBCONTRACT',
  'OVERHEAD',
];

export const ConstructionProjectsPanel: React.FC<ConstructionProjectsPanelProps> = ({
  projects,
  costs,
  musters,
  language,
  readOnly,
  onCreateProject,
  onAddBoq,
  onRecordCost,
  onRecordMuster,
  onUpdateProject,
}) => {
  const [selectedId, setSelectedId] = useState<string>('');
  const [subView, setSubView] = useState<'costs' | 'muster' | 'boq'>('costs');
  const [showNewModal, setShowNewModal] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // New project form
  const [pName, setPName] = useState('');
  const [pClient, setPClient] = useState('');
  const [pLocation, setPLocation] = useState('');
  const [pContract, setPContract] = useState('5000000');
  const [pBudget, setPBudget] = useState('4200000');

  // Cost form
  const [category, setCategory] = useState<ProjectCostCategory>('MATERIAL');
  const [costDesc, setCostDesc] = useState('');
  const [vendor, setVendor] = useState('');
  const [qty, setQty] = useState('1');
  const [unit, setUnit] = useState('Bags');
  const [rate, setRate] = useState('');
  const [batchNo, setBatchNo] = useState('');

  // Muster form
  const [crewLabel, setCrewLabel] = useState('Mason & Helper Crew');
  const [workerCount, setWorkerCount] = useState('8');
  const [dailyWage, setDailyWage] = useState('1100');
  const [overtime, setOvertime] = useState('0');
  const [paidStatus, setPaidStatus] = useState<'PAID' | 'PAYABLE'>('PAYABLE');

  // BOQ form
  const [boqCode, setBoqCode] = useState('');
  const [boqDesc, setBoqDesc] = useState('');
  const [boqUnit, setBoqUnit] = useState('Cu.m');
  const [boqQty, setBoqQty] = useState('10');
  const [boqRate, setBoqRate] = useState('12000');

  const activeProject = projects.find((p) => p.id === selectedId) ?? projects[0] ?? null;

  const projectSummary = useMemo(
    () => (activeProject ? summarizeProject(activeProject, costs, musters) : null),
    [activeProject, costs, musters]
  );

  const projectCosts = useMemo(
    () => (activeProject ? costs.filter((c) => c.projectId === activeProject.id) : []),
    [activeProject, costs]
  );
  const projectMusters = useMemo(
    () => (activeProject ? musters.filter((m) => m.projectId === activeProject.id) : []),
    [activeProject, musters]
  );

  const handleCreateSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    try {
      onCreateProject({
        name: pName,
        clientName: pClient,
        location: pLocation,
        contractValue: Number(pContract) || 0,
        budgetAmount: Number(pBudget),
      });
      setPName('');
      setPClient('');
      setPLocation('');
      setShowNewModal(false);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not create project.');
    }
  };

  const handleCostSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeProject) return;
    setError(null);
    try {
      onRecordCost({
        projectId: activeProject.id,
        category,
        description: costDesc,
        vendorOrParty: vendor || undefined,
        quantity: Number(qty),
        unit,
        unitRate: Number(rate) || 0,
        batchNo: batchNo || undefined,
      });
      setCostDesc('');
      setVendor('');
      setRate('');
      setBatchNo('');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not record cost.');
    }
  };

  const handleMusterSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeProject) return;
    setError(null);
    try {
      onRecordMuster({
        projectId: activeProject.id,
        crewLabel,
        workerCount: Number(workerCount),
        dailyWageRate: Number(dailyWage),
        overtimeAmount: Number(overtime) || 0,
        paidStatus,
      });
      setOvertime('0');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not record muster roll.');
    }
  };

  const handleBoqSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeProject) return;
    setError(null);
    try {
      onAddBoq({
        projectId: activeProject.id,
        code: boqCode || `BOQ-${activeProject.boqLines.length + 1}`,
        description: boqDesc,
        unit: boqUnit,
        plannedQty: Number(boqQty),
        unitRate: Number(boqRate) || 0,
      });
      setBoqCode('');
      setBoqDesc('');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not add BOQ item.');
    }
  };

  const costColumns: DataTableColumn<ProjectCostEntry>[] = [
    {
      key: 'entry',
      header: tx(language, 'Entry', 'विवरण'),
      primary: true,
      cell: (r) => (
        <div className="space-y-0.5">
          <div className="font-medium text-ink-primary">{r.description}</div>
          <div className="text-xs text-ink-muted font-mono">
            {r.entryNo} · {r.dateBs}{r.vendorOrParty ? ` · ${r.vendorOrParty}` : ''}{r.batchNo ? ` · Lot ${r.batchNo}` : ''}
          </div>
        </div>
      ),
    },
    { key: 'cat', header: tx(language, 'Category', 'शीर्षक'), cell: (r) => r.category },
    {
      key: 'qty',
      header: tx(language, 'Qty', 'परिमाण'),
      align: 'right',
      numeric: true,
      cell: (r) => `${r.quantity} ${r.unit}`,
    },
    {
      key: 'total',
      header: tx(language, 'Total NPR', 'जम्मा रकम'),
      align: 'right',
      numeric: true,
      cell: (r) => formatNpr(r.totalCost),
    },
  ];

  const musterColumns: DataTableColumn<ProjectMusterEntry>[] = [
    {
      key: 'crew',
      header: tx(language, 'Crew', 'टोली'),
      primary: true,
      cell: (r) => (
        <div className="space-y-0.5">
          <div className="font-medium text-ink-primary">{r.crewLabel}</div>
          <div className="text-xs text-ink-muted">{r.dateBs}</div>
        </div>
      ),
    },
    { key: 'workers', header: tx(language, 'Workers', 'कामदार'), align: 'right', numeric: true, cell: (r) => r.workerCount },
    { key: 'wage', header: tx(language, 'Total Wage', 'जम्मा ज्याला'), align: 'right', numeric: true, cell: (r) => formatNpr(r.totalWage) },
    {
      key: 'status',
      header: tx(language, 'Status', 'स्थिति'),
      align: 'right',
      cell: (r) => (
        <StatusLabel tone={r.paidStatus === 'PAID' ? 'positive' : 'caution'} showIcon={false}>
          {r.paidStatus}
        </StatusLabel>
      ),
    },
  ];

  const burnPct = projectSummary ? Math.min(100, Math.max(0, projectSummary.budgetBurnPct)) : 0;

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div className="min-w-[240px] flex-1 max-w-md">
          <SelectField
            label={tx(language, 'Active Construction Project', 'हालको निर्माण परियोजना')}
            value={activeProject?.id ?? ''}
            onChange={(e) => setSelectedId(e.target.value)}
            disabled={projects.length === 0}
          >
            {projects.length === 0 ? (
              <option value="">{tx(language, 'No projects yet', 'कुनै परियोजना छैन')}</option>
            ) : (
              projects.map((p) => (
                <option key={p.id} value={p.id}>{p.code} — {p.name} ({p.status})</option>
              ))
            )}
          </SelectField>
        </div>
        {!readOnly ? (
          <Button size="sm" onClick={() => setShowNewModal(true)}>
            <Plus className="w-4 h-4" aria-hidden="true" />
            {tx(language, 'New Project', 'नयाँ परियोजना')}
          </Button>
        ) : null}
      </div>

      {error ? (
        <div role="alert" className="rounded-md border border-rose-300 bg-rose-50 dark:bg-rose-950/30 dark:border-rose-800 px-3 py-2 text-xs text-status-critical">
          {error}
        </div>
      ) : null}

      {activeProject && projectSummary ? (
        <div className="space-y-4">
          {/* Project Health Card */}
          <div className="rounded-lg border border-border-hairline bg-surface-panel p-4 space-y-3">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <div className="flex items-center gap-2">
                  <span className="font-mono text-xs text-ink-muted">{activeProject.code}</span>
                  <StatusLabel
                    tone={
                      projectSummary.isOverBudget
                        ? 'critical'
                        : projectSummary.isNearBudget
                          ? 'caution'
                          : 'positive'
                    }
                    showIcon={false}
                  >
                    {projectSummary.isOverBudget
                      ? tx(language, 'Over budget', 'बजेट नाघ्यो')
                      : projectSummary.isNearBudget
                        ? tx(language, 'Near budget', 'बजेट नजिक')
                        : activeProject.status}
                  </StatusLabel>
                </div>
                <h3 className="text-base font-semibold text-ink-primary mt-0.5">{activeProject.name}</h3>
                <p className="text-xs text-ink-muted">{activeProject.clientName} · {activeProject.location} · {tx(language, 'Started', 'सुरु')} {activeProject.startDateBs}</p>
              </div>
              {!readOnly && activeProject.status !== 'COMPLETED' ? (
                <Button
                  size="xs"
                  variant="secondary"
                  onClick={() => onUpdateProject({ projectId: activeProject.id, status: 'COMPLETED' })}
                >
                  {tx(language, 'Mark Completed', 'सम्पन्न गर्नुहोस्')}
                </Button>
              ) : null}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 pt-1">
              <div>
                <p className="text-xs text-ink-muted">{tx(language, 'Budget', 'बजेट')}</p>
                <p className="text-sm font-semibold font-mono tabular-nums text-ink-primary">{formatNpr(activeProject.budgetAmount)}</p>
              </div>
              <div>
                <p className="text-xs text-ink-muted">{tx(language, 'Total Spent', 'जम्मा खर्च')}</p>
                <p className="text-sm font-semibold font-mono tabular-nums text-ink-primary">{formatNpr(projectSummary.totalSpent)}</p>
              </div>
              <div>
                <p className="text-xs text-ink-muted">{tx(language, 'Remaining', 'बाँकी बजेट')}</p>
                <p className="text-sm font-semibold font-mono tabular-nums text-ink-primary">{formatNpr(projectSummary.remainingBudget)}</p>
              </div>
              <div>
                <p className="text-xs text-ink-muted">{tx(language, 'Unbilled Value', 'बिल नभएको रकम')}</p>
                <p className="text-sm font-semibold font-mono tabular-nums text-ink-primary">{formatNpr(projectSummary.unbilledEarnedValue)}</p>
              </div>
            </div>

            <div className="space-y-1">
              <div className="flex justify-between text-xs text-ink-muted">
                <span>{tx(language, 'Budget burn', 'बजेट उपयोग')}</span>
                <span className="font-mono tabular-nums">{projectSummary.budgetBurnPct.toFixed(1)}%</span>
              </div>
              <div className="h-2 w-full rounded bg-slate-200 dark:bg-slate-800 overflow-hidden">
                <div
                  className={`h-full transition-all duration-300 ${
                    projectSummary.isOverBudget
                      ? 'bg-rose-600'
                      : projectSummary.isNearBudget
                        ? 'bg-amber-600'
                        : 'bg-slate-900 dark:bg-slate-200'
                  }`}
                  style={{ width: `${burnPct}%` }}
                />
              </div>
            </div>
          </div>

          <SegmentedTabs
            variant="segmented"
            value={subView}
            onChange={setSubView}
            items={[
              { id: 'costs', label: tx(language, 'Costs & Materials', 'खर्च र सामग्री') },
              { id: 'muster', label: tx(language, 'Labor Muster Roll', 'दैनिक ज्याला') },
              { id: 'boq', label: tx(language, 'BOQ Schedule', 'BOQ विवरण') },
            ]}
          />

          {subView === 'costs' ? (
            <div className="space-y-4">
              {!readOnly ? (
                <form onSubmit={handleCostSubmit} className="rounded-lg border border-border-hairline bg-surface-panel p-4 space-y-3">
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                    <SelectField label={tx(language, 'Category', 'शीर्षक')} value={category} onChange={(e) => setCategory(e.target.value as ProjectCostCategory)}>
                      {CATEGORIES.map((c) => <option key={c} value={c}>{c}</option>)}
                    </SelectField>
                    <TextField wrapperClassName="sm:col-span-2" label={tx(language, 'Description', 'विवरण')} value={costDesc} onChange={(e) => setCostDesc(e.target.value)} placeholder={tx(language, 'OPC Cement 53 Grade, Excavator diesel...', 'सिमेन्ट, डण्डी, डीजल...')} required />
                    <TextField label={tx(language, 'Vendor / Supplier', 'आपूर्तिकर्ता')} value={vendor} onChange={(e) => setVendor(e.target.value)} />
                    <TextField label={tx(language, 'Qty', 'परिमाण')} type="number" step="0.01" value={qty} onChange={(e) => setQty(e.target.value)} required />
                    <TextField label={tx(language, 'Unit', 'एकाइ')} value={unit} onChange={(e) => setUnit(e.target.value)} required />
                    <TextField label={tx(language, 'Unit Rate (NPR)', 'दर (NPR)')} type="number" step="0.01" value={rate} onChange={(e) => setRate(e.target.value)} required />
                    <TextField label={tx(language, 'Batch / Lot (opt)', 'ब्याच नं. (ऐच्छिक)')} value={batchNo} onChange={(e) => setBatchNo(e.target.value)} />
                  </div>
                  <div className="flex justify-end">
                    <Button type="submit" size="sm">
                      <Plus className="w-4 h-4" aria-hidden="true" />
                      {tx(language, 'Add Project Cost', 'खर्च दर्ता गर्नुहोस्')}
                    </Button>
                  </div>
                </form>
              ) : null}
              <div className="rounded-lg border border-border-hairline bg-surface-panel overflow-hidden">
                <DataTable columns={costColumns} rows={projectCosts} rowKey={(r) => r.id} emptyTitle={tx(language, 'No costs logged for this site', 'यस साइटमा कुनै खर्च छैन')} />
              </div>
            </div>
          ) : null}

          {subView === 'muster' ? (
            <div className="space-y-4">
              {!readOnly ? (
                <form onSubmit={handleMusterSubmit} className="rounded-lg border border-border-hairline bg-surface-panel p-4 space-y-3">
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
                    <TextField wrapperClassName="lg:col-span-2" label={tx(language, 'Crew / Trade', 'कामदार टोली')} value={crewLabel} onChange={(e) => setCrewLabel(e.target.value)} required />
                    <TextField label={tx(language, 'Headcount', 'संख्या')} type="number" value={workerCount} onChange={(e) => setWorkerCount(e.target.value)} required />
                    <TextField label={tx(language, 'Daily Wage', 'दैनिक ज्याला')} type="number" step="1" value={dailyWage} onChange={(e) => setDailyWage(e.target.value)} required />
                    <SelectField label={tx(language, 'Paid Status', 'भुक्तानी स्थिति')} value={paidStatus} onChange={(e) => setPaidStatus(e.target.value as 'PAID' | 'PAYABLE')}>
                      <option value="PAYABLE">Payable</option>
                      <option value="PAID">Paid</option>
                    </SelectField>
                    <TextField label={tx(language, 'Overtime (NPR)', 'ओभरटाइम')} type="number" step="1" value={overtime} onChange={(e) => setOvertime(e.target.value)} />
                  </div>
                  <div className="flex justify-end">
                    <Button type="submit" size="sm">
                      <Users className="w-4 h-4" aria-hidden="true" />
                      {tx(language, 'Record Muster Roll', 'ज्याला दर्ता गर्नुहोस्')}
                    </Button>
                  </div>
                </form>
              ) : null}
              <div className="rounded-lg border border-border-hairline bg-surface-panel overflow-hidden">
                <DataTable columns={musterColumns} rows={projectMusters} rowKey={(r) => r.id} emptyTitle={tx(language, 'No muster rolls yet', 'कुनै ज्याला अभिलेख छैन')} />
              </div>
            </div>
          ) : null}

          {subView === 'boq' ? (
            <div className="space-y-4">
              {!readOnly ? (
                <form onSubmit={handleBoqSubmit} className="rounded-lg border border-border-hairline bg-surface-panel p-4 space-y-3">
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
                    <TextField label={tx(language, 'Code', 'कोड')} value={boqCode} onChange={(e) => setBoqCode(e.target.value)} placeholder="BOQ-01" />
                    <TextField wrapperClassName="lg:col-span-2" label={tx(language, 'Item Description', 'कार्य विवरण')} value={boqDesc} onChange={(e) => setBoqDesc(e.target.value)} placeholder={tx(language, 'RCC Slab M25 pouring', 'RCC ढलान M25')} required />
                    <TextField label={tx(language, 'Unit', 'एकाइ')} value={boqUnit} onChange={(e) => setBoqUnit(e.target.value)} required />
                    <TextField label={tx(language, 'Planned Qty', 'योजना परिमाण')} type="number" step="0.01" value={boqQty} onChange={(e) => setBoqQty(e.target.value)} required />
                    <TextField label={tx(language, 'Unit Rate (NPR)', 'दर (NPR)')} type="number" step="0.01" value={boqRate} onChange={(e) => setBoqRate(e.target.value)} required />
                  </div>
                  <div className="flex justify-end">
                    <Button type="submit" size="sm">
                      <Plus className="w-4 h-4" aria-hidden="true" />
                      {tx(language, 'Add BOQ Line', 'BOQ थप्नुहोस्')}
                    </Button>
                  </div>
                </form>
              ) : null}
              <div className="rounded-lg border border-border-hairline bg-surface-panel overflow-hidden">
                <DataTable
                  columns={[
                    { key: 'code', header: 'BOQ', primary: true, cell: (l) => <span className="font-mono font-semibold text-ink-primary">{l.code} — {l.description}</span> },
                    { key: 'qty', header: tx(language, 'Planned', 'योजना'), align: 'right', numeric: true, cell: (l) => `${l.plannedQty} ${l.unit}` },
                    { key: 'rate', header: tx(language, 'Rate', 'दर'), align: 'right', numeric: true, cell: (l) => formatNpr(l.unitRate) },
                    { key: 'amt', header: tx(language, 'Value', 'मूल्य'), align: 'right', numeric: true, cell: (l) => formatNpr(l.plannedQty * l.unitRate) },
                  ]}
                  rows={activeProject.boqLines}
                  rowKey={(l) => l.id}
                  emptyTitle={tx(language, 'No BOQ lines added yet', 'कुनै BOQ लाइन थपिएको छैन')}
                />
              </div>
            </div>
          ) : null}
        </div>
      ) : (
        <div className="rounded-lg border border-dashed border-border-strong bg-surface-panel p-8 text-center space-y-3">
          <FolderKanban className="w-8 h-8 text-ink-muted mx-auto" aria-hidden="true" />
          <p className="text-sm font-semibold text-ink-primary">{tx(language, 'No construction projects created yet', 'कुनै निर्माण परियोजना बनेको छैन')}</p>
          <p className="text-xs text-ink-muted">{tx(language, 'Create a site to track BOQ lines, material/fuel expenses, labor muster rolls, and budget burn.', 'साइट बनाएर BOQ, सामग्री/इन्धन खर्च, ज्याला र बजेट ट्र्याक गर्नुहोस्।')}</p>
          {!readOnly ? (
            <Button size="sm" onClick={() => setShowNewModal(true)}>
              <Plus className="w-4 h-4" aria-hidden="true" />
              {tx(language, 'Create First Project', 'पहिलो परियोजना बनाउनुहोस्')}
            </Button>
          ) : null}
        </div>
      )}

      <Modal open={showNewModal} onClose={() => setShowNewModal(false)} title={tx(language, 'Create Construction Project', 'नयाँ निर्माण परियोजना')}>
        <form onSubmit={handleCreateSubmit} className="space-y-3">
          <TextField label={tx(language, 'Project Name', 'परियोजनाको नाम')} value={pName} onChange={(e) => setPName(e.target.value)} placeholder="Kathmandu Ward 14 Drain Upgrade" required />
          <TextField label={tx(language, 'Client / Department', 'ग्राहक / निकाय')} value={pClient} onChange={(e) => setPClient(e.target.value)} required />
          <TextField label={tx(language, 'Site Location', 'साइट स्थान')} value={pLocation} onChange={(e) => setPLocation(e.target.value)} required />
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <TextField label={tx(language, 'Contract Value (NPR)', 'ठेक्का मूल्य')} type="number" value={pContract} onChange={(e) => setPContract(e.target.value)} required />
            <TextField label={tx(language, 'Cost Budget (NPR)', 'लागत बजेट')} type="number" value={pBudget} onChange={(e) => setPBudget(e.target.value)} required />
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="secondary" size="sm" onClick={() => setShowNewModal(false)}>{tx(language, 'Cancel', 'रद्द')}</Button>
            <Button type="submit" size="sm">{tx(language, 'Create Project', 'परियोजना थप्नुहोस्')}</Button>
          </div>
        </form>
      </Modal>
    </div>
  );
};
