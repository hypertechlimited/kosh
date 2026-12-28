import React, { useEffect, useState } from 'react';
import { Check, Play, ShieldAlert } from 'lucide-react';
import { tx } from '../../core/i18n';
import {
  simulateQrPaymentIntent,
  toQrSandboxChannel,
  type QrSandboxChannel,
  type QrSandboxOutcome,
  type QrSandboxSimulationResult,
} from '../../core/plugins/sandboxConnectors';
import type { Language, PaymentChannel } from '../../core/types';
import { Button, Modal, SelectField, StatusLabel } from '../ui';

export interface QrSandboxSimulatorProps {
  open: boolean;
  onClose: () => void;
  language: Language;
  initialChannel: PaymentChannel | string;
  amountNpr: number;
  merchantPan?: string;
  onApply: (payload: { channel: QrSandboxChannel; referenceId: string; note: string }) => void;
}

export const QrSandboxSimulator: React.FC<QrSandboxSimulatorProps> = ({
  open,
  onClose,
  language,
  initialChannel,
  amountNpr,
  merchantPan,
  onApply,
}) => {
  const [channel, setChannel] = useState<QrSandboxChannel>(() => toQrSandboxChannel(initialChannel));
  const [outcome, setOutcome] = useState<QrSandboxOutcome>('SIMULATED_PAID');
  const [result, setResult] = useState<QrSandboxSimulationResult | null>(null);

  useEffect(() => {
    if (open) {
      setChannel(toQrSandboxChannel(initialChannel));
      setResult(null);
    }
  }, [open, initialChannel]);

  const handleRun = () => {
    const next = simulateQrPaymentIntent({
      channel,
      amountNpr: amountNpr > 0 ? amountNpr : 100,
      merchantPan,
      outcome,
    });
    setResult(next);
  };

  const handleApply = () => {
    if (!result || result.status !== 'SIMULATED_PAID') return;
    onApply({
      channel: result.channel,
      referenceId: result.referenceId,
      note: `[SANDBOX] ${result.channel} ${result.referenceId}`,
    });
    onClose();
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      labelledBy="qr-sandbox-title"
      title={tx(language, 'QR Payment Sandbox Simulator', 'QR भुक्तानी स्यान्डबक्स सिम्युलेटर')}
      size="md"
    >
      <div className="space-y-4 text-xs">
        <div className="p-3 bg-amber-50 dark:bg-amber-950/40 border border-status-caution-border rounded-md flex items-start gap-2 text-status-caution">
          <ShieldAlert className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
          <p>
            {tx(
              language,
              'Sandbox simulation — no real money transferred. Generated references are stamped SANDBOX_SIMULATION for local testing.',
              'स्यान्डबक्स सिमुलेसन — वास्तविक रकम कारोबार हुँदैन। उत्पन्न सन्दर्भ नम्बर स्थानीय परीक्षणका लागि मात्र हो।'
            )}
          </p>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <SelectField
            id="qr-sbx-channel"
            label={tx(language, 'Connector Channel', 'कनेक्टर च्यानल')}
            value={channel}
            onChange={(e) => {
              setChannel(toQrSandboxChannel(e.target.value));
              setResult(null);
            }}
          >
            <option value="FONEPAY_QR">{tx(language, 'Fonepay Dynamic QR', 'फोनपे डाइनामिक QR')}</option>
            <option value="ESEWA">{tx(language, 'eSewa ePay v2 (EPAYTEST)', 'इसेवा ePay v2')}</option>
            <option value="CONNECTIPS">{tx(language, 'connectIPS Merchant', 'कनेक्टIPS मर्चेन्ट')}</option>
          </SelectField>

          <SelectField
            id="qr-sbx-outcome"
            label={tx(language, 'Simulated Outcome', 'परीक्षण नतिजा')}
            value={outcome}
            onChange={(e) => {
              setOutcome(e.target.value as QrSandboxOutcome);
              setResult(null);
            }}
          >
            <option value="SIMULATED_PAID">{tx(language, 'Paid (Verified Callback)', 'भुक्तानी सफल')}</option>
            <option value="SIMULATED_TIMEOUT">{tx(language, 'Gateway Timeout', 'समय समाप्त')}</option>
            <option value="SIMULATED_FAILED">{tx(language, 'Declined / Failed', 'असफल / रद्द')}</option>
          </SelectField>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 p-2.5 bg-surface-muted rounded-md">
          <span className="text-ink-secondary">
            {tx(language, 'Simulated Amount', 'परीक्षण रकम')}:{' '}
            <span className="font-mono font-semibold text-ink-primary">
              NPR {(amountNpr > 0 ? amountNpr : 100).toFixed(2)}
            </span>
          </span>
          <Button size="sm" variant="primary" onClick={handleRun}>
            <Play className="w-3.5 h-3.5" aria-hidden="true" />
            {tx(language, 'Run Simulation', 'सिमुलेसन चलाउनुहोस्')}
          </Button>
        </div>

        {result && (
          <div className="space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-2">
                <StatusLabel
                  tone={result.status === 'SIMULATED_PAID' ? 'positive' : 'critical'}
                  showIcon={false}
                >
                  {result.status}
                </StatusLabel>
                <StatusLabel tone={result.signatureVerified ? 'positive' : 'critical'} showIcon={false}>
                  {result.signatureVerified
                    ? tx(language, 'Digest Verified', 'ह्यास मिल्यो')
                    : tx(language, 'Digest Mismatch', 'ह्यास मिलेन')}
                </StatusLabel>
              </div>
              <span className="font-mono text-ink-primary font-semibold">{result.referenceId}</span>
            </div>

            <pre className="p-3 bg-surface-muted border border-border-hairline rounded-md font-mono text-xs leading-relaxed text-ink-secondary overflow-x-auto max-h-48">
              {JSON.stringify(result.payload, null, 2)}
            </pre>

            <div className="flex justify-end gap-2">
              <Button size="sm" variant="secondary" onClick={onClose}>
                {tx(language, 'Close', 'बन्द')}
              </Button>
              <Button
                size="sm"
                variant="primary"
                disabled={result.status !== 'SIMULATED_PAID' || !result.signatureVerified}
                onClick={handleApply}
              >
                <Check className="w-3.5 h-3.5" aria-hidden="true" />
                {tx(language, 'Apply PRN', 'PRN भर्नुहोस्')}
              </Button>
            </div>
          </div>
        )}
      </div>
    </Modal>
  );
};
