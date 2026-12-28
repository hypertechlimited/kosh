import { tx } from '../core/i18n';
import {
  canPerformAction,
  isReadOnlyRole,
  type RestrictedAction,
  type RolePermissionMatrix,
  type StaffRole,
} from '../core/security';
import type { KoshLedgerState, Language } from '../core/types';

export interface LedgerActionDeps {
  state: KoshLedgerState;
  language: Language;
  activeWorkspaceId: string;
  activeDateAd: string;
  activeActorName?: string;
  activeStaffRole?: StaffRole | null;
  roleMatrix?: RolePermissionMatrix;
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
  GATES_LOG: ['Gatekeeper or authorized staff required for vehicle entry.', 'सवारी दर्ताको लागि अनुमति प्राप्त भूमिका चाहिन्छ।'],
  GATEPASS_MANAGE: ['Gatekeeper or authorized staff required for gate pass.', 'गेटपास व्यवस्थापनको लागि अनुमति चाहिन्छ।'],
  CHALLAN_MANAGE: ['Storekeeper or Dispatch role required for challans.', 'चलानी व्यवस्थापनको लागि अनुमति चाहिन्छ।'],
  VCTS_MANAGE: ['Dispatch or Accountant role required for VCTS updates.', 'VCTS अपडेटको लागि अनुमति चाहिन्छ।'],
  CONVERT_CHALLAN: ['Billing or Dispatch authorization required to convert challan.', 'चलानीलाई बिलमा बदल्न अनुमति चाहिन्छ।'],
};

export function assertHookMutable(
  role: StaffRole | null | undefined,
  language: Language,
  action?: RestrictedAction,
  roleMatrix?: RolePermissionMatrix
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
  if (action && !canPerformAction(role, action, roleMatrix)) {
    const [en, ne] = HOOK_ACTION_ERRORS[action] ?? ['Permission denied for this role.', 'यो भूमिकाको लागि अनुमति छैन।'];
    throw new Error(tx(language, en, ne));
  }
}
