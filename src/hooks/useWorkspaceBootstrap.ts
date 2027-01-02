import { useEffect, type Dispatch, type MutableRefObject, type SetStateAction } from 'react';
import { tx } from '../core/i18n';
import { parseKoshHash, type NavigationIntent } from '../core/navigation';
import { isLedgerUnregistered } from '../core/emptyLedger';
import type { KoshLedgerState, Language } from '../core/types';
import {
  estimateStorageCapacity,
  getLastBackupIso,
  loadBackupVault,
  loadKoshState,
  loadWorkspaceRegistry,
  requestPersistentStorage,
  saveWorkspaceRegistry,
  subscribeToStateUpdates,
  upsertWorkspaceMeta,
  type LocalBackupSnapshot,
  type WorkspaceMeta,
} from '../storage/koshStore';

interface WorkspaceBootstrapParams {
  activeWorkspaceId: string;
  language: Language;
  applyNavigationIntent: (intent: NavigationIntent) => void;
  setState: Dispatch<SetStateAction<KoshLedgerState>>;
  setHydrated: Dispatch<SetStateAction<boolean>>;
  setWorkspaces: Dispatch<SetStateAction<WorkspaceMeta[]>>;
  setSnapshots: Dispatch<SetStateAction<LocalBackupSnapshot[]>>;
  setStorageWarning: Dispatch<SetStateAction<string | null>>;
  setConflictBanner: Dispatch<SetStateAction<string | null>>;
  setLastBackupIso: Dispatch<SetStateAction<string | null>>;
  setAtRestLocked: Dispatch<SetStateAction<boolean>>;
  atRestLockedRef: MutableRefObject<boolean>;
  revisionRef: MutableRefObject<number>;
  lastSnapshotDayRef: MutableRefObject<string>;
  lastSnapshotVoucherCountRef: MutableRefObject<number>;
}

/**
 * Hydrates active workspace state, backup vault, persistent storage quota checks,
 * cross-tab update subscriptions, and hash-based navigation intents.
 */
export function useWorkspaceBootstrap(p: WorkspaceBootstrapParams): void {
  const {
    activeWorkspaceId,
    language,
    applyNavigationIntent,
    setState,
    setHydrated,
    setWorkspaces,
    setSnapshots,
    setStorageWarning,
    setConflictBanner,
    setLastBackupIso,
    setAtRestLocked,
    atRestLockedRef,
    revisionRef,
    lastSnapshotDayRef,
    lastSnapshotVoucherCountRef,
  } = p;

  useEffect(() => {
    let mounted = true;
    const applyLoaded = (
      loaded: Awaited<ReturnType<typeof loadKoshState>>,
      isInitial: boolean
    ) => {
      const { __recovered, __revision, __atRestLocked, ...ledger } = loaded;
      void __recovered;
      const lockedAtRest = Boolean(__atRestLocked);
      atRestLockedRef.current = lockedAtRest;
      setAtRestLocked(lockedAtRest);
      revisionRef.current = typeof __revision === 'number' ? __revision : revisionRef.current;
      setState(ledger);
      setConflictBanner(null);
      if (!isInitial) return;
      if (!isLedgerUnregistered(ledger)) {
        const registry = upsertWorkspaceMeta(loadWorkspaceRegistry(), activeWorkspaceId, ledger);
        saveWorkspaceRegistry(registry);
        setWorkspaces(registry);
      }
      if (__recovered) {
        setStorageWarning(
          tx(
            language,
            'Primary ledger could not be opened; restored the last known-good snapshot. Please export a backup now.',
            'मुख्य लेजर खोल्न सकिएन; पछिल्लो सुरक्षित स्न्यापसट पुनर्स्थापित भयो। कृपया तुरुन्तै ब्याकअप निर्यात गर्नुहोस्।'
          )
        );
      }
      if (loaded.company.lastBackupExportIso && !getLastBackupIso()) {
        setLastBackupIso(loaded.company.lastBackupExportIso);
      }
      setHydrated(true);
    };

    void loadKoshState(activeWorkspaceId).then((loaded) => {
      if (mounted) applyLoaded(loaded, true);
    });
    void loadBackupVault(activeWorkspaceId).then((vault) => {
      if (!mounted) return;
      setSnapshots(vault);
      lastSnapshotDayRef.current = vault[0] ? vault[0].savedAtIso.slice(0, 10) : '';
      lastSnapshotVoucherCountRef.current = vault[0] ? vault[0].voucherCount : 0;
    });
    void requestPersistentStorage();
    void estimateStorageCapacity().then((cap) => {
      if (!mounted || !cap.supported || cap.level === 'ok') return;
      setStorageWarning((existing) =>
        existing ??
        tx(
          language,
          `Device storage is ${cap.usedPercent}% full. Export an offline JSON backup and prune old snapshots soon.`,
          `यन्त्रको स्टोरेज ${cap.usedPercent}% भरिएको छ। अफलाइन JSON ब्याकअप डाउनलोड गरी पुराना स्न्यापसट हटाउनुहोस्।`
        )
      );
    });

    const unsubscribe = subscribeToStateUpdates((event) => {
      if (!mounted || event.isSelf) return;
      if (event.workspaceId && event.workspaceId !== activeWorkspaceId) return;
      void loadKoshState(activeWorkspaceId).then((fresh) => {
        if (mounted) applyLoaded(fresh, false);
      });
    });

    const initialHash = parseKoshHash(window.location.hash);
    if (initialHash) applyNavigationIntent(initialHash);
    const onHashChange = () => {
      const parsed = parseKoshHash(window.location.hash);
      if (parsed) applyNavigationIntent(parsed);
    };
    window.addEventListener('hashchange', onHashChange);
    return () => {
      mounted = false;
      unsubscribe();
      window.removeEventListener('hashchange', onHashChange);
    };
  }, [
    activeWorkspaceId,
    applyNavigationIntent,
    atRestLockedRef,
    language,
    lastSnapshotDayRef,
    lastSnapshotVoucherCountRef,
    revisionRef,
    setAtRestLocked,
    setConflictBanner,
    setHydrated,
    setLastBackupIso,
    setSnapshots,
    setState,
    setStorageWarning,
    setWorkspaces,
  ]);
}
