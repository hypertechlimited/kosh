import React, { lazy, Suspense } from 'react';
import { tx } from '../../core/i18n';
import type { PdfFormatOptions } from '../../core/pdfWriter';
import type { Account, AccountType, FixedAsset, KoshLedgerState, Language, TaxAssetPool } from '../../core/types';
import { AccountDrillDownDrawer } from './AccountDrillDownDrawer';
import { AddGlAccountModal } from './AddGlAccountModal';
import { FixedAssetModals } from './FixedAssetModals';
import { ReportPdfExportModal } from './ReportPdfExportModal';

const FiscalYearSummaryPrintModal = lazy(() =>
  import('./FiscalYearSummaryPrintModal').then((m) => ({ default: m.FiscalYearSummaryPrintModal }))
);

interface KhataLedgerView {
  account: Account | undefined;
  rows: React.ComponentProps<typeof AccountDrillDownDrawer>['rows'];
  totalDebit: number;
  totalCredit: number;
  openingBalance?: number;
}

export interface ReportsOverlaysProps {
  state: KoshLedgerState;
  language: Language;
  fyFilter: string;
  khataLedger: KhataLedgerView | null;
  onCloseKhata: () => void;
  showAddAccount: boolean;
  onCloseAddAccount: () => void;
  accCode: string;
  onChangeAccCode: (v: string) => void;
  accType: AccountType;
  onChangeAccType: (v: AccountType) => void;
  accName: string;
  onChangeAccName: (v: string) => void;
  accNameNe: string;
  onChangeAccNameNe: (v: string) => void;
  accError: string;
  onSubmitAccount: (e: React.FormEvent) => void;
  showAddAsset: boolean;
  onCloseAddAsset: () => void;
  assetName: string;
  onChangeAssetName: (v: string) => void;
  assetPool: TaxAssetPool;
  onChangeAssetPool: (v: TaxAssetPool) => void;
  assetDateAd: string;
  onChangeAssetDateAd: (v: string) => void;
  assetCost: string;
  onChangeAssetCost: (v: string) => void;
  assetLife: string;
  onChangeAssetLife: (v: string) => void;
  assetError: string;
  onSubmitAddAsset: (e: React.FormEvent) => void;
  disposeTarget: FixedAsset | null;
  onCloseDispose: () => void;
  disposeWdv: number;
  disposeLastInPool: boolean;
  disposeProceeds: string;
  onChangeDisposeProceeds: (v: string) => void;
  disposeMode: 'BANK_QR' | 'CASH';
  onChangeDisposeMode: (v: 'BANK_QR' | 'CASH') => void;
  disposeReason: string;
  onChangeDisposeReason: (v: string) => void;
  disposeError: string;
  onSubmitDispose: (e: React.FormEvent) => void;
  showFySummaryPrint: boolean;
  onCloseFySummaryPrint: () => void;
  pdfModalTarget: 'TB' | 'GL' | null;
  onClosePdfModal: () => void;
  onDownloadPdf: (opts?: PdfFormatOptions) => void;
  onPrintHtmlPdf: (opts?: PdfFormatOptions) => void;
}

export const ReportsOverlays: React.FC<ReportsOverlaysProps> = ({
  state,
  language,
  fyFilter,
  khataLedger,
  onCloseKhata,
  showAddAccount,
  onCloseAddAccount,
  accCode,
  onChangeAccCode,
  accType,
  onChangeAccType,
  accName,
  onChangeAccName,
  accNameNe,
  onChangeAccNameNe,
  accError,
  onSubmitAccount,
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
  showFySummaryPrint,
  onCloseFySummaryPrint,
  pdfModalTarget,
  onClosePdfModal,
  onDownloadPdf,
  onPrintHtmlPdf,
}) => (
  <>
    <AccountDrillDownDrawer
      open={!!khataLedger}
      onClose={onCloseKhata}
      account={khataLedger?.account}
      rows={khataLedger?.rows ?? []}
      totalDebit={khataLedger?.totalDebit ?? 0}
      totalCredit={khataLedger?.totalCredit ?? 0}
      openingBalance={khataLedger?.openingBalance}
      company={state.company}
      dateAd={state.company.activeDateAd}
      fiscalYearLabel={fyFilter === 'ALL' ? tx(language, 'All Fiscal Years', 'सबै आ.व.') : `FY ${fyFilter}`}
      language={language}
    />
    <AddGlAccountModal
      open={showAddAccount}
      language={language}
      accCode={accCode}
      onChangeAccCode={onChangeAccCode}
      accType={accType}
      onChangeAccType={onChangeAccType}
      accName={accName}
      onChangeAccName={onChangeAccName}
      accNameNe={accNameNe}
      onChangeAccNameNe={onChangeAccNameNe}
      accError={accError}
      onClose={onCloseAddAccount}
      onSubmit={onSubmitAccount}
    />
    <FixedAssetModals
      language={language}
      showAddAsset={showAddAsset}
      onCloseAddAsset={onCloseAddAsset}
      assetName={assetName}
      onChangeAssetName={onChangeAssetName}
      assetPool={assetPool}
      onChangeAssetPool={onChangeAssetPool}
      assetDateAd={assetDateAd}
      onChangeAssetDateAd={onChangeAssetDateAd}
      assetCost={assetCost}
      onChangeAssetCost={onChangeAssetCost}
      assetLife={assetLife}
      onChangeAssetLife={onChangeAssetLife}
      assetError={assetError}
      onSubmitAddAsset={onSubmitAddAsset}
      disposeTarget={disposeTarget}
      onCloseDispose={onCloseDispose}
      disposeWdv={disposeWdv}
      disposeLastInPool={disposeLastInPool}
      disposeProceeds={disposeProceeds}
      onChangeDisposeProceeds={onChangeDisposeProceeds}
      disposeMode={disposeMode}
      onChangeDisposeMode={onChangeDisposeMode}
      disposeReason={disposeReason}
      onChangeDisposeReason={onChangeDisposeReason}
      disposeError={disposeError}
      onSubmitDispose={onSubmitDispose}
    />
    {showFySummaryPrint && (
      <Suspense fallback={null}>
        <FiscalYearSummaryPrintModal
          open={showFySummaryPrint}
          onClose={onCloseFySummaryPrint}
          state={state}
          language={language}
        />
      </Suspense>
    )}
    <ReportPdfExportModal
      open={Boolean(pdfModalTarget)}
      onClose={onClosePdfModal}
      target={pdfModalTarget ?? 'TB'}
      language={language}
      onDownloadPdf={onDownloadPdf}
      onPrintHtmlPdf={onPrintHtmlPdf}
    />
  </>
);
