import React from 'react';
import { Copy, Download, Trash2, UserPlus } from 'lucide-react';
import {
  fromDevanagariDigits,
  getFiscalYearRuleNote,
  type BsDateParts,
} from '../../core/bikramSambat';
import { tx } from '../../core/i18n';
import {
  ALL_STAFF_ROLES,
  getStaffRoleLabel,
  getStaffRoleSummary,
  type StaffRole,
} from '../../core/security';
import type { Language, TaxSlabScheme } from '../../core/types';
import { Button, SelectField, StatusLabel, TextField } from '../ui';
import type { OnboardingStaffDraft } from './OnboardingWizard';

interface OnboardingSteps234Props {
  step: 2 | 3 | 4;
  language: Language;
  bsInfo: { valid: boolean; bs?: BsDateParts | null; fy: string };
  activeDateAd: string;
  taxSlabScheme: TaxSlabScheme;
  onSelectTaxSlab: (scheme: TaxSlabScheme) => void;
  openingCash: string;
  onChangeOpeningCash: (v: string) => void;
  openingBank: string;
  onChangeOpeningBank: (v: string) => void;
  parsedOpeningTotal: number;
  ownerName: string;
  onChangeOwnerName: (v: string) => void;
  ownerPin: string;
  onChangeOwnerPin: (v: string) => void;
  ownerPinConfirm: string;
  onChangeOwnerPinConfirm: (v: string) => void;
  autoLockMinutes: string;
  onChangeAutoLockMinutes: (v: string) => void;
  lockOnHide: boolean;
  onToggleLockOnHide: () => void;
  recoveryKey: string;
  recoveryCopied: boolean;
  onCopyRecoveryKey: () => void;
  legalName: string;
  panVatNo: string;
  isVatRegistered: boolean;
  staffNameDraft: string;
  onChangeStaffNameDraft: (v: string) => void;
  staffRoleDraft: StaffRole;
  onChangeStaffRoleDraft: (v: StaffRole) => void;
  staffPinDraft: string;
  onChangeStaffPinDraft: (v: string) => void;
  staffList: OnboardingStaffDraft[];
  onAddStaffDraft: () => void;
  onRemoveStaffDraft: (id: string) => void;
}

export const OnboardingSteps234: React.FC<OnboardingSteps234Props> = ({
  step,
  language,
  bsInfo,
  activeDateAd,
  taxSlabScheme,
  onSelectTaxSlab,
  openingCash,
  onChangeOpeningCash,
  openingBank,
  onChangeOpeningBank,
  parsedOpeningTotal,
  ownerName,
  onChangeOwnerName,
  ownerPin,
  onChangeOwnerPin,
  ownerPinConfirm,
  onChangeOwnerPinConfirm,
  autoLockMinutes,
  onChangeAutoLockMinutes,
  lockOnHide,
  onToggleLockOnHide,
  recoveryKey,
  recoveryCopied,
  onCopyRecoveryKey,
  legalName,
  panVatNo,
  isVatRegistered,
  staffNameDraft,
  onChangeStaffNameDraft,
  staffRoleDraft,
  onChangeStaffRoleDraft,
  staffPinDraft,
  onChangeStaffPinDraft,
  staffList,
  onAddStaffDraft,
  onRemoveStaffDraft,
}) => {
  if (step === 2) {
    return (
      <div className="space-y-4">
        <div className="border-b border-border-hairline pb-3">
          <h2 className="text-base font-semibold text-ink-primary">
            {tx(language, 'Step 2 · Fiscal Year & Opening Balances', 'चरण २ · आर्थिक वर्ष र सुरु मौज्दात')}
          </h2>
          <p className="text-xs text-ink-muted mt-0.5">
            {tx(
              language,
              'Enter opening Cash and Bank amounts only if migrating existing balances. Leave at 0 to start completely empty.',
              'पहिलेको मौज्दात भए मात्र नगद/बैंक रकम राख्नुहोस्। शून्यबाट सुरु गर्न ० छोड्नुहोस्।'
            )}
          </p>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div className="p-3.5 rounded-lg border border-border-hairline bg-surface-muted space-y-1 text-xs">
            <p className="text-ink-muted">{tx(language, 'Detected Fiscal Year', 'आर्थिक वर्ष')}</p>
            <p className="text-base font-semibold font-mono tabular-nums text-ink-primary">
              FY {bsInfo.fy}
            </p>
            <p className="text-ink-muted font-mono">{bsInfo.bs?.display ?? activeDateAd}</p>
            {bsInfo.bs && (
              <p className="text-ink-secondary pt-0.5 leading-snug">
                {getFiscalYearRuleNote(bsInfo.bs, bsInfo.fy, language)}
              </p>
            )}
          </div>
          <SelectField
            id="onb-slab"
            label={tx(language, 'Payroll Tax Schedule', 'तलब आयकर तालिका')}
            value={taxSlabScheme}
            onChange={(e) => onSelectTaxSlab(e.target.value as TaxSlabScheme)}
          >
            <option value="FY_2083_84_UNIFIED">
              {tx(language, 'FY 2083/84 Unified (10L–40L · 1%–29%)', 'आ.व. २०८३/८४ एकीकृत (१०–४० लाख)')}
            </option>
            <option value="FY_2082_83_CLASSIC">
              {tx(language, 'FY 2082/83 Classic (5L/6L · 1%–39%)', 'आ.व. २०८२/८३ पुरानो (५/६ लाख)')}
            </option>
          </SelectField>
          <TextField
            id="onb-open-cash"
            label={tx(language, 'Opening Cash in Hand (NPR)', 'सुरुको नगद मौज्दात (रु)')}
            inputMode="decimal"
            value={openingCash}
            onChange={(e) => onChangeOpeningCash(fromDevanagariDigits(e.target.value))}
            className="font-mono tabular-nums"
          />
          <TextField
            id="onb-open-bank"
            label={tx(language, 'Opening Bank Balance (NPR)', 'सुरुको बैंक मौज्दात (रु)')}
            inputMode="decimal"
            value={openingBank}
            onChange={(e) => onChangeOpeningBank(fromDevanagariDigits(e.target.value))}
            className="font-mono tabular-nums"
          />
        </div>

        <div className="p-3.5 rounded-lg border border-border-hairline bg-surface-muted flex flex-wrap items-center justify-between gap-2 text-xs">
          <span className="text-ink-secondary">
            {tx(language, 'Opening Owner Capital (GL 3010)', 'सुरुको पुँजी (GL 3010)')}
          </span>
          <span className="font-mono font-semibold tabular-nums text-ink-primary">
            NPR {parsedOpeningTotal.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
          </span>
        </div>
        <p className="text-xs text-ink-muted">
          {tx(
            language,
            'Starting clean: 0 invoices, 0 purchases, 0 inventory items, standard Nepal Chart of Accounts ready.',
            'सफा सुरुवात: ० बीजक, ० खरिद, ० सामान, मानक नेपाल खाता सूची तयार।'
          )}
        </p>
      </div>
    );
  }

  if (step === 3) {
    return (
      <div className="space-y-4">
        <div className="border-b border-border-hairline pb-3">
          <h2 className="text-base font-semibold text-ink-primary">
            {tx(language, 'Step 3 · Register Owner & Security PIN', 'चरण ३ · मालिक खाता र सुरक्षा पिन')}
          </h2>
          <p className="text-xs text-ink-muted mt-0.5">
            {tx(
              language,
              'Your PIN is hashed locally using salted PBKDF2-SHA256 (120,000 iterations) and activates multi-staff role protection.',
              'तपाईंको पिन PBKDF2-SHA256 द्वारा सुरक्षित गरी कर्मचारी भूमिका नियन्त्रण सक्रिय गरिन्छ।'
            )}
          </p>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div className="sm:col-span-2">
            <TextField
              id="onb-owner-name"
              label={tx(language, 'Owner Full Name *', 'मालिकको पूरा नाम *')}
              value={ownerName}
              onChange={(e) => onChangeOwnerName(e.target.value)}
              placeholder={tx(language, 'e.g. Saroj Poudel', 'उदा. सरोज पौडेल')}
            />
          </div>
          <TextField
            id="onb-owner-pin"
            label={tx(language, 'Owner PIN (4–6 digits) *', 'मालिक पिन (४–६ अंक) *')}
            type="password"
            inputMode="numeric"
            maxLength={6}
            value={ownerPin}
            onChange={(e) => onChangeOwnerPin(fromDevanagariDigits(e.target.value).replace(/\D/g, '').slice(0, 6))}
            placeholder="••••"
            className="font-mono"
          />
          <TextField
            id="onb-owner-pin-confirm"
            label={tx(language, 'Confirm Owner PIN *', 'पिन पुष्टि *')}
            type="password"
            inputMode="numeric"
            maxLength={6}
            value={ownerPinConfirm}
            onChange={(e) => onChangeOwnerPinConfirm(fromDevanagariDigits(e.target.value).replace(/\D/g, '').slice(0, 6))}
            placeholder="••••"
            className="font-mono"
          />
          <SelectField
            id="onb-autolock"
            label={tx(language, 'Auto-Lock Timeout', 'स्वतः लक समय')}
            value={autoLockMinutes}
            onChange={(e) => onChangeAutoLockMinutes(e.target.value)}
          >
            <option value="2">{tx(language, '2 minutes idle', '२ मिनेट')}</option>
            <option value="5">{tx(language, '5 minutes idle', '५ मिनेट')}</option>
            <option value="10">{tx(language, '10 minutes idle (Recommended)', '१० मिनेट (सिफारिस)')}</option>
            <option value="15">{tx(language, '15 minutes idle', '१५ मिनेट')}</option>
            <option value="30">{tx(language, '30 minutes idle', '३० मिनेट')}</option>
            <option value="60">{tx(language, '60 minutes idle', '६० मिनेट')}</option>
          </SelectField>
          <div className="flex items-end">
            <button
              type="button"
              aria-pressed={lockOnHide}
              onClick={onToggleLockOnHide}
              className={`w-full min-h-11 px-3 rounded-md border text-xs font-medium text-left transition-colors ${
                lockOnHide
                  ? 'border-teal-600 dark:border-teal-500 bg-teal-50/70 dark:bg-teal-950/40 text-teal-900 dark:text-teal-200'
                  : 'border-border-strong bg-surface-panel text-ink-secondary'
              }`}
            >
              {lockOnHide
                ? tx(language, 'Lock on tab hide: ON', 'ट्याब लुक्दा लक: सक्रिय')
                : tx(language, 'Lock on tab hide: OFF', 'ट्याब लुक्दा लक: बन्द')}
            </button>
          </div>
        </div>

        {recoveryKey && (
          <div className="p-3.5 rounded-lg border border-status-caution-border bg-amber-50/70 dark:bg-amber-950/30 space-y-2 text-xs">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="font-semibold text-status-caution">
                {tx(language, 'One-Time Owner Recovery Key', 'एकपटक मात्र देखिने रिकभरी की')}
              </span>
              <div className="flex items-center gap-1.5">
                <Button type="button" size="sm" variant="secondary" onClick={onCopyRecoveryKey}>
                  <Copy className="w-3.5 h-3.5" aria-hidden="true" />
                  {recoveryCopied ? tx(language, 'Copied', 'कपी भयो') : tx(language, 'Copy', 'कपी')}
                </Button>
                <Button
                  type="button"
                  size="sm"
                  variant="secondary"
                  onClick={() => {
                    const content = `Kosh Owner Recovery Key\nBusiness: ${legalName || 'Kosh'}\nPAN: ${panVatNo || '-'}\nKey: ${recoveryKey}\nKeep offline to reset a forgotten Owner PIN.`;
                    const blob = new Blob([content], { type: 'text/plain;charset=utf-8' });
                    const url = URL.createObjectURL(blob);
                    const a = document.createElement('a');
                    a.href = url;
                    a.download = `kosh-recovery-${panVatNo || 'key'}.txt`;
                    a.click();
                    URL.revokeObjectURL(url);
                  }}
                >
                  <Download className="w-3.5 h-3.5" aria-hidden="true" />
                  .txt
                </Button>
              </div>
            </div>
            <p className="font-mono text-sm font-bold tracking-wide text-ink-primary select-all">
              {recoveryKey}
            </p>
            <p className="text-status-caution">
              {tx(
                language,
                'Saved only as a salted hash. Keep this offline to reset a forgotten Owner PIN.',
                'ह्यास मात्र सुरक्षित हुन्छ। मालिक पिन बिर्सिएमा रिसेट गर्न सुरक्षित राख्नुहोस्।'
              )}
            </p>
          </div>
        )}
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <div className="border-b border-border-hairline pb-3">
        <h2 className="text-base font-semibold text-ink-primary">
          {tx(language, 'Step 4 · Add Staff (Optional) & Launch', 'चरण ४ · कर्मचारी थप्नुहोस् (ऐच्छिक) र सुरु')}
        </h2>
        <p className="text-xs text-ink-muted mt-0.5">
          {tx(
            language,
            'Add Cashier, Accountant, or Auditor PIN accounts now, or skip and manage them anytime under Settings → Security & Roles.',
            'अहिले क्यासियर, लेखापाल वा अडिटर थप्नुहोस्, वा पछि सेटिङ → सुरक्षा र भूमिका बाट थप्नुहोस्।'
          )}
        </p>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-12 gap-2 items-end">
        <div className="sm:col-span-4">
          <TextField
            id="onb-staff-name"
            label={tx(language, 'Staff Name', 'कर्मचारीको नाम')}
            value={staffNameDraft}
            onChange={(e) => onChangeStaffNameDraft(e.target.value)}
            placeholder={tx(language, 'e.g. Sita Rai', 'उदा. सीता राई')}
          />
        </div>
        <div className="sm:col-span-3">
          <SelectField
            id="onb-staff-role"
            label={tx(language, 'Role', 'भूमिका')}
            value={staffRoleDraft}
            onChange={(e) => onChangeStaffRoleDraft(e.target.value as StaffRole)}
          >
            {ALL_STAFF_ROLES.map((r) => (
              <option key={r} value={r}>
                {getStaffRoleLabel(r, language)}
              </option>
            ))}
          </SelectField>
        </div>
        <div className="sm:col-span-3">
          <TextField
            id="onb-staff-pin"
            label={tx(language, 'Unique PIN', 'फरक पिन')}
            type="password"
            inputMode="numeric"
            maxLength={6}
            value={staffPinDraft}
            onChange={(e) => onChangeStaffPinDraft(fromDevanagariDigits(e.target.value).replace(/\D/g, '').slice(0, 6))}
            placeholder="4–6 digits"
            className="font-mono"
          />
        </div>
        <div className="sm:col-span-2">
          <Button type="button" size="sm" variant="secondary" className="w-full h-11" onClick={onAddStaffDraft}>
            <UserPlus className="w-3.5 h-3.5" aria-hidden="true" />
            {tx(language, 'Add', 'थप')}
          </Button>
        </div>
      </div>

      <p className="text-xs text-ink-muted">
        {getStaffRoleSummary(staffRoleDraft, language)}
      </p>

      <div className="divide-y divide-border-hairline border border-border-hairline rounded-lg overflow-hidden text-xs">
        <div className="px-3.5 py-2.5 flex items-center justify-between gap-2 bg-teal-50/40 dark:bg-teal-950/20">
          <div>
            <p className="font-semibold text-ink-primary">{ownerName}</p>
            <p className="text-ink-muted">{getStaffRoleLabel('OWNER', language)}</p>
          </div>
          <StatusLabel tone="positive" showIcon={false}>
            {tx(language, 'Primary Owner', 'मुख्य मालिक')}
          </StatusLabel>
        </div>
        {staffList.map((s) => (
          <div key={s.id} className="px-3.5 py-2.5 flex items-center justify-between gap-2">
            <div>
              <p className="font-medium text-ink-primary">{s.name}</p>
              <p className="text-ink-muted">{getStaffRoleLabel(s.role, language)}</p>
            </div>
            <button
              type="button"
              onClick={() => onRemoveStaffDraft(s.id)}
              aria-label={`Remove ${s.name}`}
              className="p-1.5 text-slate-400 hover:text-rose-700 dark:hover:text-rose-400 rounded"
            >
              <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
            </button>
          </div>
        ))}
      </div>

      <div className="p-3.5 rounded-lg border border-border-hairline bg-surface-muted grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs">
        <div>
          <p className="text-ink-muted">{tx(language, 'Business', 'व्यवसाय')}</p>
          <p className="font-semibold text-ink-primary">{legalName}</p>
          <p className="font-mono text-ink-secondary">
            PAN {panVatNo} · {isVatRegistered ? 'VAT 13%' : 'PAN-Only'} · FY {bsInfo.fy}
          </p>
        </div>
        <div>
          <p className="text-ink-muted">{tx(language, 'Opening Capital', 'सुरुको पुँजी')}</p>
          <p className="font-semibold font-mono tabular-nums text-ink-primary">
            NPR {parsedOpeningTotal.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
          </p>
          <p className="text-ink-secondary tabular-nums">
            {1 + staffList.length} {tx(language, 'account(s) ready', 'खाता तयार')}
          </p>
        </div>
      </div>
    </div>
  );
};
