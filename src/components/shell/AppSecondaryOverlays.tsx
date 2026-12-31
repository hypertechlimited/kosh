import React, { lazy, Suspense } from 'react';
import type { OutboxItem } from '../../core/offlineOutbox';
import type { KoshLedgerState, Language } from '../../core/types';

const OfflineOutboxDrawer = lazy(() =>
  import('./OfflineOutboxDrawer').then((m) => ({ default: m.OfflineOutboxDrawer }))
);
const DailySalesSummaryModal = lazy(() =>
  import('../overview/DailySalesSummaryModal').then((m) => ({ default: m.DailySalesSummaryModal }))
);
const BillSummaryModal = lazy(() =>
  import('../invoices/BillSummaryModal').then((m) => ({ default: m.BillSummaryModal }))
);

interface AppSecondaryOverlaysProps {
  language: Language;
  state: KoshLedgerState;
  activeDateAd: string;
  operatorName: string;
  isOnline: boolean;
  canManageOutbox: boolean;
  showOutboxModal: boolean;
  onCloseOutbox: () => void;
  outboxQueue: OutboxItem[];
  outboxFlushing: boolean;
  onFlushOutbox: () => void;
  onRetryOutboxItem: (id: string) => void;
  onDiscardOutboxItem: (id: string) => void;
  onClearSentOutbox: () => void;
  showDailySummaryModal: boolean;
  onCloseDailySummary: () => void;
  billSummaryToken: string | null;
  onCloseBillSummary: () => void;
}

export const AppSecondaryOverlays: React.FC<AppSecondaryOverlaysProps> = ({
  language,
  state,
  activeDateAd,
  operatorName,
  isOnline,
  canManageOutbox,
  showOutboxModal,
  onCloseOutbox,
  outboxQueue,
  outboxFlushing,
  onFlushOutbox,
  onRetryOutboxItem,
  onDiscardOutboxItem,
  onClearSentOutbox,
  showDailySummaryModal,
  onCloseDailySummary,
  billSummaryToken,
  onCloseBillSummary,
}) => (
  <>
    {showOutboxModal && (
      <Suspense fallback={null}>
        <OfflineOutboxDrawer
          open={showOutboxModal}
          onClose={onCloseOutbox}
          language={language}
          isOnline={isOnline}
          queue={outboxQueue}
          flushing={outboxFlushing}
          canManage={canManageOutbox}
          onFlushAll={onFlushOutbox}
          onRetryItem={onRetryOutboxItem}
          onDiscardItem={onDiscardOutboxItem}
          onClearSent={onClearSentOutbox}
        />
      </Suspense>
    )}
    {showDailySummaryModal && (
      <Suspense fallback={null}>
        <DailySalesSummaryModal
          open={showDailySummaryModal}
          onClose={onCloseDailySummary}
          state={state}
          dateAd={activeDateAd}
          operatorName={operatorName}
          language={language}
        />
      </Suspense>
    )}
    {billSummaryToken && (
      <Suspense fallback={null}>
        <BillSummaryModal token={billSummaryToken} onClose={onCloseBillSummary} language={language} />
      </Suspense>
    )}
  </>
);
