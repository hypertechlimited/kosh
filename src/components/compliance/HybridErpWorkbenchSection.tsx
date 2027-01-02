import React, { useMemo, useState } from 'react';
import { Send, Tag, Receipt, Upload } from 'lucide-react';
import { tx } from '../../core/i18n';
import {
  buildWebhookFromPlugin,
  previewErpImportFromPlugin,
  renderLabelFromPlugin,
  renderThermalReceiptFromPlugin,
} from '../../core/plugins/harness';
import type { ErpImportPreview } from '../../core/plugins/types';
import type { OutboxItemKind } from '../../core/offlineOutbox';
import type { KoshLedgerState, Language } from '../../core/types';
import { Button, SegmentedTabs, SelectField, StatusLabel, TextareaField, TextField } from '../ui';

export interface HybridErpWorkbenchSectionProps {
  state: KoshLedgerState;
  language: Language;
  readOnly: boolean;
  onEnqueueOutbox?: (input: {
    idempotencyKey: string;
    kind: OutboxItemKind;
    label: string;
    targetUrl?: string;
    payload: unknown;
  }) => { enqueued: boolean; reason?: string };
}

type WorkbenchTab = 'LABEL' | 'THERMAL' | 'WEBHOOK' | 'IMPORT';

export const HybridErpWorkbenchSection: React.FC<HybridErpWorkbenchSectionProps> = ({
  state,
  language,
  readOnly,
  onEnqueueOutbox,
}) => {
  const [tab, setTab] = useState<WorkbenchTab>('LABEL');

  // Label tester
  const sampleItem = state.inventory[0];
  const [labelSize, setLabelSize] = useState<'50x25mm' | '40x30mm'>('50x25mm');
  const [labelSku, setLabelSku] = useState(sampleItem?.sku ?? 'SKU-101');
  const [labelName, setLabelName] = useState(sampleItem?.name ?? 'Sample Product');
  const [labelPrice, setLabelPrice] = useState(String(sampleItem?.sellingPrice ?? 250));

  // Thermal receipt tester
  const sampleInv = state.invoices[0];
  const [receiptWidth, setReceiptWidth] = useState<'58mm' | '80mm'>('80mm');

  // Webhook tester
  const [webhookUrl, setWebhookUrl] = useState('https://erp.example.com/hooks/kosh');
  const [webhookEvent, setWebhookEvent] = useState('invoice.issued');
  const [webhookRef, setWebhookRef] = useState(sampleInv?.billNo ?? 'INV-001');
  const [webhookStatus, setWebhookStatus] = useState<{ ok: boolean; text: string } | null>(null);

  // Importer tester
  const [importDraft, setImportDraft] = useState('sku,name,sellingPrice\nITEM-01,Cement Bag 50kg,780\nITEM-02,Rebar Rod 12mm,1150');
  const [importPreview, setImportPreview] = useState<ErpImportPreview | null>(null);

  const labelSpec = useMemo(
    () =>
      renderLabelFromPlugin(state, {
        size: labelSize,
        sku: labelSku,
        barcode: labelSku,
        name: labelName,
        priceNpr: (() => {
          const parsed = Number(labelPrice.trim());
          return labelPrice.trim() !== '' && Number.isFinite(parsed) && parsed >= 0 ? parsed : 0;
        })(),
      }),
    [state, labelSize, labelSku, labelName, labelPrice]
  );

  const receiptLines = useMemo(
    () =>
      renderThermalReceiptFromPlugin(state, {
        width: receiptWidth,
        billNo: sampleInv?.billNo ?? 'FY82/83-0001',
        dateBs: sampleInv?.dateBs ?? '2083-01-01',
        buyerName: sampleInv?.customerName ?? 'Walk-in Customer',
        vatAmount: sampleInv?.vatAmount ?? 130,
        totalAmount: sampleInv?.totalAmount ?? 1130,
      }),
    [state, receiptWidth, sampleInv]
  );

  const handleQueueWebhook = () => {
    setWebhookStatus(null);
    try {
      const env = buildWebhookFromPlugin(state, {
        targetUrl: webhookUrl,
        event: webhookEvent,
        entityRef: webhookRef,
        summary: `Event ${webhookEvent} for ${webhookRef}`,
      });
      if (!onEnqueueOutbox) {
        setWebhookStatus({
          ok: true,
          text: tx(language, `Envelope valid (${env.idempotencyKey}).`, `वेबहुक प्याकेट मान्य छ (${env.idempotencyKey})।`),
        });
        return;
      }
      const res = onEnqueueOutbox({
        idempotencyKey: env.idempotencyKey,
        kind: 'WEBHOOK_EVENT',
        label: `${env.event} · ${webhookRef}`,
        targetUrl: env.targetUrl,
        payload: { headers: env.headers, body: env.body },
      });
      setWebhookStatus(
        res.enqueued
          ? { ok: true, text: tx(language, 'Queued to Offline Outbox.', 'अफलाइन आउटबक्समा राखियो।') }
          : { ok: false, text: res.reason ?? 'Could not enqueue webhook.' }
      );
    } catch (err) {
      setWebhookStatus({
        ok: false,
        text: err instanceof Error ? err.message : 'Invalid webhook target.',
      });
    }
  };

  return (
    <section className="bg-surface-panel border border-border-hairline rounded-lg overflow-hidden">
      <div className="px-5 py-4 border-b border-border-hairline flex flex-wrap items-center justify-between gap-3">
        <div>
          <h3 className="text-sm font-semibold text-ink-primary">
            {tx(language, 'Hybrid ERP Plugin Workbench', 'हाइब्रिड ERP प्लगइन परीक्षण')}
          </h3>
        </div>
        <div className="w-full sm:w-auto overflow-x-auto kosh-scrollbar-hidden">
          <SegmentedTabs<WorkbenchTab>
            value={tab}
            onChange={setTab}
            ariaLabel={tx(language, 'Hybrid ERP plugin workbench tabs', 'ERP प्लगइन ट्याबहरू')}
            items={[
              { id: 'LABEL', label: tx(language, 'Labels', 'लेबल') },
              { id: 'THERMAL', label: tx(language, 'Thermal', 'थर्मल') },
              { id: 'WEBHOOK', label: tx(language, 'Webhook', 'वेबहुक') },
              { id: 'IMPORT', label: tx(language, 'Importer', 'आयात') },
            ]}
          />
        </div>
      </div>

      <div className="p-5 text-xs space-y-4">
        {tab === 'LABEL' && (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4 items-start">
            <div className="space-y-3">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <SelectField
                  id="erp-label-size"
                  label={tx(language, 'Label Size', 'लेबल साइज')}
                  value={labelSize}
                  onChange={(e) => setLabelSize(e.target.value as '50x25mm' | '40x30mm')}
                >
                  <option value="50x25mm">50 × 25 mm</option>
                  <option value="40x30mm">40 × 30 mm</option>
                </SelectField>
                <TextField
                  id="erp-label-sku"
                  label="SKU / Barcode"
                  value={labelSku}
                  onChange={(e) => setLabelSku(e.target.value)}
                  className="font-mono"
                />
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <TextField
                  id="erp-label-name"
                  label={tx(language, 'Item Name', 'सामानको नाम')}
                  value={labelName}
                  onChange={(e) => setLabelName(e.target.value)}
                />
                <TextField
                  id="erp-label-price"
                  label={tx(language, 'Price (NPR)', 'मूल्य (रु.)')}
                  type="number"
                  value={labelPrice}
                  onChange={(e) => setLabelPrice(e.target.value)}
                  className="font-mono"
                />
              </div>
            </div>
            <div className="p-4 rounded-lg border border-border-hairline bg-surface-muted space-y-1.5 font-mono">
              <div className="flex items-center justify-between text-ink-muted">
                <span className="inline-flex items-center gap-1.5">
                  <Tag className="w-3.5 h-3.5" aria-hidden="true" />
                  {labelSpec?.size ?? labelSize}
                </span>
                <span>{labelSpec?.priceText}</span>
              </div>
              <p className="font-semibold text-ink-primary">{labelSpec?.title}</p>
              <p className="text-ink-secondary">{labelSpec?.subtitle}</p>
              <p className="text-ink-muted tracking-wide pt-1 border-t border-border-hairline">
                {labelSpec?.barcodeValue}
              </p>
            </div>
          </div>
        )}

        {tab === 'THERMAL' && (
          <div className="space-y-3">
            <div className="flex items-center gap-3">
              <Receipt className="w-4 h-4 text-ink-muted" aria-hidden="true" />
              <SelectField
                id="erp-thermal-width"
                label={tx(language, 'Paper Width', 'कागज चौडाइ')}
                value={receiptWidth}
                onChange={(e) => setReceiptWidth(e.target.value as '58mm' | '80mm')}
              >
                <option value="58mm">58 mm (32 cols)</option>
                <option value="80mm">80 mm (42 cols)</option>
              </SelectField>
            </div>
            <pre className="p-4 rounded-lg border border-border-hairline bg-surface-muted font-mono text-xs overflow-x-auto text-ink-primary whitespace-pre leading-snug">
              {receiptLines.map((l) => l.text).join('\n')}
            </pre>
          </div>
        )}

        {tab === 'WEBHOOK' && (
          <div className="space-y-3">
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <TextField
                id="erp-wh-url"
                label={tx(language, 'HTTPS Endpoint', 'HTTPS ठेगाना')}
                value={webhookUrl}
                onChange={(e) => setWebhookUrl(e.target.value)}
                className="font-mono sm:col-span-2"
              />
              <TextField
                id="erp-wh-event"
                label={tx(language, 'Event', 'इभेन्ट')}
                value={webhookEvent}
                onChange={(e) => setWebhookEvent(e.target.value)}
                className="font-mono"
              />
            </div>
            <div className="flex flex-wrap items-end gap-3">
              <TextField
                id="erp-wh-ref"
                label={tx(language, 'Entity Ref', 'सन्दर्भ नम्बर')}
                value={webhookRef}
                onChange={(e) => setWebhookRef(e.target.value)}
                className="font-mono"
              />
              <Button size="sm" variant="primary" disabled={readOnly} onClick={handleQueueWebhook}>
                <Send className="w-3.5 h-3.5" aria-hidden="true" />
                {tx(language, 'Validate & Queue', 'जाँच र कतारमा राख्नुहोस्')}
              </Button>
            </div>
            {webhookStatus && (
              <p
                role={webhookStatus.ok ? 'status' : 'alert'}
                className={webhookStatus.ok ? 'text-status-positive' : 'text-status-critical'}
              >
                {webhookStatus.text}
              </p>
            )}
          </div>
        )}

        {tab === 'IMPORT' && (
          <div className="space-y-3">
            <TextareaField
              id="erp-import-raw"
              label={tx(language, 'Canonical JSON or CSV Payload', 'JSON वा CSV डेटा')}
              rows={4}
              value={importDraft}
              onChange={(e) => setImportDraft(e.target.value)}
              className="font-mono"
            />
            <div className="flex flex-wrap items-center gap-3">
              <Button
                size="sm"
                variant="secondary"
                onClick={() => setImportPreview(previewErpImportFromPlugin(state, importDraft))}
              >
                <Upload className="w-3.5 h-3.5" aria-hidden="true" />
                {tx(language, 'Validate Preview', 'पूर्वावलोकन जाँच')}
              </Button>
              {importPreview && (
                <StatusLabel
                  tone={importPreview.rejectedCount > 0 ? 'caution' : 'positive'}
                  showIcon={false}
                >
                  {`${importPreview.format} · ${importPreview.validCount} valid / ${importPreview.rejectedCount} rejected`}
                </StatusLabel>
              )}
            </div>
            {importPreview && importPreview.errors.length > 0 && (
              <p className="text-status-critical">{importPreview.errors[0]}</p>
            )}
          </div>
        )}
      </div>
    </section>
  );
};
