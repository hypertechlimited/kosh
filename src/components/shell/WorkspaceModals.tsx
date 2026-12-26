import React, { lazy, Suspense } from 'react';
import type { GuideTopicId, ShortLinkSlug } from '../../core/navigation';
import type { StaffRole } from '../../core/security';
import type { DaybookClosingRecord, KoshLedgerState, Language } from '../../core/types';
import type { WorkspaceMeta } from '../../storage/koshStore';
import type { ComponentProps } from 'react';
import { ShortcutsModal, type ShortcutEntry } from './ShortcutsModal';
import type { HelpSetupCheck } from './HelpDrawer';
import type { WorkspaceSwitcherModal as WorkspaceSwitcherModalType } from '../WorkspaceSwitcherModal';
import type { DaybookClosingModal as DaybookClosingModalType } from '../DaybookClosingModal';

const WorkspaceSwitcherModal = lazy(() =>
  import('../WorkspaceSwitcherModal').then((m) => ({ default: m.WorkspaceSwitcherModal }))
);
const DaybookClosingModal = lazy(() =>
  import('../DaybookClosingModal').then((m) => ({ default: m.DaybookClosingModal }))
);
const DaybookOverrideModal = lazy(() =>
  import('../DaybookOverrideModal').then((m) => ({ default: m.DaybookOverrideModal }))
);
const ManualQuickDrawer = lazy(() =>
  import('../guide/ManualQuickDrawer').then((m) => ({ default: m.ManualQuickDrawer }))
);
const HelpDrawer = lazy(() =>
  import('./HelpDrawer').then((m) => ({ default: m.HelpDrawer }))
);

export interface PendingOverrideState {
  closedRecord: DaybookClosingRecord;
  targetDateAd: string;
  actionLabel: string;
}

export interface WorkspaceModalsProps {
  language: Language;
  state: KoshLedgerState;
  shortcuts: { key: string; en: string; ne: string }[] & readonly ShortcutEntry[];
  shortcutsTitleLabel: string;
  activeNav: string;
  activeStaffRole: StaffRole | null;
  helpSetupChecks: HelpSetupCheck[];
  showShortcutsModal: boolean;
  onCloseShortcuts: () => void;
  showWorkspaceModal: boolean;
  onCloseWorkspace: () => void;
  activeWorkspaceId: string;
  workspaces: WorkspaceMeta[];
  onSwitchWorkspace: (id: string) => void;
  onCreateWorkspace: ComponentProps<typeof WorkspaceSwitcherModalType>['onCreateWorkspace'];
  onDeleteWorkspace: (id: string) => void;
  showDaybookModal: boolean;
  onCloseDaybook: () => void;
  onConfirmCloseDaybook: ComponentProps<typeof DaybookClosingModalType>['onConfirmCloseDaybook'];
  pendingOverride: PendingOverrideState | null;
  onCloseOverride: () => void;
  onConfirmOverride: (reason: string) => void;
  showManualDrawer: boolean;
  guideTopic: GuideTopicId;
  onCloseManual: () => void;
  onOpenFullManual: (topic: GuideTopicId) => void;
  onFollowShortLink: (slug: ShortLinkSlug) => void;
  showHelpDrawer: boolean;
  onCloseHelp: () => void;
  onOpenChapter: (topic: GuideTopicId) => void;
}

export const WorkspaceModals: React.FC<WorkspaceModalsProps> = ({
  language,
  state,
  shortcuts,
  shortcutsTitleLabel,
  activeNav,
  activeStaffRole,
  helpSetupChecks,
  showShortcutsModal,
  onCloseShortcuts,
  showWorkspaceModal,
  onCloseWorkspace,
  activeWorkspaceId,
  workspaces,
  onSwitchWorkspace,
  onCreateWorkspace,
  onDeleteWorkspace,
  showDaybookModal,
  onCloseDaybook,
  onConfirmCloseDaybook,
  pendingOverride,
  onCloseOverride,
  onConfirmOverride,
  showManualDrawer,
  guideTopic,
  onCloseManual,
  onOpenFullManual,
  onFollowShortLink,
  showHelpDrawer,
  onCloseHelp,
  onOpenChapter,
}) => (
  <>
    <ShortcutsModal
      open={showShortcutsModal}
      onClose={onCloseShortcuts}
      titleLabel={shortcutsTitleLabel}
      language={language}
      shortcuts={shortcuts}
    />

    <Suspense fallback={null}>
      {showWorkspaceModal && (
        <WorkspaceSwitcherModal
          open={showWorkspaceModal}
          onClose={onCloseWorkspace}
          language={language}
          activeWorkspaceId={activeWorkspaceId}
          workspaces={workspaces}
          onSwitchWorkspace={onSwitchWorkspace}
          onCreateWorkspace={onCreateWorkspace}
          onDeleteWorkspace={onDeleteWorkspace}
        />
      )}
      {showDaybookModal && (
        <DaybookClosingModal
          open={showDaybookModal}
          onClose={onCloseDaybook}
          state={state}
          language={language}
          onConfirmCloseDaybook={onConfirmCloseDaybook}
        />
      )}
      {pendingOverride && (
        <DaybookOverrideModal
          open={Boolean(pendingOverride)}
          onClose={onCloseOverride}
          language={language}
          closedRecord={pendingOverride.closedRecord}
          targetDateAd={pendingOverride.targetDateAd}
          actionLabel={pendingOverride.actionLabel}
          onConfirmOverride={onConfirmOverride}
        />
      )}
      {showManualDrawer && (
        <ManualQuickDrawer
          open={showManualDrawer}
          topic={guideTopic}
          language={language}
          onClose={onCloseManual}
          onOpenFullManual={onOpenFullManual}
          onFollowShortLink={onFollowShortLink}
        />
      )}
      {showHelpDrawer && (
        <HelpDrawer
          open={showHelpDrawer}
          language={language}
          shortcuts={shortcuts}
          activeNav={activeNav}
          activeStaffRole={activeStaffRole}
          setupChecks={helpSetupChecks}
          onClose={onCloseHelp}
          onOpenChapter={(topic) => {
            onCloseHelp();
            onOpenChapter(topic);
          }}
          onOpenFullArchitecture={(topic = 'start') => {
            onCloseHelp();
            onOpenFullManual(topic);
          }}
          onFollowShortLink={(slug) => {
            onCloseHelp();
            onFollowShortLink(slug);
          }}
        />
      )}
    </Suspense>
  </>
);
