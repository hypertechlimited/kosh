import type { StaffRole } from '../core/security';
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
