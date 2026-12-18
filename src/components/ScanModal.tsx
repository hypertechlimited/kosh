import { useEffect, useRef, useState } from 'react';
import { Camera, Keyboard } from 'lucide-react';
import type { Language } from '../core/types';
import { tx } from '../core/i18n';
import { Button, Modal } from './ui';

const SUPPORTED_FORMATS = ['qr_code', 'ean_13', 'ean_8', 'upc_a', 'upc_e', 'code_128', 'code_39', 'itf'];

interface DetectedBarcodeLike {
  rawValue: string;
}

interface BarcodeDetectorLike {
  detect(source: HTMLVideoElement): Promise<DetectedBarcodeLike[]>;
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
  const onDetectedRef = useRef(onDetected);
  onDetectedRef.current = onDetected;

  const [manualMode, setManualMode] = useState(false);
  const [cameraError, setCameraError] = useState('');
  const [manualValue, setManualValue] = useState('');
  const manualInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (manualMode) manualInputRef.current?.focus();
  }, [manualMode]);

  useEffect(() => {
    if (!open) {
      setManualMode(false);
      setCameraError('');
      setManualValue('');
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
              'Camera permission was denied. Enter the code manually below.',
              'क्यामेरा अनुमति निषेध गरिएको छ। तल कोड म्यानुअल रूपमा राख्नुहोस्।'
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

  const submitManual = () => {
    const raw = manualValue.trim();
    if (!raw) return;
    onClose();
    onDetected(raw);
  };

  return (
    <Modal open={open} onClose={onClose} labelledBy="scan-modal-title" title={title}>
      <div className="space-y-3">
        {hint ? <p className="text-xs text-slate-500">{hint}</p> : null}

        {!manualMode ? (
          <div className="relative overflow-hidden rounded-lg bg-slate-900 aspect-square">
            <video ref={videoRef} playsInline muted className="w-full h-full object-cover" />
            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-x-8 top-1/2 -translate-y-1/2 border-2 border-teal-300/80 rounded-lg h-24"
            />
          </div>
        ) : (
          <div className="space-y-2">
            <div className="flex items-center gap-2 text-xs text-slate-600">
              <Keyboard className="w-4 h-4 text-slate-400" aria-hidden="true" />
              <span>
                {tx(
                  language,
                  cameraError || 'Live camera scanning is not supported in this browser. Enter the code manually.',
                  cameraError || 'यो ब्राउजरमा लाइभ क्यामेरा स्क्यान उपलब्ध छैन। कोड म्यानुअल रूपमा राख्नुहोस्।'
                )}
              </span>
            </div>
            <input
              ref={manualInputRef}
              value={manualValue}
              onChange={(e) => setManualValue(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault();
                  submitManual();
                }
              }}
              placeholder={tx(language, 'Barcode or Kosh bill QR value', 'बारकोड वा कोश बिल QR मान')}
              aria-label={tx(language, 'Scanned code value', 'स्क्यान गरिएको कोड')}
              className="w-full min-h-11 rounded-md border border-slate-300 px-3 text-sm font-mono focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-teal-700"
            />
          </div>
        )}

        {!manualMode && (
          <Button variant="ghost" size="sm" onClick={() => setManualMode(true)}>
            <Keyboard className="w-3.5 h-3.5" aria-hidden="true" />
            {tx(language, 'Type code instead', 'कोड टाइप गर्नुहोस्')}
          </Button>
        )}

        {manualMode && (
          <div className="flex justify-end gap-2">
            <Button variant="secondary" size="sm" onClick={() => setManualMode(false)}>
              <Camera className="w-3.5 h-3.5" aria-hidden="true" />
              {tx(language, 'Use camera', 'क्यामेरा चलाउनुहोस्')}
            </Button>
            <Button size="sm" onClick={submitManual}>
              {tx(language, 'Submit', 'पेश गर्नुहोस्')}
            </Button>
          </div>
        )}
      </div>
    </Modal>
  );
}
