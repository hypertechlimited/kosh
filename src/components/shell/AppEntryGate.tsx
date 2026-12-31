import React, { lazy, Suspense } from 'react';
import type { PinLockConfig } from '../../core/security';
import type { KoshLedgerState, Language } from '../../core/types';
import type { OnboardingCompleteInput } from '../onboarding/OnboardingWizard';
import type { UnlockedStaffSession } from '../PinLockScreen';
import { ErrorBoundary, Skeleton } from '../ui';

const PinLockScreen = lazy(() =>
  import('../PinLockScreen').then((m) => ({ default: m.PinLockScreen }))
);
const OnboardingWizard = lazy(() =>
  import('../onboarding/OnboardingWizard').then((m) => ({ default: m.OnboardingWizard }))
);

interface AppEntryGateProps {
  hydrated: boolean;
  needsOnboarding: boolean;
  isLocked: boolean;
  pinConfig: PinLockConfig | null;
  companyLegalName: string;
  language: Language;
  onSetLanguage: (lang: Language) => void;
  onCompleteOnboarding: (input: OnboardingCompleteInput) => Promise<void>;
  onRestoreFromOnboarding: (restored: KoshLedgerState) => void;
  onUnlock: (updated: PinLockConfig, user: UnlockedStaffSession) => Promise<void> | void;
  onUpdateConfig: (updated: PinLockConfig) => void;
}

export const AppEntryGate: React.FC<AppEntryGateProps> = ({
  hydrated,
  needsOnboarding,
  isLocked,
  pinConfig,
  companyLegalName,
  language,
  onSetLanguage,
  onCompleteOnboarding,
  onRestoreFromOnboarding,
  onUnlock,
  onUpdateConfig,
}) => {
  if (!hydrated) {
    return (
      <div
        className="h-dvh w-full bg-slate-50 dark:bg-slate-950 flex items-center justify-center p-6"
        data-hydrated="false"
      >
        <div className="w-full max-w-md space-y-3">
          <Skeleton className="h-10 w-40 mx-auto" />
          <Skeleton className="h-48 w-full" />
        </div>
      </div>
    );
  }

  if (isLocked && pinConfig?.enabled) {
    return (
      <div data-hydrated="true" data-locked="true">
        <Suspense
          fallback={
            <div className="min-h-screen bg-slate-100 dark:bg-slate-950 flex items-center justify-center p-6">
              <Skeleton className="h-64 w-full max-w-md" />
            </div>
          }
        >
          <PinLockScreen
            config={pinConfig}
            companyName={companyLegalName}
            language={language}
            onUnlock={onUnlock}
            onUpdateConfig={onUpdateConfig}
          />
        </Suspense>
      </div>
    );
  }

  if (needsOnboarding) {
    return (
      <div data-hydrated="true" data-onboarding="true">
        <Suspense
          fallback={
            <div className="min-h-screen bg-slate-50 dark:bg-slate-950 flex items-center justify-center p-6">
              <div className="w-full max-w-md space-y-3">
                <Skeleton className="h-10 w-48" />
                <Skeleton className="h-64 w-full" />
              </div>
            </div>
          }
        >
          <ErrorBoundary sectionLabel="Business Registration">
            <OnboardingWizard
              language={language}
              onSetLanguage={onSetLanguage}
              onComplete={onCompleteOnboarding}
              onRestoreBackup={onRestoreFromOnboarding}
            />
          </ErrorBoundary>
        </Suspense>
      </div>
    );
  }

  return null;
};
