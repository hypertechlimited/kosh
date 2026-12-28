import React, { useEffect, useMemo, useState } from 'react';
import { tx } from '../../core/i18n';
import type { SettingsTabId } from '../../core/navigation';
import { getAllowedSettingsTabs, type PinLockConfig, type StaffRole } from '../../core/security';
import type { OutboxItemKind } from '../../core/offlineOutbox';
import type { AuditAction, CompanyProfile, KoshLedgerState, Language, TaxSlabScheme } from '../../core/types';
import type { ThemeMode } from '../../hooks/useTheme';
import { SegmentedTabs, Tooltip } from '../ui';
import { BusinessTaxTab } from './BusinessTaxTab';
import { PrintReceiptsTab } from './PrintReceiptsTab';
import { ProfileTab } from './ProfileTab';
import { SecurityRolesTab } from './SecurityRolesTab';
import { SyncVaultTab } from './SyncVaultTab';
import { SystemExtensionsTab } from './SystemExtensionsTab';

export interface AccountSettingsViewProps {
  state: KoshLedgerState;
  workspaceId: string;
  workspaceCount: number;
  language: Language;
  themeMode: ThemeMode;
  requestedSubTab?: string;
  focusTarget?: string;
  lastBackupIso?: string | null;
  snapshotCount: number;
  pinConfig: PinLockConfig | null;
  activeStaffId?: string | null;
  activeStaffName?: string | null;
  activeStaffRole?: StaffRole | null;
  onSetLanguage: (lang: Language) => void;
  onSetThemeMode: (mode: ThemeMode) => void;
  onSaveOperatorName: (name: string) => void;
  onOpenWorkspaceModal: () => void;
  onUpdateCompany: (updates: Partial<CompanyProfile>) => void;
  onUpdateTerminalId: (terminalId: string) => void;
  onStartFreshLedger?: (input: {
    legalName: string;
    tradeName?: string;
    panVatNo: string;
    address: string;
    phone: string;
    operatorName: string;
    activeDateAd: string;
    openingCash?: number;
    openingBank?: number;
    taxSlabScheme?: TaxSlabScheme;
  }) => void;
  onSavePinConfig: (config: PinLockConfig) => void;
  onClearPinConfig: () => void;
  onChangeOwnPin?: (currentPin: string, newPin: string) => Promise<{ ok: boolean; error?: string }>;
  onAuditStaffEvent?: (
    action: AuditAction,
    summary: string,
    meta?: Record<string, unknown>
  ) => void;
  onLockNow: () => void;
  onBackupExported: () => void;
  onApplyRestoredState: (restoredState: KoshLedgerState) => void;
  onSaveSnapshotNow?: () => void;
  onTogglePlugin?: (pluginId: string, enabled: boolean) => void;
  onSaveCustomBankParser?: (spec: import('../../core/plugins/types').CustomBankParserSpec) => void;
  onRemoveCustomBankParser?: (parserId: string) => void;
  onInstallSignedPack?: (verified: import('../../core/plugins/signedPacks').VerifyPluginPackResult) => void;
  onRemoveSignedPack?: (packId: string) => void;
  onPinPublisherKey?: (input: { keyId: string; label: string; publicKeySpkiBase64: string }) => void;
  onRevokePublisherKey?: (keyId: string) => void;
  onOpenAuditReport?: () => void;
  onEnqueueOutbox?: (input: {
    idempotencyKey: string;
    kind: OutboxItemKind;
    label: string;
    targetUrl?: string;
    payload: unknown;
  }) => { enqueued: boolean; reason?: string };
  onExportBackup?: () => void;
  onResetDemo: () => void;
  onFactoryWipe?: () => void;
}

const ALL_TABS: { id: SettingsTabId; en: string; ne: string }[] = [
  { id: 'profile', en: 'Profile', ne: 'प्रोफाइल' },
  { id: 'business', en: 'Business & Tax', ne: 'व्यवसाय र कर' },
  { id: 'print', en: 'Print & Receipts', ne: 'प्रिन्ट र रसिद' },
  { id: 'security', en: 'Security & Roles', ne: 'सुरक्षा र भूमिका' },
  { id: 'sync', en: 'Sync & Vault', ne: 'सिङ्क र भल्ट' },
  { id: 'system', en: 'System & Plugins', ne: 'प्रणाली र प्लगइन' },
];

function isValidSettingsTab(val?: string): val is SettingsTabId {
  return (
    val === 'profile' ||
    val === 'business' ||
    val === 'print' ||
    val === 'security' ||
    val === 'sync' ||
    val === 'system'
  );
}

export const AccountSettingsView: React.FC<AccountSettingsViewProps> = ({
  state,
  workspaceId,
  workspaceCount,
  language,
  themeMode,
  requestedSubTab,
  focusTarget,
  lastBackupIso,
  snapshotCount,
  pinConfig,
  activeStaffId,
  activeStaffName,
  activeStaffRole,
  onSetLanguage,
  onSetThemeMode,
  onSaveOperatorName,
  onOpenWorkspaceModal,
  onUpdateCompany,
  onUpdateTerminalId,
  onStartFreshLedger,
  onSavePinConfig,
  onClearPinConfig,
  onChangeOwnPin,
  onAuditStaffEvent,
  onLockNow,
  onBackupExported,
  onApplyRestoredState,
  onSaveSnapshotNow,
  onTogglePlugin,
  onSaveCustomBankParser,
  onRemoveCustomBankParser,
  onInstallSignedPack,
  onRemoveSignedPack,
  onPinPublisherKey,
  onRevokePublisherKey,
  onOpenAuditReport,
  onEnqueueOutbox,
  onExportBackup,
  onResetDemo,
  onFactoryWipe,
}) => {
  const allowedTabs = useMemo(
    () => getAllowedSettingsTabs(activeStaffRole),
    [activeStaffRole]
  );

  const tabItems = useMemo(
    () =>
      ALL_TABS.filter((t) => allowedTabs.includes(t.id)).map((t) => ({
        id: t.id,
        label: tx(language, t.en, t.ne),
      })),
    [allowedTabs, language]
  );

  const resolveTab = (candidate?: string): SettingsTabId => {
    if (isValidSettingsTab(candidate) && allowedTabs.includes(candidate)) {
      return candidate;
    }
    return allowedTabs[0] ?? 'profile';
  };

  const [activeTab, setActiveTab] = useState<SettingsTabId>(() => resolveTab(requestedSubTab));

  useEffect(() => {
    setActiveTab((current) => {
      if (requestedSubTab && isValidSettingsTab(requestedSubTab) && allowedTabs.includes(requestedSubTab)) {
        return requestedSubTab;
      }
      if (!allowedTabs.includes(current)) {
        return allowedTabs[0] ?? 'profile';
      }
      return current;
    });
  }, [requestedSubTab, allowedTabs]);

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3">
        <div className="flex items-center gap-2">
          <h2 className="text-lg font-semibold text-ink-primary">
            {tx(language, 'Account & Settings', 'खाता र सेटिङ')}
          </h2>
          <Tooltip
            label={tx(language, 'Settings scope', 'सेटिङ जानकारी')}
            text={tx(
              language,
              'Owner-only workspace controls: profile, tax defaults, print layouts, roles, sync vault, BS calendar, and extensions.',
              'मालिक-मात्र सेटिङ: प्रोफाइल, कर, प्रिन्ट, भूमिका, सिङ्क, बि.सं. पात्रो र प्लगइन।'
            )}
          />
        </div>

        <div className="overflow-x-auto pb-1">
          <SegmentedTabs
            value={activeTab}
            onChange={setActiveTab}
            ariaLabel={tx(language, 'Account and settings sections', 'खाता र सेटिङ खण्डहरू')}
            items={tabItems}
          />
        </div>
      </div>

      {activeTab === 'profile' && (
        <ProfileTab
          company={state.company}
          language={language}
          themeMode={themeMode}
          activeStaffId={activeStaffId}
          activeStaffName={activeStaffName}
          activeStaffRole={activeStaffRole}
          pinLockEnabled={Boolean(pinConfig?.enabled)}
          pinConfig={pinConfig}
          workspaceCount={workspaceCount}
          focusTarget={focusTarget}
          onSaveOperatorName={onSaveOperatorName}
          onSetLanguage={onSetLanguage}
          onSetThemeMode={onSetThemeMode}
          onOpenWorkspaceModal={onOpenWorkspaceModal}
          onLockNow={onLockNow}
          onChangeOwnPin={onChangeOwnPin}
        />
      )}

      {activeTab === 'business' && allowedTabs.includes('business') && (
        <BusinessTaxTab
          company={state.company}
          language={language}
          activeStaffRole={activeStaffRole}
          focusTarget={focusTarget}
          onUpdateCompany={onUpdateCompany}
          onUpdateTerminalId={onUpdateTerminalId}
          onStartFreshLedger={onStartFreshLedger}
        />
      )}

      {activeTab === 'print' && allowedTabs.includes('print') && (
        <PrintReceiptsTab
          state={state}
          language={language}
          activeStaffRole={activeStaffRole}
          focusTarget={focusTarget}
          onUpdateCompany={onUpdateCompany}
        />
      )}

      {activeTab === 'security' && allowedTabs.includes('security') && (
        <SecurityRolesTab
          language={language}
          operatorName={state.company.operatorName || 'Owner'}
          pinConfig={pinConfig}
          activeStaffId={activeStaffId}
          activeStaffRole={activeStaffRole}
          focusTarget={focusTarget}
          onSavePinConfig={onSavePinConfig}
          onClearPinConfig={onClearPinConfig}
          onLockNow={onLockNow}
          onAuditStaffEvent={onAuditStaffEvent}
        />
      )}

      {activeTab === 'sync' && allowedTabs.includes('sync') && (
        <SyncVaultTab
          state={state}
          workspaceId={workspaceId}
          language={language}
          lastBackupIso={lastBackupIso}
          snapshotCount={snapshotCount}
          activeStaffRole={activeStaffRole}
          focusTarget={focusTarget}
          onBackupExported={onBackupExported}
          onApplyRestoredState={onApplyRestoredState}
          onSaveSnapshotNow={onSaveSnapshotNow}
        />
      )}

      {activeTab === 'system' && allowedTabs.includes('system') && (
        <SystemExtensionsTab
          state={state}
          language={language}
          pinConfig={pinConfig}
          activeStaffRole={activeStaffRole}
          onTogglePlugin={onTogglePlugin}
          onSaveCustomBankParser={onSaveCustomBankParser}
          onRemoveCustomBankParser={onRemoveCustomBankParser}
          onInstallSignedPack={onInstallSignedPack}
          onRemoveSignedPack={onRemoveSignedPack}
          onPinPublisherKey={onPinPublisherKey}
          onRevokePublisherKey={onRevokePublisherKey}
          onOpenAuditReport={onOpenAuditReport}
          onEnqueueOutbox={onEnqueueOutbox}
          onExportBackup={onExportBackup}
          onResetDemo={onResetDemo}
          onFactoryWipe={onFactoryWipe}
        />
      )}
    </div>
  );
};
