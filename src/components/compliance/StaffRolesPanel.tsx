import React, { useState } from 'react';
import { Trash2, UserPlus, Users } from 'lucide-react';
import { tx } from '../../core/i18n';
import {
  getStaffRoleLabel,
  PinLockConfig,
  removeStaffPinUser,
  StaffRole,
  upsertStaffPinUser,
} from '../../core/security';
import { Language } from '../../core/types';
import { Button } from '../ui';

interface StaffRolesPanelProps {
  pinConfig: PinLockConfig;
  language: Language;
  activeStaffRole?: StaffRole | null;
  onUpdateConfig: (next: PinLockConfig) => void;
}

export const StaffRolesPanel: React.FC<StaffRolesPanelProps> = ({
  pinConfig,
  language,
  activeStaffRole,
  onUpdateConfig,
}) => {
  const [name, setName] = useState('');
  const [role, setRole] = useState<StaffRole>('CASHIER');
  const [pin, setPin] = useState('');
  const [error, setError] = useState('');
  const [msg, setMsg] = useState('');

  const isOwner = !activeStaffRole || activeStaffRole === 'OWNER';
  const users = pinConfig.staffUsers?.length
    ? pinConfig.staffUsers
    : [
        {
          id: 'owner_primary',
          name: 'Owner',
          role: 'OWNER' as StaffRole,
          salt: pinConfig.salt,
          hash: pinConfig.hash,
          iterations: pinConfig.iterations,
        },
      ];

  const handleAddStaff = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setMsg('');
    try {
      const next = await upsertStaffPinUser(pinConfig, { name, role, pin });
      onUpdateConfig(next);
      setMsg(
        tx(
          language,
          `Added ${getStaffRoleLabel(role, 'en')} PIN for ${name.trim()}.`,
          `${name.trim()} को लागि ${getStaffRoleLabel(role, 'ne')} पिन थपियो।`
        )
      );
      setName('');
      setPin('');
    } catch (err) {
      setError(err instanceof Error ? err.message : tx(language, 'Could not add staff PIN.', 'पिन थप्न सकिएन।'));
    }
  };

  const handleRemove = (id: string, staffName: string) => {
    setError('');
    setMsg('');
    try {
      const next = removeStaffPinUser(pinConfig, id);
      onUpdateConfig(next);
      setMsg(tx(language, `Removed staff PIN for ${staffName}.`, `${staffName} को पिन हटाइयो।`));
    } catch (err) {
      setError(err instanceof Error ? err.message : tx(language, 'Cannot remove user.', 'हटाउन सकिएन।'));
    }
  };

  return (
    <div className="pt-4 border-t border-slate-200 dark:border-slate-800 space-y-3 text-xs">
      <div>
        <h5 className="text-xs font-semibold text-slate-900 dark:text-slate-100 flex items-center gap-1.5">
          <Users className="w-3.5 h-3.5 text-teal-700 dark:text-teal-400" aria-hidden="true" />
          {tx(language, 'Staff PIN Roles (Owner, Accountant, Cashier, Auditor)', 'कर्मचारी पिन भूमिकाहरू')}
        </h5>
        <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
          {tx(
            language,
            'Cashiers bill at POS/Invoices only. Accountants handle books, TDS, reports & bank recon. Auditors get Read-Only inspection & exports across ledgers. Owners hold full control.',
            'क्यासियरले POS/बिलिङ, लेखापालले खाता/TDS/मिलान, अडिटरले हेर्ने/डाउनलोड मात्र र मालिकले पूर्ण व्यवस्थापन गर्न सक्छन्।'
          )}
        </p>
      </div>

      <div className="divide-y divide-slate-200 dark:divide-slate-800 border border-slate-200 dark:border-slate-800 rounded-md">
        {users.map((u) => (
          <div key={u.id} className="px-3 py-2 flex items-center justify-between gap-2 bg-slate-50/50 dark:bg-slate-800/40">
            <div className="min-w-0">
              <p className="font-medium text-slate-900 dark:text-slate-100 truncate">{u.name}</p>
              <p className="text-xs text-slate-500 dark:text-slate-400">{getStaffRoleLabel(u.role, language)}</p>
            </div>
            {isOwner && (
              <button
                type="button"
                onClick={() => handleRemove(u.id, u.name)}
                aria-label={`Remove ${u.name}`}
                className="p-1.5 text-slate-400 dark:text-slate-500 hover:text-rose-700 dark:hover:text-rose-400 rounded hover:bg-rose-50 dark:hover:bg-rose-950/40"
              >
                <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
              </button>
            )}
          </div>
        ))}
      </div>

      {isOwner ? (
        <form onSubmit={handleAddStaff} className="grid grid-cols-1 sm:grid-cols-12 gap-2 items-end">
          <div className="sm:col-span-4">
            <label htmlFor="staff-name" className="block font-medium text-slate-700 dark:text-slate-300 mb-1">
              {tx(language, 'Staff Name', 'कर्मचारीको नाम')}
            </label>
            <input
              id="staff-name"
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder={tx(language, 'e.g. Sita Rai', 'उदा. सीता राई')}
              className="w-full h-10 px-2.5 border border-slate-300 dark:border-slate-700 rounded-md bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100"
            />
          </div>
          <div className="sm:col-span-3">
            <label htmlFor="staff-role" className="block font-medium text-slate-700 dark:text-slate-300 mb-1">
              {tx(language, 'Role', 'भूमिका')}
            </label>
            <select
              id="staff-role"
              value={role}
              onChange={(e) => setRole(e.target.value as StaffRole)}
              className="w-full h-10 px-2 border border-slate-300 dark:border-slate-700 rounded-md bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100"
            >
              <option value="CASHIER">{getStaffRoleLabel('CASHIER', language)}</option>
              <option value="ACCOUNTANT">{getStaffRoleLabel('ACCOUNTANT', language)}</option>
              <option value="AUDITOR">{getStaffRoleLabel('AUDITOR', language)}</option>
              <option value="OWNER">{getStaffRoleLabel('OWNER', language)}</option>
            </select>
          </div>
          <div className="sm:col-span-3">
            <label htmlFor="staff-pin" className="block font-medium text-slate-700 dark:text-slate-300 mb-1">
              {tx(language, 'Unique PIN (4–6 digits)', 'पिन (४–६ अंक)')}
            </label>
            <input
              id="staff-pin"
              type="password"
              inputMode="numeric"
              maxLength={6}
              value={pin}
              onChange={(e) => setPin(e.target.value.replace(/\D/g, '').slice(0, 6))}
              className="w-full h-10 px-2.5 font-mono border border-slate-300 dark:border-slate-700 rounded-md bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100"
            />
          </div>
          <div className="sm:col-span-2">
            <Button type="submit" size="sm" variant="primary" className="w-full h-10">
              <UserPlus className="w-3.5 h-3.5" aria-hidden="true" />
              {tx(language, 'Add', 'थप्नुहोस्')}
            </Button>
          </div>
        </form>
      ) : (
        <p className="text-xs text-amber-800 dark:text-amber-300">
          {tx(language, 'Only an Owner PIN can add or remove staff accounts.', 'कर्मचारी पिन व्यवस्थापन मालिकले मात्र गर्न सक्छन्।')}
        </p>
      )}

      {error && <p className="text-xs text-rose-700 dark:text-rose-400">{error}</p>}
      {msg && <p className="text-xs text-emerald-700 dark:text-emerald-400">{msg}</p>}
    </div>
  );
};
