import React, { useState } from 'react';
import { Building2, Check, Plus, Trash2 } from 'lucide-react';
import { tx } from '../core/i18n';
import { parseStrictAmount } from '../core/money';
import { Language } from '../core/types';
import { DEFAULT_WORKSPACE_ID, WorkspaceMeta } from '../storage/koshStore';
import { Button, Modal } from './ui';

interface WorkspaceSwitcherModalProps {
  open: boolean;
  onClose: () => void;
  language: Language;
  activeWorkspaceId: string;
  workspaces: WorkspaceMeta[];
  onSwitchWorkspace: (workspaceId: string) => void;
  onCreateWorkspace: (input: {
    legalName: string;
    branchName: string;
    panVatNo: string;
    address: string;
    phone: string;
    openingCash: number;
    openingBank: number;
    cloneChartOnly: boolean;
  }) => void;
  onDeleteWorkspace: (workspaceId: string) => void;
}

export const WorkspaceSwitcherModal: React.FC<WorkspaceSwitcherModalProps> = ({
  open,
  onClose,
  language,
  activeWorkspaceId,
  workspaces,
  onSwitchWorkspace,
  onCreateWorkspace,
  onDeleteWorkspace,
}) => {
  const [creating, setCreating] = useState(false);
  const [legalName, setLegalName] = useState('');
  const [branchName, setBranchName] = useState('');
  const [panVatNo, setPanVatNo] = useState('');
  const [address, setAddress] = useState('Kathmandu, Nepal');
  const [phone, setPhone] = useState('');
  const [openingCash, setOpeningCash] = useState('0');
  const [openingBank, setOpeningBank] = useState('0');
  const [cloneChartOnly, setCloneChartOnly] = useState(true);
  const [error, setError] = useState('');

  const handleCreate = (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    if (!legalName.trim()) {
      setError(tx(language, 'Business name is required.', 'व्यवसायको नाम अनिवार्य छ।'));
      return;
    }
    if (!/^\d{9}$/.test(panVatNo.trim())) {
      setError(tx(language, 'Enter a valid 9-digit PAN/VAT number.', 'मान्य ९ अंकको PAN/VAT नम्बर राख्नुहोस्।'));
      return;
    }
    const parsedCash = parseStrictAmount(openingCash, { allowEmpty: true, emptyValue: 0, allowZero: true });
    if (!parsedCash.ok) {
      setError(tx(language, `Opening cash: ${parsedCash.error}`, `प्रारम्भिक नगद: ${parsedCash.error}`));
      return;
    }
    const parsedBank = parseStrictAmount(openingBank, { allowEmpty: true, emptyValue: 0, allowZero: true });
    if (!parsedBank.ok) {
      setError(tx(language, `Opening bank: ${parsedBank.error}`, `प्रारम्भिक बैंक: ${parsedBank.error}`));
      return;
    }
    onCreateWorkspace({
      legalName: legalName.trim(),
      branchName: branchName.trim() || 'Branch',
      panVatNo: panVatNo.trim(),
      address: address.trim() || 'Nepal',
      phone: phone.trim(),
      openingCash: parsedCash.value,
      openingBank: parsedBank.value,
      cloneChartOnly,
    });
    setCreating(false);
    setLegalName('');
    setBranchName('');
    setPanVatNo('');
    setPhone('');
    setOpeningCash('0');
    setOpeningBank('0');
    onClose();
  };

  return (
    <Modal
      open={open}
      onClose={() => {
        setCreating(false);
        onClose();
      }}
      title={tx(language, 'Businesses & Branch Workspaces', 'व्यवसाय र शाखा कार्यक्षेत्र')}
      size="md"
    >
      {!creating ? (
        <div className="space-y-4">
          <p className="text-xs text-slate-600 dark:text-slate-400">
            {tx(
              language,
              'Each workspace keeps completely isolated IndexedDB books, FY bill sequences, audit chains, and backup snapshots.',
              'प्रत्येक कार्यक्षेत्रको खाता, बिल क्रम संख्या, अडिट चेन र ब्याकअप अलग-अलग सुरक्षित हुन्छ।'
            )}
          </p>

          <div className="divide-y divide-slate-200 dark:divide-slate-800 border border-slate-200 dark:border-slate-800 rounded-lg overflow-hidden">
            {workspaces.map((ws) => {
              const isActive = ws.id === activeWorkspaceId;
              return (
                <div
                  key={ws.id}
                  className={`flex items-center justify-between gap-3 px-4 py-3 ${
                    isActive ? 'bg-teal-50/60 dark:bg-teal-950/40' : 'bg-white dark:bg-slate-900'
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => {
                      if (!isActive) onSwitchWorkspace(ws.id);
                      onClose();
                    }}
                    className="flex items-start gap-3 text-left min-w-0 flex-1"
                  >
                    <Building2
                      className={`w-4 h-4 shrink-0 mt-0.5 ${isActive ? 'text-teal-700 dark:text-teal-400' : 'text-slate-400 dark:text-slate-500'}`}
                      aria-hidden="true"
                    />
                    <div className="min-w-0">
                      <p className="text-xs font-semibold text-slate-900 dark:text-slate-100 truncate">
                        {ws.label}
                        {ws.branchName ? ` · ${ws.branchName}` : ''}
                      </p>
                      <p className="text-xs text-slate-500 dark:text-slate-400 font-mono tabular-nums mt-0.5">
                        PAN {ws.panVatNo || '—'} · FY {ws.fiscalYear}
                      </p>
                    </div>
                  </button>
                  <div className="flex items-center gap-1.5 shrink-0">
                    {isActive && (
                      <span className="inline-flex items-center gap-1 text-xs font-medium text-teal-800 dark:text-teal-300">
                        <Check className="w-3.5 h-3.5" aria-hidden="true" />
                        {tx(language, 'Active', 'सक्रिय')}
                      </span>
                    )}
                    {!isActive && ws.id !== DEFAULT_WORKSPACE_ID && (
                      <Button
                        size="sm"
                        variant="ghost"
                        onClick={() => onDeleteWorkspace(ws.id)}
                        aria-label={`Delete workspace ${ws.label}`}
                      >
                        <Trash2 className="w-3.5 h-3.5 text-rose-700 dark:text-rose-400" aria-hidden="true" />
                      </Button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <Button variant="secondary" onClick={onClose}>
              {tx(language, 'Close', 'बन्द')}
            </Button>
            <Button variant="primary" onClick={() => setCreating(true)}>
              <Plus className="w-3.5 h-3.5" aria-hidden="true" />
              {tx(language, 'New Company / Branch', 'नयाँ कम्पनी / शाखा')}
            </Button>
          </div>
        </div>
      ) : (
        <form onSubmit={handleCreate} className="space-y-3">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="sm:col-span-2">
              <label htmlFor="ws-name" className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                {tx(language, 'Legal Business Name', 'कम्पनीको नाम')}
              </label>
              <input
                id="ws-name"
                type="text"
                value={legalName}
                onChange={(e) => setLegalName(e.target.value)}
                placeholder="e.g. Himalayan Suppliers Pvt. Ltd."
                className="w-full h-11 px-3 text-xs bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 border border-slate-300 dark:border-slate-700 rounded-md"
              />
            </div>
            <div>
              <label htmlFor="ws-branch" className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                {tx(language, 'Branch Label', 'शाखाको नाम')}
              </label>
              <input
                id="ws-branch"
                type="text"
                value={branchName}
                onChange={(e) => setBranchName(e.target.value)}
                placeholder="Pokhara Branch"
                className="w-full h-11 px-3 text-xs bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 border border-slate-300 dark:border-slate-700 rounded-md"
              />
            </div>
            <div>
              <label htmlFor="ws-pan" className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                {tx(language, '9-Digit PAN / VAT', '९ अंकको PAN/VAT')}
              </label>
              <input
                id="ws-pan"
                type="text"
                maxLength={9}
                value={panVatNo}
                onChange={(e) => setPanVatNo(e.target.value.replace(/\D/g, '').slice(0, 9))}
                placeholder="609123456"
                className="w-full h-11 px-3 text-xs font-mono bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 border border-slate-300 dark:border-slate-700 rounded-md"
              />
            </div>
            <div>
              <label htmlFor="ws-address" className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                {tx(language, 'Address', 'ठेगाना')}
              </label>
              <input
                id="ws-address"
                type="text"
                value={address}
                onChange={(e) => setAddress(e.target.value)}
                className="w-full h-11 px-3 text-xs bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 border border-slate-300 dark:border-slate-700 rounded-md"
              />
            </div>
            <div>
              <label htmlFor="ws-phone" className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                {tx(language, 'Phone', 'फोन')}
              </label>
              <input
                id="ws-phone"
                type="text"
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                placeholder="98XXXXXXXX"
                className="w-full h-11 px-3 text-xs font-mono bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 border border-slate-300 dark:border-slate-700 rounded-md"
              />
            </div>
            <div>
              <label htmlFor="ws-cash" className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                {tx(language, 'Opening Cash (NPR)', 'सुरुको नगद')}
              </label>
              <input
                id="ws-cash"
                type="number"
                min={0}
                value={openingCash}
                onChange={(e) => setOpeningCash(e.target.value)}
                className="w-full h-11 px-3 text-xs font-mono bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 border border-slate-300 dark:border-slate-700 rounded-md"
              />
            </div>
            <div>
              <label htmlFor="ws-bank" className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                {tx(language, 'Opening Bank (NPR)', 'सुरुको बैंक')}
              </label>
              <input
                id="ws-bank"
                type="number"
                min={0}
                value={openingBank}
                onChange={(e) => setOpeningBank(e.target.value)}
                className="w-full h-11 px-3 text-xs font-mono bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 border border-slate-300 dark:border-slate-700 rounded-md"
              />
            </div>
            <label className="flex items-center gap-2 text-xs text-slate-700 dark:text-slate-300 sm:col-span-2">
              <input
                type="checkbox"
                checked={cloneChartOnly}
                onChange={(e) => setCloneChartOnly(e.target.checked)}
              />
              {tx(
                language,
                'Copy custom accounts from current workspace (start with zero invoices)',
                'हालको खाता सूची कपी गरी सफा बिलिङ सुरु गर्नुहोस्'
              )}
            </label>
          </div>
          {error && <p className="text-xs text-rose-700 dark:text-rose-400">{error}</p>}
          <div className="flex justify-end gap-2 pt-2 border-t border-slate-200 dark:border-slate-800">
            <Button type="button" variant="secondary" onClick={() => setCreating(false)}>
              {tx(language, 'Back', 'पछाडि')}
            </Button>
            <Button type="submit" variant="primary">
              {tx(language, 'Create Workspace', 'कार्यक्षेत्र बनाउनुहोस्')}
            </Button>
          </div>
        </form>
      )}
    </Modal>
  );
};
