import React from 'react';
import { formatNpr } from '../../core/bikramSambat';
import { tx } from '../../core/i18n';
import { SCHEDULE_2_POOL_RATES } from '../../core/nepalTaxSuite';
import type { FixedAsset, Language, TaxAssetPool } from '../../core/types';
import { Button, DualDateField, Modal, SelectField, TextField } from '../ui';

export interface FixedAssetModalsProps {
  language: Language;
  showAddAsset: boolean;
  onCloseAddAsset: () => void;
  assetName: string;
  onChangeAssetName: (val: string) => void;
  assetPool: TaxAssetPool;
  onChangeAssetPool: (val: TaxAssetPool) => void;
  assetDateAd: string;
  onChangeAssetDateAd: (val: string) => void;
  assetCost: string;
  onChangeAssetCost: (val: string) => void;
  assetLife: string;
  onChangeAssetLife: (val: string) => void;
  assetError: string;
  onSubmitAddAsset: (e: React.FormEvent) => void;
  disposeTarget: FixedAsset | null;
  onCloseDispose: () => void;
  disposeWdv: number;
  disposeLastInPool: boolean;
  disposeProceeds: string;
  onChangeDisposeProceeds: (val: string) => void;
  disposeMode: 'CASH' | 'BANK_QR';
  onChangeDisposeMode: (val: 'CASH' | 'BANK_QR') => void;
  disposeReason: string;
  onChangeDisposeReason: (val: string) => void;
  disposeError: string;
  onSubmitDispose: (e: React.FormEvent) => void;
}

export const FixedAssetModals: React.FC<FixedAssetModalsProps> = ({
  language,
  showAddAsset,
  onCloseAddAsset,
  assetName,
  onChangeAssetName,
  assetPool,
  onChangeAssetPool,
  assetDateAd,
  onChangeAssetDateAd,
  assetCost,
  onChangeAssetCost,
  assetLife,
  onChangeAssetLife,
  assetError,
  onSubmitAddAsset,
  disposeTarget,
  onCloseDispose,
  disposeWdv,
  disposeLastInPool,
  disposeProceeds,
  onChangeDisposeProceeds,
  disposeMode,
  onChangeDisposeMode,
  disposeReason,
  onChangeDisposeReason,
  disposeError,
  onSubmitDispose,
}) => {
  return (
    <>
      <Modal
        open={showAddAsset}
        onClose={onCloseAddAsset}
        labelledBy="add-asset-title"
        closeLabel={tx(language, 'Close dialog', 'बन्द गर्नुहोस्')}
        title={tx(language, 'Register Fixed Asset (Schedule 2)', 'स्थिर सम्पत्ति दर्ता (अनुसूची २)')}
      >
        {assetError && (
          <div
            role="alert"
            className="p-2.5 text-xs text-status-critical bg-status-critical-soft border border-status-critical-border rounded-md"
          >
            {assetError}
          </div>
        )}
        <form onSubmit={onSubmitAddAsset} className="space-y-3 text-xs">
          <TextField
            id="fa-name"
            type="text"
            label={tx(language, 'Asset Name', 'सम्पत्तिको नाम')}
            value={assetName}
            onChange={(e) => onChangeAssetName(e.target.value)}
            placeholder="Laptop Dell Latitude"
          />
          <SelectField
            id="fa-pool"
            label={tx(language, 'Tax Depreciation Pool', 'कर ह्रासकट्टी समूह')}
            value={assetPool}
            onChange={(e) => onChangeAssetPool(e.target.value as TaxAssetPool)}
          >
            {(Object.keys(SCHEDULE_2_POOL_RATES) as TaxAssetPool[]).map((p) => (
              <option key={p} value={p}>
                {SCHEDULE_2_POOL_RATES[p].label}
              </option>
            ))}
          </SelectField>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <DualDateField
                id="fa-date"
                label={tx(language, 'Purchase Date', 'खरिद मिति')}
                value={assetDateAd}
                onChange={onChangeAssetDateAd}
                language={language}
                compact
              />
            </div>
            <TextField
              id="fa-cost"
              type="number"
              step="0.01"
              label={tx(language, 'Cost Basis (NPR)', 'लागत मूल्य (रू)')}
              value={assetCost}
              onChange={(e) => onChangeAssetCost(e.target.value)}
              className="font-mono"
            />
          </div>
          {assetPool === 'E' && (
            <TextField
              id="fa-life"
              type="number"
              min="1"
              label={tx(language, 'Useful Life (Years for SLM)', 'उपयोगी आयु (वर्ष)')}
              value={assetLife}
              onChange={(e) => onChangeAssetLife(e.target.value)}
              className="font-mono"
            />
          )}
          <div className="flex justify-end gap-2 pt-2">
            <Button size="sm" variant="secondary" onClick={onCloseAddAsset}>
              {tx(language, 'Cancel', 'रद्द')}
            </Button>
            <Button type="submit" size="sm" variant="primary">
              {tx(language, 'Capitalize Asset', 'सम्पत्ति दर्ता गर्नुहोस्')}
            </Button>
          </div>
        </form>
      </Modal>

      <Modal
        open={Boolean(disposeTarget)}
        onClose={onCloseDispose}
        labelledBy="dispose-asset-title"
        closeLabel={tx(language, 'Close dialog', 'बन्द गर्नुहोस्')}
        title={
          <>
            {tx(language, 'Dispose Fixed Asset', 'स्थिर सम्पत्ति निस्कासन')} — {disposeTarget?.assetCode}
          </>
        }
      >
        <div className="p-3 bg-surface-muted border border-border-hairline rounded text-xs space-y-1">
          <p className="font-semibold text-ink-primary">{disposeTarget?.name}</p>
          <p className="text-ink-secondary">
            {tx(language, 'Remaining Book WDV:', 'बाँकी किताब मूल्य (WDV):')}{' '}
            <span className="font-mono font-semibold text-ink-primary">
              {formatNpr(disposeWdv, true, language)}
            </span>
          </p>
          {disposeLastInPool && (
            <p className="text-status-caution">
              {tx(
                language,
                `Last active asset in Pool ${disposeTarget?.pool}: disposal triggers Schedule 2 Pool Dissolution terminal gain/allowance.`,
                `समूह ${disposeTarget?.pool} को अन्तिम सम्पत्ति: बिक्री गर्दा समूह समाप्तिको नाफा/ह्रास समायोजन हुन्छ।`
              )}
            </p>
          )}
        </div>
        {disposeError && (
          <div
            role="alert"
            className="p-2.5 text-xs text-status-critical bg-status-critical-soft border border-status-critical-border rounded-md"
          >
            {disposeError}
          </div>
        )}
        <form onSubmit={onSubmitDispose} className="space-y-3 text-xs">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <TextField
              id="disp-proceeds"
              type="number"
              min="0"
              step="0.01"
              label={tx(language, 'Sale Proceeds (NPR, 0 if Scrap)', 'बिक्री रकम (कबाडी भए ०)')}
              value={disposeProceeds}
              onChange={(e) => onChangeDisposeProceeds(e.target.value)}
              className="font-mono"
            />
            <SelectField
              id="disp-mode"
              label={tx(language, 'Proceeds Received In', 'रकम प्राप्त माध्यम')}
              value={disposeMode}
              onChange={(e) => onChangeDisposeMode(e.target.value as 'CASH' | 'BANK_QR')}
            >
              <option value="BANK_QR">{tx(language, 'Bank Account (GL 1020)', 'बैंक खाता (GL १०२०)')}</option>
              <option value="CASH">{tx(language, 'Cash in Hand (GL 1010)', 'नगद खाता (GL १०१०)')}</option>
            </SelectField>
          </div>
          <TextField
            id="disp-reason"
            type="text"
            label={tx(language, 'Disposal Reason / Buyer Ref', 'निस्कासन कारण / खरिदकर्ता')}
            value={disposeReason}
            onChange={(e) => onChangeDisposeReason(e.target.value)}
            placeholder={tx(language, 'e.g. Sold old laptop to staff / scrapped', 'उदा. पुरानो ल्यापटप बिक्री')}
          />
          <div className="flex justify-end gap-2 pt-2">
            <Button size="sm" variant="secondary" onClick={onCloseDispose}>
              {tx(language, 'Cancel', 'रद्द')}
            </Button>
            <Button type="submit" size="sm" variant="danger">
              {tx(language, 'Confirm Disposal', 'निस्कासन निश्चित गर्नुहोस्')}
            </Button>
          </div>
        </form>
      </Modal>
    </>
  );
};
