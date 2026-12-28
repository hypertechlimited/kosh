import { tx } from '../core/i18n';
import { canPerformAction, isReadOnlyRole, type RestrictedAction, type StaffRole } from '../core/security';
import type { KoshLedgerState, Language } from '../core/types';

export interface LedgerActionDeps {
  state: KoshLedgerState;
  language: Language;
  activeWorkspaceId: string;
  activeDateAd: string;
  activeActorName?: string;
  activeStaffRole?: StaffRole | null;
  isOnline: boolean;
  commitState: (next: KoshLedgerState, toastMsg?: string) => void;
  setNotice: React.Dispatch<React.SetStateAction<string | null>>;
  withActiveActor: (base: KoshLedgerState) => KoshLedgerState;
  restoreCompanyOperator: (next: KoshLedgerState, original: KoshLedgerState) => KoshLedgerState;
  runWithDaybookGuard: (
    targetDateAd: string,
    actionLabel: string,
    build: (base: KoshLedgerState) => { next: KoshLedgerState; toastMsg?: string }
  ) => void;
}

const HOOK_ACTION_ERRORS: Partial<Record<RestrictedAction, [string, string]>> = {
  EDIT_COMPANY: ['Owner or Accountant required for merchant QR.', 'QR अपडेट गर्न मालिक वा लेखापाल चाहिन्छ।'],
  PURCHASES_TDS: ['Owner or Accountant required for purchases/payroll.', 'खरिद/तलबको लागि मालिक वा लेखापाल चाहिन्छ।'],
  REPORTS_VIEW: ['Owner or Accountant required for ledger/assets.', 'खाता/सम्पत्तिको लागि मालिक वा लेखापाल चाहिन्छ।'],
  CLOSE_DAYBOOK: ['Owner or Accountant required to close books.', 'खाता बन्द गर्न मालिक वा लेखापाल चाहिन्छ।'],
  MANAGE_SECURITY: ['Owner access required for tax packs/plugins.', 'कर प्याक/प्लगइनको लागि मालिक चाहिन्छ।'],
  BANK_RECON: ['Owner or Accountant required for bank recon.', 'बैंक मिलानको लागि मालिक वा लेखापाल चाहिन्छ।'],
};

export function assertHookMutable(
  role: StaffRole | null | undefined,
  language: Language,
  action?: RestrictedAction
): void {
  if (isReadOnlyRole(role)) {
    throw new Error(
      tx(
        language,
        'Read-only Auditor account cannot modify accounting books.',
        'अडिटर (हेर्ने मात्र) खाताबाट विवरण परिवर्तन गर्न मिल्दैन।'
      )
    );
  }
  if (action && !canPerformAction(role, action)) {
    const [en, ne] = HOOK_ACTION_ERRORS[action] ?? ['Permission denied for this role.', 'यो भूमिकाको लागि अनुमति छैन।'];
    throw new Error(tx(language, en, ne));
  }
}
