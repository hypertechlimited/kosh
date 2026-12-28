import { useCallback, useEffect, useRef, useState } from 'react';

export function useServiceWorkerUpdate() {
  const [updateAvailable, setUpdateAvailable] = useState(false);
  const applyUpdateRef = useRef<(() => void) | null>(null);

  useEffect(() => {
    const onPreloadError = (event: Event) => {
      event.preventDefault();
      applyUpdateRef.current = () => window.location.reload();
      setUpdateAvailable(true);
    };
    window.addEventListener('vite:preloadError', onPreloadError);

    let active = true;
    let onControllerChange: (() => void) | null = null;
    if (import.meta.env.PROD && 'serviceWorker' in navigator) {
      const promptWithWaiting = (waiting: ServiceWorker) => {
        if (!active) return;
        applyUpdateRef.current = () => {
          if (!onControllerChange) {
            onControllerChange = () => window.location.reload();
            navigator.serviceWorker.addEventListener('controllerchange', onControllerChange, { once: true });
          }
          waiting.postMessage({ type: 'SKIP_WAITING' });
        };
        setUpdateAvailable(true);
      };

      navigator.serviceWorker
        .register(`${import.meta.env.BASE_URL}sw.js`)
        .then((reg) => {
          if (!active) return;
          if (reg.waiting && navigator.serviceWorker.controller) {
            promptWithWaiting(reg.waiting);
          }
          reg.addEventListener('updatefound', () => {
            const installing = reg.installing;
            if (!installing) return;
            installing.addEventListener('statechange', () => {
              if (installing.state === 'installed' && navigator.serviceWorker.controller) {
                promptWithWaiting(installing);
              }
            });
          });
        })
        .catch(() => {
          // ignore SW registration failure in restricted environments
        });
    }

    return () => {
      active = false;
      window.removeEventListener('vite:preloadError', onPreloadError);
      if (onControllerChange) {
        navigator.serviceWorker.removeEventListener('controllerchange', onControllerChange);
      }
    };
  }, []);

  const applyUpdate = useCallback(() => {
    if (applyUpdateRef.current) applyUpdateRef.current();
    else window.location.reload();
  }, []);

  const dismissUpdate = useCallback(() => {
    setUpdateAvailable(false);
  }, []);

  return { updateAvailable, applyUpdate, dismissUpdate };
}
