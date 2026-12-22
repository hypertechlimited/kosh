import { Copy, Download } from 'lucide-react';
import { downloadTextFile } from '../../core/excelExport';
import { tx } from '../../core/i18n';
import type { Annex3ReadinessPack } from '../../core/paymentsEngine';
import type { CbmPayloadPreview, KoshLedgerState, Language } from '../../core/types';
import { Button, Modal } from '../ui';

export interface CbmsModalsProps {
  state: KoshLedgerState;
  language: Language;
  cbmsPreview: { ref: string; json: CbmPayloadPreview } | null;
  copied: boolean;
  onCopyJson: () => void;
  onCloseCbmsPreview: () => void;
  annex3Pack: Annex3ReadinessPack | null;
  onCloseAnnex3Pack: () => void;
  fallbackSheetText: string | null;
  onCloseFallbackSheet: () => void;
}

export function CbmsModals({
  state,
  language,
  cbmsPreview,
  copied,
  onCopyJson,
  onCloseCbmsPreview,
  annex3Pack,
  onCloseAnnex3Pack,
  fallbackSheetText,
  onCloseFallbackSheet,
}: CbmsModalsProps) {
  return (
    <>
      {/* CBMS JSON Inspector Modal */}
      <Modal
        open={!!cbmsPreview}
        onClose={onCloseCbmsPreview}
        labelledBy="cbms-json-title"
        title={
          <>
            {tx(language, 'IRD CBMS API Payload', 'IRD CBMS API पेलोड')} — {cbmsPreview?.ref}
          </>
        }
      >
        <pre className="p-3 bg-slate-900 dark:bg-slate-950 text-slate-100 dark:border dark:border-slate-800 rounded-md text-xs font-mono overflow-x-auto max-h-80">
          {cbmsPreview ? JSON.stringify(cbmsPreview.json, null, 2) : ''}
        </pre>
        <div className="flex justify-end gap-2">
          <Button size="sm" variant="secondary" onClick={onCopyJson}>
            <Copy className="w-3.5 h-3.5" aria-hidden="true" />
            {copied ? tx(language, 'Copied JSON', 'JSON कपी भयो') : tx(language, 'Copy Payload', 'JSON कपी गर्नुहोस्')}
          </Button>
          <Button size="sm" variant="primary" onClick={onCloseCbmsPreview}>
            {tx(language, 'Close', 'बन्द गर्नुहोस्')}
          </Button>
        </div>
      </Modal>

      {/* IRD CBMS Annex 3 E-Billing Readiness Pack Modal */}
      <Modal
        open={annex3Pack !== null}
        onClose={onCloseAnnex3Pack}
        title={tx(language, 'IRD CBMS Annex 3 Readiness Pack', 'IRD CBMS अनुसूची ३ तयारी प्याक')}
        maxWidthClass="max-w-2xl"
      >
        <div className="space-y-3">
          <p className="text-xs text-slate-600 dark:text-slate-400">
            {tx(
              language,
              'Taxpayer profile, software controls, monotonic FY counters, and up to 20 sample invoices formatted for IRD Annex 3 electronic billing application.',
              'IRD अनुसूची ३ ई-बिलिङ अनुमतिको लागि करदाता विवरण, सफ्टवेयर नियन्त्रण, क्रम संख्या र नमुना २० बीजकहरू।'
            )}
          </p>
          <pre className="p-3 bg-slate-900 dark:bg-slate-950 text-slate-100 dark:border dark:border-slate-800 rounded-md text-xs font-mono overflow-x-auto max-h-80 whitespace-pre-wrap">
            {annex3Pack?.textSummary ?? ''}
          </pre>
          <div className="flex flex-wrap justify-end gap-2">
            <Button
              size="sm"
              variant="secondary"
              onClick={() => {
                if (!annex3Pack) return;
                void navigator.clipboard?.writeText(annex3Pack.textSummary);
              }}
            >
              <Copy className="w-3.5 h-3.5" aria-hidden="true" />
              {tx(language, 'Copy Summary', 'कपी')}
            </Button>
            <Button
              size="sm"
              variant="secondary"
              onClick={() => {
                if (!annex3Pack) return;
                downloadTextFile(
                  `kosh-annex3-${state.company.panVatNo}.json`,
                  JSON.stringify(annex3Pack, null, 2),
                  'application/json;charset=utf-8;'
                );
              }}
            >
              <Download className="w-3.5 h-3.5" aria-hidden="true" />
              {tx(language, 'Download .json', 'JSON डाउनलोड')}
            </Button>
            <Button
              size="sm"
              variant="primary"
              onClick={() => {
                if (!annex3Pack) return;
                downloadTextFile(
                  `kosh-annex3-${state.company.panVatNo}.txt`,
                  annex3Pack.textSummary,
                  'text/plain;charset=utf-8;'
                );
              }}
            >
              <Download className="w-3.5 h-3.5" aria-hidden="true" />
              {tx(language, 'Download .txt', 'TXT डाउनलोड')}
            </Button>
          </div>
        </div>
      </Modal>

      {/* CBMS Manual Fallback Sheet Modal */}
      <Modal
        open={fallbackSheetText !== null}
        onClose={onCloseFallbackSheet}
        title={tx(language, 'CBMS Manual Fallback Sheet', 'CBMS म्यानुअल पोर्टल सिट')}
        size="lg"
      >
        <div className="space-y-3">
          <p className="text-xs text-slate-600 dark:text-slate-400">
            {tx(
              language,
              'Use these validated payload fields to file queued bills manually on the IRD CBMS portal whenever automated transmission is offline.',
              'अफलाइन हुँदा IRD CBMS पोर्टलमा म्यानुअल दाखिला गर्न तलका प्रमाणित विवरण प्रयोग गर्नुहोस्।'
            )}
          </p>
          <pre className="p-3 bg-slate-900 dark:bg-slate-950 text-slate-100 dark:border dark:border-slate-800 rounded-md text-xs font-mono overflow-x-auto max-h-80 whitespace-pre">
            {fallbackSheetText ?? ''}
          </pre>
          <div className="flex justify-end gap-2">
            <Button
              size="sm"
              variant="secondary"
              onClick={() => {
                if (!fallbackSheetText) return;
                void navigator.clipboard?.writeText(fallbackSheetText);
              }}
            >
              <Copy className="w-3.5 h-3.5" aria-hidden="true" />
              {tx(language, 'Copy Sheet', 'कपी')}
            </Button>
            <Button
              size="sm"
              variant="primary"
              onClick={() => {
                if (!fallbackSheetText) return;
                downloadTextFile(
                  `kosh-cbms-fallback-${state.company.panVatNo}.txt`,
                  fallbackSheetText,
                  'text/plain;charset=utf-8;'
                );
              }}
            >
              <Download className="w-3.5 h-3.5" aria-hidden="true" />
              {tx(language, 'Download .txt', 'डाउनलोड')}
            </Button>
          </div>
        </div>
      </Modal>
    </>
  );
}
