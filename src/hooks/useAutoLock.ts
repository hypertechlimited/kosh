import { useEffect } from 'react';
import { normalizeAutoLockMinutes, type PinLockConfig } from '../core/security';

export interface UseAutoLockOptions {
  pinConfig: PinLockConfig | null;
  isLocked: boolean;
  onLock: () => void;
}

/**
 * Enforces idle timeout auto-lock and optional lock-when-hidden hardening
 * whenever Session PIN lock is enabled.
 */
export function useAutoLock({ pinConfig, isLocked, onLock }: UseAutoLockOptions): void {
  useEffect(() => {
    if (!pinConfig?.enabled || isLocked) return;

    const timeoutMs = normalizeAutoLockMinutes(pinConfig.autoLockMinutes) * 60_000;
    let timerId = window.setTimeout(onLock, timeoutMs);

    const resetTimer = () => {
      window.clearTimeout(timerId);
      timerId = window.setTimeout(onLock, timeoutMs);
    };

    const events: (keyof WindowEventMap)[] = ['pointerdown', 'keydown', 'touchstart'];
    events.forEach((ev) => window.addEventListener(ev, resetTimer, { passive: true }));

    const handleVisibility = () => {
      if (pinConfig.lockOnHide && document.hidden) {
        onLock();
      }
    };
    document.addEventListener('visibilitychange', handleVisibility);

    return () => {
      window.clearTimeout(timerId);
      events.forEach((ev) => window.removeEventListener(ev, resetTimer));
      document.removeEventListener('visibilitychange', handleVisibility);
    };
  }, [pinConfig?.enabled, pinConfig?.autoLockMinutes, pinConfig?.lockOnHide, isLocked, onLock]);
}
