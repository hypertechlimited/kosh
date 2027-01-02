import React, { useCallback, useEffect, useState } from 'react';
import { CheckCircle2, Download, HardDrive, RefreshCw, Trash2 } from 'lucide-react';
import { tx } from '../../core/i18n';
import {
  inspectOcrPackCache,
  installOcrPackToCache,
  purgeOcrPackCache,
  type OcrPackSnapshot,
} from '../../core/ocrPackManager';
import type { Language } from '../../core/types';
import { Button, StatusLabel } from '../ui';

export interface OcrPackCardProps {
  language: Language;
  isOnline?: boolean;
}

export const OcrPackCard: React.FC<OcrPackCardProps> = ({ language, isOnline = true }) => {
  const [snapshot, setSnapshot] = useState<OcrPackSnapshot | null>(null);
  const [busy, setBusy] = useState(false);
  const [progressLabel, setProgressLabel] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<{ ok: boolean; text: string } | null>(null);

  const refresh = useCallback(async () => {
    const next = await inspectOcrPackCache();
    setSnapshot(next);
  }, []);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  const handleInstall = async () => {
    setBusy(true);
    setFeedback(null);
    setProgressLabel(tx(language, 'Checking local /ocr/ pack...', 'स्थानीय /ocr/ प्याक जाँच्दै...'));
    try {
      const res = await installOcrPackToCache({
        onProgress: (label, completed, total) => {
          setProgressLabel(`${label} (${completed}/${total})`);
        },
      });
      setFeedback({ ok: res.ok, text: res.message });
      await refresh();
    } finally {
      setBusy(false);
      setProgressLabel(null);
    }
  };

  const handlePurge = async () => {
    setBusy(true);
    setFeedback(null);
    try {
      const deleted = await purgeOcrPackCache();
      setFeedback({
        ok: true,
        text: deleted
          ? tx(language, 'Offline OCR cache cleared to free device storage.', 'यन्त्र स्टोरेज खाली गर्न अफलाइन OCR क्यास हटाइयो।')
          : tx(language, 'No cached OCR files were present.', 'कुनै OCR क्यास फाइल भेटिएन।'),
      });
      await refresh();
    } finally {
      setBusy(false);
    }
  };

  const statusTone =
    snapshot?.status === 'CACHED'
      ? 'positive'
      : snapshot?.status === 'PARTIAL'
        ? 'caution'
        : 'neutral';

  const statusText =
    snapshot?.status === 'CACHED'
      ? tx(language, 'Cached & Ready', 'क्यासमा तयार')
      : snapshot?.status === 'PARTIAL'
        ? tx(language, 'Partial Pack', 'आंशिक प्याक')
        : snapshot?.status === 'UNSUPPORTED'
          ? tx(language, 'Cache Unavailable', 'क्यास उपलब्ध छैन')
          : tx(language, 'Not Installed', 'इन्स्टल छैन');

  return (
    <section className="bg-surface-panel border border-border-hairline rounded-lg p-5 space-y-4 text-xs">
      <div className="flex flex-wrap items-start justify-between gap-3 border-b border-border-hairline pb-3">
        <div className="flex items-start gap-2.5 min-w-0">
          <HardDrive className="w-4 h-4 text-ink-secondary mt-0.5 shrink-0" aria-hidden="true" />
          <div className="min-w-0">
            <h3 className="text-sm font-semibold text-ink-primary">
              {tx(language, 'Offline OCR Pack Manager', 'अफलाइन OCR प्याक व्यवस्थापन')}
            </h3>
            <p className="text-ink-muted mt-0.5">
              {tx(
                language,
                'Keeps the core PWA fast and tiny by caching receipt-scanning language files on demand in browser Cache Storage (same-origin /ocr/, zero CDN).',
                'मुख्य PWA छिटो राख्न रसिद स्क्यान गर्ने OCR फाइलहरू आवश्यक पर्दा मात्र स्थानीय क्यासमा राख्दछ (बाह्य CDN बिना)।'
              )}
            </p>
          </div>
        </div>
        <StatusLabel tone={statusTone}>{statusText}</StatusLabel>
      </div>

      {snapshot && (
        <div className="divide-y divide-border-hairline rounded-md border border-border-hairline">
          {snapshot.files.map((file) => (
            <div key={file.key} className="px-3 py-2 flex flex-wrap items-center justify-between gap-2">
              <div className="min-w-0">
                <p className="font-medium text-ink-primary">{file.label}</p>
                <p className="font-mono text-ink-muted">
                  {file.filename} · ~{file.approxSizeKb} KB
                </p>
              </div>
              <StatusLabel tone={file.cached ? 'positive' : 'neutral'} showIcon={file.cached}>
                {file.cached
                  ? file.bytes > 0
                    ? `${(file.bytes / 1024).toFixed(0)} KB`
                    : tx(language, 'Cached', 'सुरक्षित')
                  : tx(language, 'Missing', 'छैन')}
              </StatusLabel>
            </div>
          ))}
        </div>
      )}

      {progressLabel && (
        <p role="status" className="text-ink-secondary font-mono tabular-nums">
          {progressLabel}
        </p>
      )}

      {feedback && (
        <p
          role={feedback.ok ? 'status' : 'alert'}
          className={`p-2.5 rounded-md border flex items-start gap-2 ${
            feedback.ok
              ? 'bg-status-positive-soft border-status-positive-border text-status-positive'
              : 'bg-status-caution-soft border-status-caution-border text-status-caution'
          }`}
        >
          {feedback.ok && <CheckCircle2 className="w-3.5 h-3.5 mt-0.5 shrink-0" aria-hidden="true" />}
          <span>{feedback.text}</span>
        </p>
      )}

      <div className="flex flex-wrap items-center gap-2">
        <Button
          size="sm"
          variant="primary"
          disabled={busy || !isOnline || snapshot?.status === 'UNSUPPORTED'}
          onClick={() => void handleInstall()}
        >
          <Download className="w-3.5 h-3.5" aria-hidden="true" />
          {tx(language, 'Download & Verify Pack', 'प्याक डाउनलोड र जाँच')}
        </Button>
        <Button size="sm" variant="secondary" disabled={busy} onClick={() => void refresh()}>
          <RefreshCw className="w-3.5 h-3.5" aria-hidden="true" />
          {tx(language, 'Re-check Cache', 'फेरि जाँच्नुहोस्')}
        </Button>
        {(snapshot?.cachedBytes ?? 0) > 0 && (
          <Button size="sm" variant="secondary" disabled={busy} onClick={() => void handlePurge()}>
            <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
            {tx(language, 'Clear OCR Cache', 'OCR क्यास खाली')}
          </Button>
        )}
      </div>
    </section>
  );
};
