import { useCallback, useEffect, useState } from 'react';
import { extractBillSummaryTokenFromLocation } from '../core/billSummaryLink';

export function useBillSummaryLinkParam() {
  const [billSummaryToken, setBillSummaryToken] = useState<string | null>(() =>
    typeof window !== 'undefined'
      ? extractBillSummaryTokenFromLocation(window.location.hash, window.location.search)
      : null
  );

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const syncToken = () => {
      const next = extractBillSummaryTokenFromLocation(window.location.hash, window.location.search);
      if (next) setBillSummaryToken(next);
    };
    window.addEventListener('hashchange', syncToken);
    return () => window.removeEventListener('hashchange', syncToken);
  }, []);

  const clearBillSummaryToken = useCallback(() => {
    setBillSummaryToken(null);
    if (typeof window === 'undefined') return;
    try {
      const url = new URL(window.location.href);
      let changed = false;
      if (url.hash.startsWith('#bill=')) {
        url.hash = '';
        changed = true;
      }
      if (url.searchParams.has('bill')) {
        url.searchParams.delete('bill');
        changed = true;
      }
      if (changed) {
        window.history.replaceState(null, '', url.toString());
      }
    } catch {
      // ignore URL history sanitization failures
    }
  }, []);

  return { billSummaryToken, clearBillSummaryToken };
}
