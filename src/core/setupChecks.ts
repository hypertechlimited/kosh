import type { ShortLinkSlug } from './navigation';
import type { HelpSetupCheck } from '../components/shell/HelpDrawer';

export interface SetupChecksInput {
  panVatNo: string;
  pinEnabled: boolean;
  recoveryConfigured: boolean;
  neverExported: boolean;
  backupOverdue: boolean;
  daysSinceBackup: number | null;
  trialBalanceBalanced: boolean;
  auditValid: boolean;
  pendingCbmsCount: number;
}

export function buildHelpSetupChecks(input: SetupChecksInput): HelpSetupCheck[] {
  return [
    {
      id: 'pan',
      labelEn: '9-digit PAN/VAT configured',
      labelNe: '९ अंकको PAN/VAT दर्ता',
      ok: /^\d{9}$/.test(input.panVatNo),
      slug: 'setup-company' as ShortLinkSlug,
    },
    {
      id: 'pin',
      labelEn: 'Session PIN lock enabled',
      labelNe: 'सत्र पिन लक सक्रिय',
      ok: input.pinEnabled,
      slug: 'security-pin' as ShortLinkSlug,
    },
    {
      id: 'recovery',
      labelEn: 'Owner Recovery Key configured',
      labelNe: 'मालिक रिकभरी की सुरक्षित',
      ok: input.recoveryConfigured,
      slug: 'security-pin' as ShortLinkSlug,
    },
    {
      id: 'backup',
      labelEn: 'Recent offline backup',
      labelNe: 'हालको अफलाइन ब्याकअप',
      ok: !input.neverExported && !input.backupOverdue,
      detailEn: input.neverExported ? 'No backup exported yet' : `${input.daysSinceBackup ?? 0}d ago`,
      detailNe: input.neverExported ? 'ब्याकअप लिइएको छैन' : `${input.daysSinceBackup ?? 0} दिनअघि`,
      slug: 'backup-restore' as ShortLinkSlug,
    },
    {
      id: 'tb',
      labelEn: 'Trial balance balanced',
      labelNe: 'सन्तुलन परीक्षण मिलेको',
      ok: input.trialBalanceBalanced,
      slug: 'khata-reports' as ShortLinkSlug,
    },
    {
      id: 'audit',
      labelEn: 'SHA-256 audit chain intact',
      labelNe: 'SHA-256 अडिट चेन शुद्ध',
      ok: input.auditValid,
      slug: 'khata-reports' as ShortLinkSlug,
    },
    {
      id: 'cbms',
      labelEn: 'CBMS queue synced',
      labelNe: 'CBMS कतार सिङ्क भएको',
      ok: input.pendingCbmsCount === 0,
      detailEn: input.pendingCbmsCount > 0 ? `${input.pendingCbmsCount} pending` : undefined,
      detailNe: input.pendingCbmsCount > 0 ? `${input.pendingCbmsCount} बाँकी` : undefined,
      slug: 'maskebari' as ShortLinkSlug,
    },
  ];
}
