import React, { lazy, Suspense } from 'react';
import { tx } from '../../core/i18n';
import type { OcrScanResult } from '../../core/ocrEngine';
import type { DeliveryChallan, KoshLedgerState, Language } from '../../core/types';
import { ScanModal } from '../ScanModal';

const DispatchPrintModal = lazy(() =>
  import('../invoices/DispatchPrintModal').then((m) => ({ default: m.DispatchPrintModal }))
);

export interface PosScanModalsProps {
  state: KoshLedgerState;
  language: Language;
  cameraScanOpen: boolean;
  onCloseCameraScan: () => void;
  onAddScannedCode: (raw: string) => boolean;
  productAddScanOpen: boolean;
  onCloseProductAddScan: () => void;
  onProductDetected: (raw: string) => void;
  onProductOcrParsed: (result: OcrScanResult) => void;
  lookupScanOpen: boolean;
  onCloseLookupScan: () => void;
  onLookupScannedCode: (raw: string) => boolean;
  stockVerifyScanOpen: boolean;
  onCloseStockVerifyScan: () => void;
  onVerifyStockInScannedCode: (raw: string) => boolean;
  transferChallan: DeliveryChallan | null;
  onCloseTransferChallan: () => void;
}

export const PosScanModals: React.FC<PosScanModalsProps> = ({
  state,
  language,
  cameraScanOpen,
  onCloseCameraScan,
  onAddScannedCode,
  productAddScanOpen,
  onCloseProductAddScan,
  onProductDetected,
  onProductOcrParsed,
  lookupScanOpen,
  onCloseLookupScan,
  onLookupScannedCode,
  stockVerifyScanOpen,
  onCloseStockVerifyScan,
  onVerifyStockInScannedCode,
  transferChallan,
  onCloseTransferChallan,
}) => (
  <>
    <ScanModal
      open={cameraScanOpen}
      onClose={onCloseCameraScan}
      onDetected={onAddScannedCode}
      allowContinuous
      language={language}
      title={tx(language, 'Scan Barcode / QR', 'बारकोड / QR स्क्यान गर्नुहोस्')}
      hint={tx(
        language,
        'Point the camera at the product barcode (EAN, UPC, Code 128/39, or QR). Turn on Multi-scan to add several items in a row.',
        'उत्पादनको बारकोड (EAN, UPC, Code 128/39 वा QR) मा क्यामेरा तेर्साउनुहोस्। लगातार धेरै सामान थप्न Multi-scan खोल्नुहोस्।'
      )}
    />
    <ScanModal
      open={productAddScanOpen}
      onClose={onCloseProductAddScan}
      language={language}
      title={tx(language, 'Scan Product (Barcode / Offline OCR)', 'सामान स्क्यान (बारकोड / अफलाइन OCR)')}
      hint={tx(
        language,
        'Scan a barcode or capture a product label photo to pre-fill SKU, barcode, name, MRP, and HS code locally.',
        'बारकोड स्क्यान वा लेबल फोटो खिचेर सामान विवरण स्वतः भर्नुहोस्। सबै प्रक्रिया यही उपकरणमा हुन्छ।'
      )}
      enableOcr
      ocrMode="PRODUCT"
      onDetected={onProductDetected}
      onOcrParsed={onProductOcrParsed}
    />
    <ScanModal
      open={lookupScanOpen}
      onClose={onCloseLookupScan}
      onDetected={onLookupScannedCode}
      language={language}
      title={tx(language, 'Stock & Price Camera Lookup', 'क्यामेराबाट मौज्दात र मूल्य जाँच')}
      hint={tx(
        language,
        'Scan any barcode (EAN, UPC, Code 128/39, QR) to inspect retail rate, stock on hand, rack location, and tax status.',
        'खुद्रा दर, मौज्दात, र्‍याक र कर स्थिति हेर्न बारकोड वा QR स्क्यान गर्नुहोस्।'
      )}
    />
    <ScanModal
      open={stockVerifyScanOpen}
      onClose={onCloseStockVerifyScan}
      onDetected={onVerifyStockInScannedCode}
      allowContinuous
      language={language}
      title={tx(language, 'Verify Stock-In Barcode', 'स्टक-इन बारकोड प्रमाणिकरण')}
      hint={tx(
        language,
        'Scan incoming cartons or units to auto-select the SKU for Stock-In (+). Enable Multi-scan to increment the verified quantity with each scan.',
        'सामान स्क्यान गरी स्टक-इन (+) को लागि SKU छान्नुहोस्। हरेक स्क्यानमा संख्या बढाउन Multi-scan खोल्नुहोस्।'
      )}
    />
    {transferChallan && (
      <Suspense fallback={null}>
        <DispatchPrintModal
          challan={transferChallan}
          company={state.company}
          language={language}
          onClose={onCloseTransferChallan}
        />
      </Suspense>
    )}
  </>
);
