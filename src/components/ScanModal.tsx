import { useEffect, useRef, useState } from 'react';
import { Camera, ImageUp, Keyboard, ShieldAlert, ShieldCheck } from 'lucide-react';
import type { Language } from '../core/types';
import { tx } from '../core/i18n';
import { verifyKoshQrPayload, type KoshQrVerificationResult } from '../core/koshQr';
import { Button, Modal } from './ui';

const SUPPORTED_FORMATS = ['qr_code', 'ean_13', 'ean_8', 'upc_a', 'upc_e', 'code_128', 'code_39', 'itf'];

interface DetectedBarcodeLike {
  rawValue: string;
}

interface BarcodeDetectorLike {
  detect(source: HTMLVideoElement | ImageBitmap): Promise<DetectedBarcodeLike[]>;
}

type BarcodeDetectorCtor = new (options?: { formats?: string[] }) => BarcodeDetectorLike;

export interface ScanModalProps {
  open: boolean;
  onClose: () => void;
  onDetected: (rawValue: string) => void;
  language: Language;
  title: string;
  hint?: string;
}

export function ScanModal({ open, onClose, onDetected, language, title, hint }: ScanModalProps) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const onDetectedRef = useRef(onDetected);
  onDetectedRef.current = onDetected;

  const [manualMode, setManualMode] = useState(false);
  const [cameraError, setCameraError] = useState('');
  const [manualValue, setManualValue] = useState('');
  const [verifyResult, setVerifyResult] = useState<KoshQrVerificationResult | null>(null);
  const [scanNote, setScanNote] = useState('');
  const manualInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (manualMode) manualInputRef.current?.focus();
  }, [manualMode]);

  useEffect(() => {
    if (!open) {
      setManualMode(false);
      setCameraError('');
      setManualValue('');
      setVerifyResult(null);
      setScanNote('');
      return;
    }

    let cancelled = false;
    let intervalId: number | undefined;
    let stream: MediaStream | null = null;

    const stopCamera = () => {
      if (intervalId !== undefined) window.clearInterval(intervalId);
      intervalId = undefined;
      stream?.getTracks().forEach((track) => track.stop());
      stream = null;
      streamRef.current = null;
    };

    const DetectorCtor = (window as unknown as { BarcodeDetector?: BarcodeDetectorCtor }).BarcodeDetector;

    (async () => {
      if (!DetectorCtor || !navigator.mediaDevices?.getUserMedia) {
        setManualMode(true);
        return;
      }
      try {
        stream = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: 'environment' },
        });
        if (cancelled) {
          stream.getTracks().forEach((track) => track.stop());
          return;
        }
        streamRef.current = stream;
        const video = videoRef.current;
        if (video) {
          video.srcObject = stream;
          await video.play().catch(() => {});
        }
        const detector = new DetectorCtor({ formats: SUPPORTED_FORMATS });
        intervalId = window.setInterval(async () => {
          const activeVideo = videoRef.current;
          if (!activeVideo || activeVideo.readyState < 2) return;
          try {
            const codes = await detector.detect(activeVideo);
            if (!cancelled && codes.length > 0 && codes[0].rawValue.trim()) {
              cancelled = true;
              stopCamera();
              onDetectedRef.current(codes[0].rawValue.trim());
            }
          } catch {
            // transient decode errors: keep polling
          }
        }, 350);
      } catch (err) {
        if (cancelled) return;
        setManualMode(true);
        if (err instanceof Error && err.name === 'NotAllowedError') {
          setCameraError(
            tx(
              language,
              'Camera permission was denied. Upload a QR image or enter the code manually below.',
              'क्यामेरा अनुमति निषेध गरिएको छ। QR छवि अपलोड गर्नुहोस् वा तल कोड म्यानुअल रूपमा राख्नुहोस्।'
            )
          );
        }
      }
    })();

    return () => {
      cancelled = true;
      stopCamera();
    };
  }, [open, language]);

  const handleFileUpload = async (file: File | undefined) => {
    if (!file) return;
    setScanNote('');
    const DetectorCtor = (window as unknown as { BarcodeDetector?: BarcodeDetectorCtor }).BarcodeDetector;
    if (!DetectorCtor || typeof createImageBitmap !== 'function') {
      setScanNote(
        tx(
          language,
          'Image QR decoding requires Chromium/Edge/Android WebView. Paste the QR text below to verify offline.',
          'छविबाट QR पढ्न Chromium/Edge/Android आवश्यक छ। अफलाइन जाँच्न तल QR पाठ पेस्ट गर्नुहोस्।'
        )
      );
      setManualMode(true);
      return;
    }
    try {
      const bitmap = await createImageBitmap(file);
      const detector = new DetectorCtor({ formats: SUPPORTED_FORMATS });
      const codes = await detector.detect(bitmap);
      bitmap.close?.();
      const raw = codes[0]?.rawValue?.trim();
      if (!raw) {
        setScanNote(tx(language, 'No QR or barcode found in that image.', 'छविमा QR वा बारकोड भेटिएन।'));
        return;
      }
      const checked = verifyKoshQrPayload(raw);
      if (checked) {
        setVerifyResult(checked);
        setManualValue(raw);
      } else {
        onClose();
        onDetected(raw);
      }
    } catch {
      setScanNote(tx(language, 'Could not read QR image.', 'QR छवि पढ्न सकिएन।'));
    }
  };

  const handleVerifyOrSubmit = () => {
    const raw = manualValue.trim();
    if (!raw) return;
    const checked = verifyKoshQrPayload(raw);
    if (checked && !verifyResult) {
      setVerifyResult(checked);
      return;
    }
    onClose();
    onDetected(raw);
  };

  return (
    <Modal open={open} onClose={onClose} labelledBy="scan-modal-title" title={title}>
      <div className="space-y-3">
        {hint ? <p className="text-xs text-slate-500 dark:text-slate-400">{hint}</p> : null}

        {!manualMode ? (
          <div className="relative overflow-hidden rounded-lg bg-slate-900 aspect-square">
            <video ref={videoRef} playsInline muted className="w-full h-full object-cover" />
            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-x-8 top-1/2 -translate-y-1/2 border-2 border-teal-300/80 rounded-lg h-24"
            />
          </div>
        ) : (
          <div className="space-y-2.5">
            <div className="flex items-center gap-2 text-xs text-slate-600 dark:text-slate-400">
              <Keyboard className="w-4 h-4 text-slate-400 dark:text-slate-500 shrink-0" aria-hidden="true" />
              <span>
                {tx(
                  language,
                  cameraError || 'Live camera scanning is not supported in this browser. Upload an image or paste the QR/barcode.',
                  cameraError || 'यो ब्राउजरमा लाइभ क्यामेरा स्क्यान उपलब्ध छैन। छवि अपलोड गर्नुहोस् वा कोड पेस्ट गर्नुहोस्।'
                )}
              </span>
            </div>
            <input
              ref={manualInputRef}
              value={manualValue}
              onChange={(e) => {
                setManualValue(e.target.value);
                setVerifyResult(null);
              }}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault();
                  handleVerifyOrSubmit();
                }
              }}
              placeholder={tx(language, 'Barcode or Kosh QR V1/V2 payload', 'बारकोड वा कोश QR V1/V2 कोड')}
              aria-label={tx(language, 'Scanned code value', 'स्क्यान गरिएको कोड')}
              className="w-full min-h-11 rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 px-3 text-sm font-mono focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-teal-700"
            />
          </div>
        )}

        {verifyResult && (
          <div
            className={`p-3 rounded-md border text-xs space-y-1 ${
              verifyResult.arithmeticOk && verifyResult.digestOk !== false
                ? 'bg-emerald-50 dark:bg-emerald-950/50 border-emerald-200 dark:border-emerald-800 text-emerald-900 dark:text-emerald-200'
                : 'bg-rose-50 dark:bg-rose-950/50 border-rose-200 dark:border-rose-800 text-rose-900 dark:text-rose-200'
            }`}
          >
            <div className="flex items-center gap-1.5 font-semibold">
              {verifyResult.arithmeticOk && verifyResult.digestOk !== false ? (
                <ShieldCheck className="w-4 h-4 shrink-0" aria-hidden="true" />
              ) : (
                <ShieldAlert className="w-4 h-4 shrink-0" aria-hidden="true" />
              )}
              <span>{verifyResult.summaryMessage}</span>
            </div>
            <p className="font-mono">
              {verifyResult.payload.seller} · PAN {verifyResult.payload.pan} · {verifyResult.payload.dateBs || verifyResult.payload.dateAd}
            </p>
            <p className="font-mono">
              NPR {verifyResult.payload.total.toFixed(2)}
              {verifyResult.payload.challanRef ? ` · Challan ${verifyResult.payload.challanRef}` : ''}
              {verifyResult.payload.vehicleNo ? ` · ${verifyResult.payload.vehicleNo}` : ''}
            </p>
          </div>
        )}

        {scanNote && <p className="text-xs text-amber-800 dark:text-amber-300">{scanNote}</p>}

        <input
          ref={fileInputRef}
          type="file"
          accept="image/*"
          className="hidden"
          onChange={(e) => {
            void handleFileUpload(e.target.files?.[0]);
            e.target.value = '';
          }}
        />

        <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
          <div className="flex items-center gap-2">
            <Button variant="ghost" size="sm" onClick={() => fileInputRef.current?.click()}>
              <ImageUp className="w-3.5 h-3.5" aria-hidden="true" />
              {tx(language, 'Scan image', 'छवि स्क्यान')}
            </Button>
            {!manualMode && (
              <Button variant="ghost" size="sm" onClick={() => setManualMode(true)}>
                <Keyboard className="w-3.5 h-3.5" aria-hidden="true" />
                {tx(language, 'Type code', 'कोड टाइप')}
              </Button>
            )}
          </div>

          {manualMode && (
            <div className="flex items-center gap-2">
              <Button variant="secondary" size="sm" onClick={() => setManualMode(false)}>
                <Camera className="w-3.5 h-3.5" aria-hidden="true" />
                {tx(language, 'Camera', 'क्यामेरा')}
              </Button>
              <Button size="sm" onClick={handleVerifyOrSubmit}>
                {verifyResult
                  ? tx(language, 'Use Verified QR', 'प्रयोग गर्नुहोस्')
                  : tx(language, 'Verify / Submit', 'जाँच / पेश')}
              </Button>
            </div>
          )}
        </div>
      </div>
    </Modal>
  );
}
