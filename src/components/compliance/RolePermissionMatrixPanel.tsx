import React, { useState } from 'react';
import { RotateCcw, ShieldCheck } from 'lucide-react';
import { tx } from '../../core/i18n';
import {
  EDITABLE_MATRIX_ACTIONS,
  EDITABLE_MATRIX_NAV_SECTIONS,
  getDefaultRoleActions,
  getDefaultRoleNavSections,
  getStaffRoleLabel,
  NON_OWNER_ROLES,
  type PinLockConfig,
  type RestrictedAction,
  type RolePermissionMatrix,
  type StaffRole,
} from '../../core/security';
import type { AuditAction, Language } from '../../core/types';
import { Button, SelectField, StatusLabel } from '../ui';

type EditableRole = Exclude<StaffRole, 'OWNER'>;

interface RolePermissionMatrixPanelProps {
  pinConfig: PinLockConfig;
  language: Language;
  onUpdateConfig: (next: PinLockConfig) => void;
  onAuditStaffEvent?: (
    action: AuditAction,
    summary: string,
    meta?: Record<string, unknown>
  ) => void;
}

export const RolePermissionMatrixPanel: React.FC<RolePermissionMatrixPanelProps> = ({
  pinConfig,
  language,
  onUpdateConfig,
  onAuditStaffEvent,
}) => {
  const [selectedRole, setSelectedRole] = useState<EditableRole>('GATEKEEPER');
  const [statusMsg, setStatusMsg] = useState('');

  const matrix: RolePermissionMatrix = pinConfig.roleMatrix ?? {};
  const roleOverride = matrix[selectedRole];
  const isCustomized = Boolean(
    roleOverride?.navSections !== undefined || roleOverride?.actions !== undefined
  );

  const activeNavSet = new Set<string>(
    roleOverride?.navSections ?? getDefaultRoleNavSections(selectedRole)
  );
  const activeActionSet = new Set<RestrictedAction>(
    roleOverride?.actions ?? getDefaultRoleActions(selectedRole)
  );

  const saveRoleOverride = (
    nextNav: string[],
    nextActions: RestrictedAction[],
    summary: string
  ) => {
    const cleanNav = nextNav.filter((id) => id !== 'settings');
    if (!cleanNav.includes('architecture')) {
      cleanNav.push('architecture');
    }
    const nextMatrix: RolePermissionMatrix = {
      ...matrix,
      [selectedRole]: {
        navSections: cleanNav,
        actions: nextActions,
      },
    };
    onUpdateConfig({
      ...pinConfig,
      roleMatrix: nextMatrix,
    });
    onAuditStaffEvent?.('UPDATE_ROLE_MATRIX', summary, {
      role: selectedRole,
      navCount: cleanNav.length,
      actionCount: nextActions.length,
    });
    setStatusMsg(summary);
  };

  const toggleNav = (navId: string) => {
    const next = new Set(activeNavSet);
    if (next.has(navId)) {
      next.delete(navId);
    } else {
      next.add(navId);
    }
    saveRoleOverride(
      Array.from(next),
      Array.from(activeActionSet),
      tx(
        language,
        `Updated navigation access for ${getStaffRoleLabel(selectedRole, 'en')}.`,
        `${getStaffRoleLabel(selectedRole, 'ne')} को मेनु पहुँच अपडेट भयो।`
      )
    );
  };

  const toggleAction = (actionId: RestrictedAction) => {
    const next = new Set(activeActionSet);
    if (next.has(actionId)) {
      next.delete(actionId);
    } else {
      next.add(actionId);
    }
    saveRoleOverride(
      Array.from(activeNavSet),
      Array.from(next),
      tx(
        language,
        `Updated action permissions for ${getStaffRoleLabel(selectedRole, 'en')}.`,
        `${getStaffRoleLabel(selectedRole, 'ne')} को कार्य अधिकार अपडेट भयो।`
      )
    );
  };

  const handleResetRole = () => {
    const nextMatrix: RolePermissionMatrix = { ...matrix };
    delete nextMatrix[selectedRole];
    onUpdateConfig({
      ...pinConfig,
      roleMatrix: Object.keys(nextMatrix).length > 0 ? nextMatrix : undefined,
    });
    const summary = tx(
      language,
      `Reset ${getStaffRoleLabel(selectedRole, 'en')} permissions to default.`,
      `${getStaffRoleLabel(selectedRole, 'ne')} को अधिकार पूर्वनिर्धारितमा रिसेट भयो।`
    );
    onAuditStaffEvent?.('UPDATE_ROLE_MATRIX', summary, {
      role: selectedRole,
      resetToDefault: true,
    });
    setStatusMsg(summary);
  };

  return (
    <div className="pt-4 border-t border-border-hairline space-y-4 text-xs">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="space-y-0.5">
          <h5 className="text-xs font-semibold text-ink-primary flex items-center gap-1.5">
            <ShieldCheck className="w-3.5 h-3.5 text-ink-muted" aria-hidden="true" />
            {tx(language, 'Custom Role Permission Matrix', 'भूमिका अधिकार म्याट्रिक्स')}
          </h5>
          <p className="text-ink-muted">
            {tx(
              language,
              'Choose exactly which modules and actions each staff role can use. Settings always stays Owner-only.',
              'प्रत्येक कर्मचारी भूमिकाले देख्ने खण्ड र कार्य छान्नुहोस्। सेटिङ सधैं मालिकका लागि मात्र सुरक्षित रहन्छ।'
            )}
          </p>
        </div>
        <div className="flex items-center gap-2">
          <StatusLabel tone={isCustomized ? 'caution' : 'neutral'} showIcon={false}>
            {isCustomized
              ? tx(language, 'Customized', 'अनुकूलित')
              : tx(language, 'Default Rules', 'पूर्वनिर्धारित')}
          </StatusLabel>
          {isCustomized && (
            <Button type="button" size="sm" variant="secondary" onClick={handleResetRole}>
              <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
              {tx(language, 'Reset Default', 'रिसेट')}
            </Button>
          )}
        </div>
      </div>

      <div className="max-w-xs">
        <SelectField
          id="matrix-role-select"
          label={tx(language, 'Configure Role', 'भूमिका छान्नुहोस्')}
          value={selectedRole}
          onChange={(e) => {
            setSelectedRole(e.target.value as EditableRole);
            setStatusMsg('');
          }}
        >
          {NON_OWNER_ROLES.map((r) => (
            <option key={r} value={r}>
              {getStaffRoleLabel(r, language)}
            </option>
          ))}
        </SelectField>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        {/* Visible Modules */}
        <div className="p-3 rounded-lg border border-border-hairline bg-surface-muted/40 space-y-2.5">
          <p className="font-semibold text-ink-primary">
            {tx(language, 'Visible Navigation Modules', 'देखिने नेभिगेसन खण्डहरू')}
          </p>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            {EDITABLE_MATRIX_NAV_SECTIONS.map((sec) => {
              const enabled = activeNavSet.has(sec.id);
              return (
                <button
                  key={sec.id}
                  type="button"
                  aria-pressed={enabled}
                  onClick={() => toggleNav(sec.id)}
                  className={`min-h-10 px-3 py-1.5 rounded-md border text-left flex items-center justify-between gap-2 transition-colors ${
                    enabled
                      ? 'bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-950 border-slate-900 dark:border-slate-100 font-medium'
                      : 'bg-surface-panel text-ink-secondary border-border-hairline hover:bg-surface-muted'
                  }`}
                >
                  <span className="truncate">{tx(language, sec.en, sec.ne)}</span>
                  <span className="font-mono text-xs shrink-0">{enabled ? 'ON' : 'OFF'}</span>
                </button>
              );
            })}
          </div>
          <p className="text-ink-muted">
            {tx(
              language,
              'Note: Settings is locked to Owner accounts and cannot be granted here.',
              'नोट: सेटिङ मालिक खातामा मात्र सीमित छ र यहाँबाट खोल्न मिल्दैन।'
            )}
          </p>
        </div>

        {/* Permitted Actions */}
        <div className="p-3 rounded-lg border border-border-hairline bg-surface-muted/40 space-y-2.5">
          <p className="font-semibold text-ink-primary">
            {tx(language, 'Allowed Operational Actions', 'अनुमतित कार्य अधिकारहरू')}
          </p>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            {EDITABLE_MATRIX_ACTIONS.map((act) => {
              const enabled = activeActionSet.has(act.id);
              return (
                <button
                  key={act.id}
                  type="button"
                  aria-pressed={enabled}
                  onClick={() => toggleAction(act.id)}
                  className={`min-h-10 px-3 py-1.5 rounded-md border text-left flex items-center justify-between gap-2 transition-colors ${
                    enabled
                      ? 'bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-950 border-slate-900 dark:border-slate-100 font-medium'
                      : 'bg-surface-panel text-ink-secondary border-border-hairline hover:bg-surface-muted'
                  }`}
                >
                  <span className="truncate">{tx(language, act.en, act.ne)}</span>
                  <span className="font-mono text-xs shrink-0">{enabled ? 'ON' : 'OFF'}</span>
                </button>
              );
            })}
          </div>
        </div>
      </div>

      {statusMsg && (
        <p role="status" className="p-2 rounded border border-status-positive-border bg-status-positive-soft text-xs text-status-positive">
          {statusMsg}
        </p>
      )}
    </div>
  );
};
