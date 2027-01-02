import React from 'react';
import { tx } from '../../core/i18n';
import type { OcrMode, ParsedProductOcr, ParsedVehicleOcr } from '../../core/ocrEngine';
import type { Language } from '../../core/types';
import { Button, StatusLabel, TextField } from '../ui';

export interface ScanOcrResultsPanelProps {
  language: Language;
  ocrMode: OcrMode;
  ocrRawText: string;
  ocrConfidence: number;
  productDraft: ParsedProductOcr | null;
  vehicleDraft: ParsedVehicleOcr | null;
  onChangeProduct: (updater: (prev: ParsedProductOcr | null) => ParsedProductOcr | null) => void;
  onChangeVehicle: (updater: (prev: ParsedVehicleOcr | null) => ParsedVehicleOcr | null) => void;
  onApply: () => void;
}

export const ScanOcrResultsPanel: React.FC<ScanOcrResultsPanelProps> = ({
  language,
  ocrMode,
  ocrRawText,
  ocrConfidence,
  productDraft,
  vehicleDraft,
  onChangeProduct,
  onChangeVehicle,
  onApply,
}) => (
  <div className="p-3 rounded-lg border border-border-hairline bg-surface-muted/50 space-y-2.5 text-xs">
    <div className="flex items-center justify-between gap-2">
      <span className="font-semibold text-ink-primary">
        {tx(language, 'Extracted Fields (Review & Edit)', 'पढिएका विवरण (जाँच/सम्पादन)')}
      </span>
      <StatusLabel tone={ocrConfidence >= 65 ? 'positive' : 'caution'} showIcon={false}>
        {ocrConfidence}% {tx(language, 'conf.', 'विश्वास')}
      </StatusLabel>
    </div>

    {ocrMode === 'VEHICLE' && vehicleDraft && (
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
        <TextField
          id="ocr-vehicle-no"
          label={tx(language, 'Vehicle Plate No', 'सवारी नम्बर प्लेट')}
          value={vehicleDraft.vehicleNo ?? ''}
          onChange={(e) =>
            onChangeVehicle((prev) => ({ ...(prev ?? { rawText: ocrRawText }), vehicleNo: e.target.value }))
          }
          className="font-mono"
        />
        <TextField
          id="ocr-driver-phone"
          label={tx(language, 'Driver Phone', 'चालक फोन')}
          value={vehicleDraft.driverPhone ?? ''}
          onChange={(e) =>
            onChangeVehicle((prev) => ({ ...(prev ?? { rawText: ocrRawText }), driverPhone: e.target.value }))
          }
          className="font-mono"
        />
        <TextField
          id="ocr-driver-name"
          label={tx(language, 'Driver Name', 'चालकको नाम')}
          value={vehicleDraft.driverName ?? ''}
          onChange={(e) =>
            onChangeVehicle((prev) => ({ ...(prev ?? { rawText: ocrRawText }), driverName: e.target.value }))
          }
        />
        <TextField
          id="ocr-driver-lic"
          label={tx(language, 'License No', 'लाइसेन्स नम्बर')}
          value={vehicleDraft.driverLicenseNo ?? ''}
          onChange={(e) =>
            onChangeVehicle((prev) => ({ ...(prev ?? { rawText: ocrRawText }), driverLicenseNo: e.target.value }))
          }
          className="font-mono"
        />
      </div>
    )}

    {ocrMode !== 'VEHICLE' && productDraft && (
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
        <div className="sm:col-span-2">
          <TextField
            id="ocr-prod-name"
            label={tx(language, 'Product Name', 'सामानको नाम')}
            value={productDraft.name ?? ''}
            onChange={(e) =>
              onChangeProduct((prev) => ({ ...(prev ?? { rawText: ocrRawText }), name: e.target.value }))
            }
          />
        </div>
        <TextField
          id="ocr-prod-barcode"
          label={tx(language, 'Barcode', 'बारकोड')}
          value={productDraft.barcode ?? ''}
          onChange={(e) =>
            onChangeProduct((prev) => ({ ...(prev ?? { rawText: ocrRawText }), barcode: e.target.value }))
          }
          className="font-mono"
        />
        <TextField
          id="ocr-prod-sku"
          label={tx(language, 'SKU / Code', 'SKU / कोड')}
          value={productDraft.sku ?? ''}
          onChange={(e) =>
            onChangeProduct((prev) => ({ ...(prev ?? { rawText: ocrRawText }), sku: e.target.value }))
          }
          className="font-mono"
        />
        <TextField
          id="ocr-prod-mrp"
          label={tx(language, 'MRP / Rate (NPR)', 'MRP / दर (रु)')}
          value={productDraft.mrp !== undefined ? String(productDraft.mrp) : ''}
          onChange={(e) => {
            const val = Number(e.target.value);
            onChangeProduct((prev) => {
              const next = { ...(prev ?? { rawText: ocrRawText }) };
              if (Number.isFinite(val) && val > 0) {
                next.mrp = val;
              } else {
                delete next.mrp;
              }
              return next;
            });
          }}
          className="font-mono tabular-nums"
        />
        <TextField
          id="ocr-prod-hs"
          label={tx(language, 'HS Code', 'HS कोड')}
          value={productDraft.hsCode ?? ''}
          onChange={(e) =>
            onChangeProduct((prev) => ({ ...(prev ?? { rawText: ocrRawText }), hsCode: e.target.value }))
          }
          className="font-mono"
        />
      </div>
    )}

    <div className="flex justify-end">
      <Button type="button" size="sm" variant="primary" onClick={onApply}>
        {tx(language, 'Use Extracted Details', 'विवरण प्रयोग गर्नुहोस्')}
      </Button>
    </div>
  </div>
);
