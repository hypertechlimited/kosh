import React, { useState } from 'react';
import { Check, Pencil, ShieldCheck, Trash2, UserPlus, Users, X } from 'lucide-react';
import { fromDevanagariDigits } from '../../core/bikramSambat';
import { tx } from '../../core/i18n';
import {
  ALL_STAFF_ROLES,
  countOwners,
  getStaffRoleLabel,
  getStaffRoleSummary,
  getStaffUsers,
  PinLockConfig,
  removeStaffPinUser,
  StaffPinUser,
  StaffRole,
  updateStaffPinUser,
  upsertStaffPinUser,
} from '../../core/security';
import { AuditAction, Language } from '../../core/types';
import {
  getActiveWorkspaceId,
  removeUserDekSlot,
  wrapActiveDekForUser,
} from '../../storage/koshStore';
import { Button, SelectField, StatusLabel, TextField } from '../ui';
import { RolePermissionMatrixPanel } from './RolePermissionMatrixPanel';

const ALL_ROLES: readonly StaffRole[] = ALL_STAFF_ROLES;

interface StaffRolesPanelProps {
  pinConfig: PinLockConfig;
  language: Language;
  activeStaffId?: string | null;
  activeStaffRole?: StaffRole | null;
  onUpdateConfig: (next: PinLockConfig) => void;
  onAuditStaffEvent?: (
    action: AuditAction,
    summary: string,
    meta?: Record<string, unknown>
  ) => void;
}

export const StaffRolesPanel: React.FC<StaffRolesPanelProps> = ({
  pinConfig,
  language,
  activeStaffId,
  activeStaffRole,
  onUpdateConfig,
  onAuditStaffEvent,
}) => {
  const [name, setName] = useState('');
  const [role, setRole] = useState<StaffRole>('CASHIER');
  const [pin, setPin] = useState('');
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editName, setEditName] = useState('');
  const [editRole, setEditRole] = useState<StaffRole>('CASHIER');
  const [editPin, setEditPin] = useState('');
  const [error, setError] = useState('');
  const [msg, setMsg] = useState('');

  const isOwner = !activeStaffRole || activeStaffRole === 'OWNER';
  const users = getStaffUsers(pinConfig);
  const ownerCount = countOwners(pinConfig);

  const startEdit = (user: StaffPinUser) => {
    setError('');
    setMsg('');
    setEditingId(user.id);
    setEditName(user.name);
    setEditRole(user.role);
    setEditPin('');
  };

  const cancelEdit = () => {
    setEditingId(null);
    setEditName('');
    setEditPin('');
  };

  const handleSaveEdit = async (e: React.FormEvent, original: StaffPinUser) => {
    e.preventDefault();
    setError('');
    setMsg('');
    try {
      const cleanName = editName.trim();
      const pinReset = editPin.trim().length > 0;
      const next = await updateStaffPinUser(pinConfig, {
        id: original.id,
        name: cleanName,
        role: editRole,
        ...(pinReset ? { newPin: editPin.trim() } : {}),
      });
      if (pinReset) {
        await wrapActiveDekForUser({
          workspaceId: getActiveWorkspaceId(),
          userId: original.id,
          secret: editPin.trim(),
          iterations: next.iterations,
        }).catch(() => {});
      }
      onUpdateConfig(next);
      onAuditStaffEvent?.(
        pinReset ? 'STAFF_PIN_CHANGED' : 'STAFF_UPDATED',
        pinReset
          ? `Updated staff ${cleanName} (${editRole}) and reset PIN`
          : `Updated staff ${cleanName} (${editRole})`,
        {
          userId: original.id,
          staffName: cleanName,
          previousRole: original.role,
          role: editRole,
          pinReset,
        }
      );
      setMsg(
        tx(
          language,
          pinReset
            ? `Updated ${cleanName} and reset their PIN.`
            : `Updated ${cleanName} (${getStaffRoleLabel(editRole, 'en')}).`,
          pinReset
            ? `${cleanName} को विवरण र पिन अपडेट भयो।`
            : `${cleanName} को विवरण अपडेट भयो।`
        )
      );
      cancelEdit();
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : tx(language, 'Could not update staff account.', 'कर्मचारी विवरण अपडेट गर्न सकिएन।')
      );
    }
  };

  const handleAddStaff = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setMsg('');
    const cleanName = name.trim();
    try {
      const next = await upsertStaffPinUser(pinConfig, { name: cleanName, role, pin });
      const createdUser = (next.staffUsers ?? []).find(
        (u) => u.name === cleanName && u.role === role
      );
      if (createdUser) {
        await wrapActiveDekForUser({
          workspaceId: getActiveWorkspaceId(),
          userId: createdUser.id,
          secret: pin,
          iterations: next.iterations,
        }).catch(() => {});
      }
      onUpdateConfig(next);
      onAuditStaffEvent?.('STAFF_ADDED', `Added ${role} account for ${cleanName}`, {
        staffName: cleanName,
        role,
      });
      setMsg(
        tx(
          language,
          `Added ${getStaffRoleLabel(role, 'en')} PIN for ${cleanName}.`,
          `${cleanName} को लागि ${getStaffRoleLabel(role, 'ne')} पिन थपियो।`
        )
      );
      setName('');
      setPin('');
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : tx(language, 'Could not add staff PIN.', 'पिन थप्न सकिएन।')
      );
    }
  };

  const handleRemove = (user: StaffPinUser) => {
    setError('');
    setMsg('');
    try {
      const next = removeStaffPinUser(pinConfig, user.id);
      removeUserDekSlot(getActiveWorkspaceId(), user.id);
      onUpdateConfig(next);
      onAuditStaffEvent?.('STAFF_REMOVED', `Removed ${user.role} account ${user.name}`, {
        userId: user.id,
        staffName: user.name,
        role: user.role,
      });
      setMsg(
        tx(
          language,
          `Removed staff PIN for ${user.name}.`,
          `${user.name} को पिन हटाइयो।`
        )
      );
      if (editingId === user.id) cancelEdit();
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : tx(language, 'Cannot remove user.', 'हटाउन सकिएन।')
      );
    }
  };

  return (
    <div className="pt-4 border-t border-border-hairline space-y-4 text-xs">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h5 className="text-xs font-semibold text-ink-primary flex items-center gap-1.5">
            <Users className="w-3.5 h-3.5 text-teal-700 dark:text-teal-400" aria-hidden="true" />
            {tx(language, 'Staff Accounts & Roles', 'कर्मचारी खाता र भूमिकाहरू')}
          </h5>
          <p className="text-xs text-ink-muted mt-0.5 tabular-nums">
            {tx(
              language,
              `${users.length} account(s) · ${ownerCount} owner(s) · Unique salted PBKDF2 PINs`,
              `${users.length} खाता · ${ownerCount} मालिक · सुरक्षित PBKDF2 पिन`
            )}
          </p>
        </div>
      </div>

      {/* Staff list */}
      <div className="divide-y divide-border-hairline border border-border-hairline rounded-lg overflow-hidden">
        {users.map((u) => {
          const isEditing = editingId === u.id;
          const isCurrent = Boolean(activeStaffId && u.id === activeStaffId);
          const isLastOwner = u.role === 'OWNER' && ownerCount <= 1;
          const deleteBlocked = isLastOwner || isCurrent;

          if (isEditing && isOwner) {
            return (
              <form
                key={u.id}
                onSubmit={(e) => void handleSaveEdit(e, u)}
                className="p-3 bg-teal-50/40 dark:bg-teal-950/20 space-y-3"
              >
                <div className="grid grid-cols-1 sm:grid-cols-12 gap-2 items-end">
                  <div className="sm:col-span-4">
                    <TextField
                      id={`edit-staff-name-${u.id}`}
                      label={tx(language, 'Name', 'नाम')}
                      value={editName}
                      onChange={(e) => setEditName(e.target.value)}
                    />
                  </div>
                  <div className="sm:col-span-4">
                    <SelectField
                      id={`edit-staff-role-${u.id}`}
                      label={tx(language, 'Role', 'भूमिका')}
                      value={editRole}
                      disabled={isLastOwner}
                      onChange={(e) => setEditRole(e.target.value as StaffRole)}
                    >
                      {ALL_ROLES.map((r) => (
                        <option key={r} value={r}>
                          {getStaffRoleLabel(r, language)}
                        </option>
                      ))}
                    </SelectField>
                  </div>
                  <div className="sm:col-span-4">
                    <TextField
                      id={`edit-staff-pin-${u.id}`}
                      label={tx(language, 'Reset PIN (optional)', 'नयाँ पिन (ऐच्छिक)')}
                      type="password"
                      inputMode="numeric"
                      maxLength={6}
                      value={editPin}
                      onChange={(e) =>
                        setEditPin(fromDevanagariDigits(e.target.value).replace(/\D/g, '').slice(0, 6))
                      }
                      placeholder={tx(language, 'Keep current', 'हालको राख्ने')}
                      className="font-mono"
                    />
                  </div>
                </div>
                {isLastOwner && (
                  <p className="text-xs text-ink-secondary">
                    {tx(
                      language,
                      'At least one Owner must remain configured, so role cannot be changed.',
                      'कम्तीमा एक मालिक अनिवार्य भएकाले भूमिका बदल्न मिल्दैन।'
                    )}
                  </p>
                )}
                <div className="flex items-center justify-end gap-2">
                  <Button type="button" size="sm" variant="secondary" onClick={cancelEdit}>
                    <X className="w-3.5 h-3.5" aria-hidden="true" />
                    {tx(language, 'Cancel', 'रद्द')}
                  </Button>
                  <Button type="submit" size="sm" variant="primary">
                    <Check className="w-3.5 h-3.5" aria-hidden="true" />
                    {tx(language, 'Save Changes', 'सेभ गर्नुहोस्')}
                  </Button>
                </div>
              </form>
            );
          }

          return (
            <div
              key={u.id}
              className="px-3 py-2.5 flex items-center justify-between gap-2 bg-slate-50/40 dark:bg-slate-800/30"
            >
              <div className="min-w-0 space-y-0.5">
                <div className="flex flex-wrap items-center gap-2">
                  <p className="font-medium text-ink-primary truncate">{u.name}</p>
                  {isCurrent && (
                    <StatusLabel tone="positive" showIcon={false}>
                      {tx(language, 'You', 'तपाईं')}
                    </StatusLabel>
                  )}
                  {u.id === 'owner_primary' && (
                    <StatusLabel tone="neutral" showIcon={false}>
                      {tx(language, 'Primary Owner', 'मुख्य मालिक')}
                    </StatusLabel>
                  )}
                </div>
                <p className="text-xs text-ink-muted">
                  {getStaffRoleLabel(u.role, language)}
                </p>
              </div>
              {isOwner && (
                <div className="flex items-center gap-1 shrink-0">
                  <button
                    type="button"
                    onClick={() => startEdit(u)}
                    aria-label={tx(language, `Edit ${u.name}`, `${u.name} सम्पादन`)}
                    title={tx(language, 'Edit name, role, or reset PIN', 'नाम, भूमिका वा पिन बदल्नुहोस्')}
                    className="p-1.5 text-ink-muted hover:text-teal-800 dark:hover:text-teal-300 rounded hover:bg-teal-50 dark:hover:bg-teal-950/40"
                  >
                    <Pencil className="w-3.5 h-3.5" aria-hidden="true" />
                  </button>
                  <button
                    type="button"
                    disabled={deleteBlocked}
                    onClick={() => handleRemove(u)}
                    aria-label={tx(language, `Remove ${u.name}`, `${u.name} हटाउनुहोस्`)}
                    title={
                      isLastOwner
                        ? tx(language, 'Cannot remove the last Owner account.', 'अन्तिम मालिक हटाउन मिल्दैन।')
                        : isCurrent
                          ? tx(language, 'Cannot remove the currently active session.', 'हालको सक्रिय खाता हटाउन मिल्दैन।')
                          : tx(language, `Remove ${u.name}`, `${u.name} हटाउनुहोस्`)
                    }
                    className="p-1.5 text-ink-muted hover:text-rose-700 dark:hover:text-rose-400 disabled:opacity-35 disabled:hover:bg-transparent disabled:hover:text-slate-400 rounded hover:bg-rose-50 dark:hover:bg-rose-950/40"
                  >
                    <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                  </button>
                </div>
              )}
            </div>
          );
        })}
      </div>

      {/* Add new staff form */}
      {isOwner ? (
        <form onSubmit={(e) => void handleAddStaff(e)} className="grid grid-cols-1 sm:grid-cols-12 gap-2 items-end">
          <div className="sm:col-span-4">
            <TextField
              id="staff-name"
              label={tx(language, 'Staff Name', 'कर्मचारीको नाम')}
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder={tx(language, 'e.g. Sita Rai', 'उदा. सीता राई')}
            />
          </div>
          <div className="sm:col-span-3">
            <SelectField
              id="staff-role"
              label={tx(language, 'Role', 'भूमिका')}
              value={role}
              onChange={(e) => setRole(e.target.value as StaffRole)}
            >
              {ALL_ROLES.map((r) => (
                <option key={r} value={r}>
                  {getStaffRoleLabel(r, language)}
                </option>
              ))}
            </SelectField>
          </div>
          <div className="sm:col-span-3">
            <TextField
              id="staff-pin"
              label={tx(language, 'Unique PIN (4–6 digits)', 'पिन (४–६ अंक)')}
              type="password"
              inputMode="numeric"
              maxLength={6}
              value={pin}
              onChange={(e) =>
                setPin(fromDevanagariDigits(e.target.value).replace(/\D/g, '').slice(0, 6))
              }
              className="font-mono"
            />
          </div>
          <div className="sm:col-span-2">
            <Button type="submit" size="sm" variant="primary" className="w-full h-11">
              <UserPlus className="w-3.5 h-3.5" aria-hidden="true" />
              {tx(language, 'Add', 'थप्नुहोस्')}
            </Button>
          </div>
        </form>
      ) : (
        <p className="text-xs text-status-caution">
          {tx(
            language,
            'Only an Owner account can add, edit, reset PINs, or remove staff.',
            'कर्मचारी व्यवस्थापन मालिकले मात्र गर्न सक्छन्।'
          )}
        </p>
      )}

      {error && (
        <p role="alert" className="p-2 rounded border border-status-critical-border bg-status-critical-soft text-xs text-status-critical">
          {error}
        </p>
      )}
      {msg && (
        <p role="status" className="p-2 rounded border border-status-positive-border bg-status-positive-soft text-xs text-status-positive">
          {msg}
        </p>
      )}

      {/* Role permissions reference */}
      <div className="pt-3 border-t border-border-hairline space-y-2">
        <p className="font-semibold text-ink-secondary flex items-center gap-1.5">
          <ShieldCheck className="w-3.5 h-3.5 text-teal-700 dark:text-teal-400" aria-hidden="true" />
          {tx(language, 'Role Permissions Reference', 'भूमिका अधिकार विवरण')}
        </p>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
          {ALL_ROLES.map((r) => (
            <div
              key={r}
              className="p-2.5 rounded-md border border-border-hairline bg-slate-50/60 dark:bg-slate-800/30 space-y-0.5"
            >
              <p className="font-semibold text-ink-primary">
                {getStaffRoleLabel(r, language)}
              </p>
              <p className="text-ink-secondary leading-relaxed">
                {getStaffRoleSummary(r, language)}
              </p>
            </div>
          ))}
        </div>
      </div>
      {isOwner && (
        <RolePermissionMatrixPanel
          pinConfig={pinConfig}
          language={language}
          onUpdateConfig={onUpdateConfig}
          onAuditStaffEvent={onAuditStaffEvent}
        />
      )}
    </div>
  );
};
