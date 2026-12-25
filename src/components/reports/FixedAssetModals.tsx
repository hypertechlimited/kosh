import React from 'react';
import { formatNpr } from '../../core/bikramSambat';
import { tx } from '../../core/i18n';
import { SCHEDULE_2_POOL_RATES } from '../../core/nepalTaxSuite';
import type { FixedAsset, Language, TaxAssetPool } from '../../core/types';
import { Button, DualDateField, Modal } from '../ui';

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
            className="p-2.5 text-xs text-rose-800 dark:text-rose-200 bg-rose-50 dark:bg-rose-950/50 border border-rose-200 dark:border-rose-800 rounded-md"
          >
            {assetError}
          </div>
        )}
        <form onSubmit={onSubmitAddAsset} className="space-y-3 text-xs">
          <div>
            <label htmlFor="fa-name" className="block font-medium text-slate-700 dark:text-slate-300 mb-1">
              {tx(language, 'Asset Name', 'सम्पत्तिको नाम')}
            </label>
            <input
              id="fa-name"
              type="text"
              value={assetName}
              onChange={(e) => onChangeAssetName(e.target.value)}
              placeholder="Laptop Dell Latitude"
              className="w-full min-h-10 px-3 py-2 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 border border-slate-300 dark:border-slate-700 rounded-md"
            />
          </div>
          <div>
            <label htmlFor="fa-pool" className="block font-medium text-slate-700 dark:text-slate-300 mb-1">
              {tx(language, 'Tax Depreciation Pool', 'कर ह्रासकट्टी समूह')}
            </label>
            <select
              id="fa-pool"
              value={assetPool}
              onChange={(e) => onChangeAssetPool(e.target.value as TaxAssetPool)}
              className="w-full min-h-10 px-3 py-2 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 border border-slate-300 dark:border-slate-700 rounded-md"
            >
              {(Object.keys(SCHEDULE_2_POOL_RATES) as TaxAssetPool[]).map((p) => (
                <option key={p} value={p}>
                  {SCHEDULE_2_POOL_RATES[p].label}
                </option>
              ))}
            </select>
          </div>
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
            <div>
              <label htmlFor="fa-cost" className="block font-medium text-slate-700 dark:text-slate-300 mb-1">
                {tx(language, 'Cost Basis (NPR)', 'लागत मूल्य (रू)')}
              </label>
              <input
                id="fa-cost"
                type="number"
                step="0.01"
                value={assetCost}
                onChange={(e) => onChangeAssetCost(e.target.value)}
                className="w-full min-h-10 px-3 py-2 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 border border-slate-300 dark:border-slate-700 rounded-md font-mono"
              />
            </div>
          </div>
          {assetPool === 'E' && (
            <div>
              <label htmlFor="fa-life" className="block font-medium text-slate-700 dark:text-slate-300 mb-1">
                {tx(language, 'Useful Life (Years for SLM)', 'उपयोगी आयु (वर्ष)')}
              </label>
              <input
                id="fa-life"
                type="number"
                min="1"
                value={assetLife}
                onChange={(e) => onChangeAssetLife(e.target.value)}
                className="w-full min-h-10 px-3 py-2 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 border border-slate-300 dark:border-slate-700 rounded-md font-mono"
              />
            </div>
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
        <div className="p-3 bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 rounded text-xs space-y-1">
          <p className="font-semibold text-slate-900 dark:text-slate-100">{disposeTarget?.name}</p>
          <p className="text-slate-600 dark:text-slate-400">
            {tx(language, 'Remaining Book WDV:', 'बाँकी किताब मूल्य (WDV):')}{' '}
            <span className="font-mono font-semibold text-slate-900 dark:text-slate-100">
              {formatNpr(disposeWdv, true, language)}
            </span>
          </p>
          {disposeLastInPool && (
            <p className="text-amber-800 dark:text-amber-300">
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
            className="p-2.5 text-xs text-rose-800 dark:text-rose-200 bg-rose-50 dark:bg-rose-950/50 border border-rose-200 dark:border-rose-800 rounded-md"
          >
            {disposeError}
          </div>
        )}
        <form onSubmit={onSubmitDispose} className="space-y-3 text-xs">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label htmlFor="disp-proceeds" className="block font-medium text-slate-700 dark:text-slate-300 mb-1">
                {tx(language, 'Sale Proceeds (NPR, 0 if Scrap)', 'बिक्री रकम (कबाडी भए ०)')}
              </label>
              <input
                id="disp-proceeds"
                type="number"
                min="0"
                step="0.01"
                value={disposeProceeds}
                onChange={(e) => onChangeDisposeProceeds(e.target.value)}
                className="w-full min-h-10 px-3 py-2 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 border border-slate-300 dark:border-slate-700 rounded-md font-mono"
              />
            </div>
            <div>
              <label htmlFor="disp-mode" className="block font-medium text-slate-700 dark:text-slate-300 mb-1">
                {tx(language, 'Proceeds Received In', 'रकम प्राप्त माध्यम')}
              </label>
              <select
                id="disp-mode"
                value={disposeMode}
                onChange={(e) => onChangeDisposeMode(e.target.value as 'CASH' | 'BANK_QR')}
                className="w-full min-h-10 px-3 py-2 border border-slate-300 dark:border-slate-700 rounded-md bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
              >
                <option value="BANK_QR">{tx(language, 'Bank Account (GL 1020)', 'बैंक खाता (GL १०२०)')}</option>
                <option value="CASH">{tx(language, 'Cash in Hand (GL 1010)', 'नगद खाता (GL १०१०)')}</option>
              </select>
            </div>
          </div>
          <div>
            <label htmlFor="disp-reason" className="block font-medium text-slate-700 dark:text-slate-300 mb-1">
              {tx(language, 'Disposal Reason / Buyer Ref', 'निस्कासन कारण / खरिदकर्ता')}
            </label>
            <input
              id="disp-reason"
              type="text"
              value={disposeReason}
              onChange={(e) => onChangeDisposeReason(e.target.value)}
              placeholder={tx(language, 'e.g. Sold old laptop to staff / scrapped', 'उदा. पुरानो ल्यापटप बिक्री')}
              className="w-full min-h-10 px-3 py-2 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 border border-slate-300 dark:border-slate-700 rounded-md"
            />
          </div>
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
