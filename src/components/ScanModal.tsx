import { useCallback, useEffect, useRef, useState } from 'react';
import {
  Camera,
  Flashlight,
  FlashlightOff,
  ImageUp,
  Keyboard,
  Layers,
  RefreshCw,
  ShieldAlert,
  ShieldCheck,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { decodeBarcodeFromImageData } from '../core/barcodeDecoder';
import { tx } from '../core/i18n';
import { verifyKoshQrPayload, type KoshQrVerificationResult } from '../core/koshQr';
import type { Language } from '../core/types';
import { Button, Modal } from './ui';

const SUPPORTED_FORMATS = ['qr_code', 'ean_13', 'ean_8', 'upc_a', 'upc_e', 'code_128', 'code_39', 'itf'];

interface DetectedBarcodeLike {
  rawValue: string;
}

interface BarcodeDetectorLike {
  detect(source: HTMLVideoElement | ImageBitmap | HTMLCanvasElement): Promise<DetectedBarcodeLike[]>;
}

type BarcodeDetectorCtor = new (options?: { formats?: string[] }) => BarcodeDetectorLike;

export interface ScanModalProps {
  open: boolean;
  onClose: () => void;
  onDetected: (rawValue: string) => boolean | void;
  language: Language;
  title: string;
  hint?: string;
  /** Enable multi-item continuous scanning toggle (great for POS quick billing). */
  allowContinuous?: boolean;
}

function playScanBeep() {
  try {
    const AudioCtx =
      window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(1080, ctx.currentTime);
    gain.gain.setValueAtTime(0.08, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.09);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start();
    osc.stop(ctx.currentTime + 0.1);
    window.setTimeout(() => void ctx.close().catch(() => {}), 150);
  } catch {
    // audio feedback is best-effort only
  }
}

export function ScanModal({
  open,
  onClose,
  onDetected,
  language,
  title,
  hint,
  allowContinuous = false,
}: ScanModalProps) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const manualInputRef = useRef<HTMLInputElement>(null);
  const isDetectingRef = useRef(false);
  const lastScanRef = useRef<{ value: string; time: number }>({ value: '', time: 0 });
  const onDetectedRef = useRef(onDetected);
  const onCloseRef = useRef(onClose);
  onDetectedRef.current = onDetected;
  onCloseRef.current = onClose;

  const [manualMode, setManualMode] = useState(false);
  const [facingMode, setFacingMode] = useState<'environment' | 'user'>('environment');
  const [torchSupported, setTorchSupported] = useState(false);
  const [torchOn, setTorchOn] = useState(false);
  const [soundEnabled, setSoundEnabled] = useState(true);
  const [continuousMode, setContinuousMode] = useState(false);
  const [scanCount, setScanCount] = useState(0);
  const [engineMode, setEngineMode] = useState<'native' | 'fallback' | null>(null);
  const [cameraError, setCameraError] = useState('');
  const [manualValue, setManualValue] = useState('');
  const [verifyResult, setVerifyResult] = useState<KoshQrVerificationResult | null>(null);
  const [scanNote, setScanNote] = useState('');
  const [lastFeedback, setLastFeedback] = useState<{ ok: boolean; text: string } | null>(null);

  const continuousRef = useRef(continuousMode);
  const soundRef = useRef(soundEnabled);
  continuousRef.current = continuousMode;
  soundRef.current = soundEnabled;

  useEffect(() => {
    if (manualMode) manualInputRef.current?.focus();
  }, [manualMode]);

  const handleDecodedValue = useCallback((raw: string): boolean => {
    const trimmed = raw.trim();
    if (!trimmed) return false;

    const now = Date.now();
    if (lastScanRef.current.value === trimmed && now - lastScanRef.current.time < 1600) {
      return false;
    }
    lastScanRef.current = { value: trimmed, time: now };

    if (soundRef.current) playScanBeep();
    const accepted = onDetectedRef.current(trimmed);
    const ok = accepted !== false;
    if (ok) {
      setScanCount((c) => c + 1);
      setLastFeedback({ ok: true, text: trimmed });
      if (!continuousRef.current) {
        onCloseRef.current();
        return true;
      }
    } else {
      setLastFeedback({
        ok: false,
        text: `${trimmed} — ${tx(language, 'not added', 'थपिएन')}`,
      });
    }
    return false;
  }, [language]);

  useEffect(() => {
    if (!open) {
      setManualMode(false);
      setTorchOn(false);
      setTorchSupported(false);
      setCameraError('');
      setManualValue('');
      setVerifyResult(null);
      setScanNote('');
      setLastFeedback(null);
      setScanCount(0);
      setEngineMode(null);
      lastScanRef.current = { value: '', time: 0 };
      return;
    }
  }, [open]);

  useEffect(() => {
    if (!open || manualMode) return;

    let cancelled = false;
    let intervalId: number | undefined;
    let stream: MediaStream | null = null;

    const stopCamera = () => {
      if (intervalId !== undefined) window.clearInterval(intervalId);
      intervalId = undefined;
      isDetectingRef.current = false;
      stream?.getTracks().forEach((track) => track.stop());
      stream = null;
      streamRef.current = null;
      setTorchOn(false);
      setTorchSupported(false);
    };

    const DetectorCtor = (window as unknown as { BarcodeDetector?: BarcodeDetectorCtor }).BarcodeDetector;

    (async () => {
      if (!navigator.mediaDevices?.getUserMedia) {
        setCameraError(
          tx(
            language,
            'Camera access requires HTTPS or a supported device. Upload an image or enter the barcode manually.',
            'क्यामेरा प्रयोग गर्न HTTPS वा समर्थित उपकरण चाहिन्छ। छवि अपलोड गर्नुहोस् वा कोड टाइप गर्नुहोस्।'
          )
        );
        setManualMode(true);
        return;
      }

      try {
        stream = await navigator.mediaDevices.getUserMedia({
          video: {
            facingMode: { ideal: facingMode },
            width: { ideal: 1280 },
            height: { ideal: 720 },
          },
          audio: false,
        });
        if (cancelled) {
          stream.getTracks().forEach((track) => track.stop());
          return;
        }
        streamRef.current = stream;

        const videoTrack = stream.getVideoTracks()[0];
        if (videoTrack && typeof videoTrack.getCapabilities === 'function') {
          const caps = videoTrack.getCapabilities() as { torch?: boolean };
          setTorchSupported(Boolean(caps.torch));
        }

        const video = videoRef.current;
        if (video) {
          video.srcObject = stream;
          await video.play().catch(() => {});
        }

        let nativeDetector: BarcodeDetectorLike | null = null;
        if (DetectorCtor) {
          try {
            nativeDetector = new DetectorCtor({ formats: SUPPORTED_FORMATS });
          } catch {
            nativeDetector = null;
          }
        }
        setEngineMode(nativeDetector ? 'native' : 'fallback');

        const scanOnce = async () => {
          if (cancelled || isDetectingRef.current) return;
          const activeVideo = videoRef.current;
          if (!activeVideo || activeVideo.readyState < 2 || activeVideo.videoWidth === 0) return;

          isDetectingRef.current = true;
          try {
            let detectedRaw = '';
            if (nativeDetector) {
              const codes = await nativeDetector.detect(activeVideo);
              if (codes.length > 0 && codes[0].rawValue?.trim()) {
                detectedRaw = codes[0].rawValue.trim();
              }
            }
            // Cross-browser 1D barcode fallback (Safari / Firefox / Desktop / EAN/UPC/Code128/Code39)
            if (!detectedRaw) {
              const canvas = canvasRef.current;
              if (canvas) {
                const targetW = Math.min(800, activeVideo.videoWidth);
                const bandHeight = Math.max(48, Math.floor(activeVideo.videoHeight * 0.34));
                const cropY = Math.floor((activeVideo.videoHeight - bandHeight) / 2);
                const targetH = Math.max(36, Math.round((bandHeight / activeVideo.videoWidth) * targetW));
                canvas.width = targetW;
                canvas.height = targetH;
                const ctx = canvas.getContext('2d', { willReadFrequently: true });
                if (ctx) {
                  ctx.drawImage(
                    activeVideo,
                    0,
                    cropY,
                    activeVideo.videoWidth,
                    bandHeight,
                    0,
                    0,
                    targetW,
                    targetH
                  );
                  const imgData = ctx.getImageData(0, 0, targetW, targetH);
                  const decoded = decodeBarcodeFromImageData(imgData);
                  if (decoded) detectedRaw = decoded.value;
                }
              }
            }

            if (!cancelled && detectedRaw) {
              const shouldStop = handleDecodedValue(detectedRaw);
              if (shouldStop) {
                cancelled = true;
                stopCamera();
              }
            }
          } catch {
            // transient frame errors: keep polling
          } finally {
            isDetectingRef.current = false;
          }
        };

        intervalId = window.setInterval(() => {
          void scanOnce();
        }, nativeDetector ? 260 : 220);
      } catch (err) {
        if (cancelled) return;
        setManualMode(true);
        if (err instanceof Error && err.name === 'NotAllowedError') {
          setCameraError(
            tx(
              language,
              'Camera permission was denied. Upload an image or enter the barcode manually below.',
              'क्यामेरा अनुमति निषेध गरिएको छ। छवि अपलोड गर्नुहोस् वा तल कोड म्यानुअल रूपमा राख्नुहोस्।'
            )
          );
        } else {
          setCameraError(
            tx(
              language,
              'Could not start camera stream. Upload a barcode image or enter the code manually below.',
              'क्यामेरा सुरु गर्न सकिएन। छवि अपलोड गर्नुहोस् वा तल कोड टाइप गर्नुहोस्।'
            )
          );
        }
      }
    })();

    return () => {
      cancelled = true;
      stopCamera();
    };
  }, [open, manualMode, facingMode, language, handleDecodedValue]);

  const toggleTorch = async () => {
    const track = streamRef.current?.getVideoTracks()[0];
    if (!track) return;
    const next = !torchOn;
    try {
      await track.applyConstraints({
        advanced: [{ torch: next } as MediaTrackConstraintSet],
      });
      setTorchOn(next);
    } catch {
      setTorchSupported(false);
    }
  };

  const handleFileUpload = async (file: File | undefined) => {
    if (!file) return;
    setScanNote('');
    const DetectorCtor = (window as unknown as { BarcodeDetector?: BarcodeDetectorCtor }).BarcodeDetector;
    try {
      if (typeof createImageBitmap !== 'function') {
        setScanNote(
          tx(
            language,
            'Image decoding is unavailable in this browser. Paste the code below instead.',
            'यो ब्राउजरमा छवि डिकोड उपलब्ध छैन। तल कोड पेस्ट गर्नुहोस्।'
          )
        );
        setManualMode(true);
        return;
      }

      const bitmap = await createImageBitmap(file);
      let raw = '';

      if (DetectorCtor) {
        try {
          const detector = new DetectorCtor({ formats: SUPPORTED_FORMATS });
          const codes = await detector.detect(bitmap);
          raw = codes[0]?.rawValue?.trim() ?? '';
        } catch {
          // fall back to pure-TS 1D decoder
        }
      }

      if (!raw) {
        const canvas = document.createElement('canvas');
        const scale = Math.min(1, 1000 / Math.max(1, bitmap.width));
        canvas.width = Math.max(1, Math.round(bitmap.width * scale));
        canvas.height = Math.max(1, Math.round(bitmap.height * scale));
        const ctx = canvas.getContext('2d', { willReadFrequently: true });
        if (ctx) {
          ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
          const decoded = decodeBarcodeFromImageData(ctx.getImageData(0, 0, canvas.width, canvas.height));
          if (decoded) raw = decoded.value;
        }
      }

      bitmap.close?.();

      if (!raw) {
        setScanNote(tx(language, 'No QR or barcode found in that image.', 'छविमा QR वा बारकोड भेटिएन।'));
        return;
      }
      const checked = verifyKoshQrPayload(raw);
      if (checked) {
        setVerifyResult(checked);
        setManualValue(raw);
        setManualMode(true);
      } else {
        if (soundRef.current) playScanBeep();
        const accepted = onDetected(raw);
        if (accepted !== false && !continuousRef.current) {
          onClose();
        } else if (accepted !== false) {
          setScanCount((c) => c + 1);
          setLastFeedback({ ok: true, text: raw });
        } else {
          setScanNote(tx(language, `Scanned "${raw}" — no matching item added.`, `"${raw}" स्क्यान भयो — मिल्ने सामान भेटिएन।`));
        }
      }
    } catch {
      setScanNote(tx(language, 'Could not read barcode image.', 'बारकोड छवि पढ्न सकिएन।'));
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
    const accepted = onDetected(raw);
    if (accepted !== false) {
      onClose();
    } else {
      setScanNote(tx(language, `No matching item added for "${raw}".`, `"${raw}" को लागि मिल्ने सामान थपिएन।`));
    }
  };

  return (
    <Modal open={open} onClose={onClose} labelledBy="scan-modal-title" title={title}>
      <div className="space-y-3">
        {hint ? <p className="text-xs text-slate-500 dark:text-slate-400">{hint}</p> : null}

        {!manualMode ? (
          <div className="space-y-2">
            <div className="relative overflow-hidden rounded-lg bg-slate-950 aspect-[4/3]">
              <video ref={videoRef} playsInline muted className="w-full h-full object-cover" />
              <canvas ref={canvasRef} className="hidden" aria-hidden="true" />
              {/* Reticle overlay with compositor-only laser scanline */}
              <div
                aria-hidden="true"
                className="pointer-events-none absolute inset-x-6 top-1/2 -translate-y-1/2 h-24 rounded-lg border-2 border-teal-400/80 overflow-hidden"
              >
                <div className="w-full h-0.5 bg-teal-300/90 mt-12 kosh-scanline" />
              </div>

              {/* Camera quick controls inside viewport */}
              <div className="absolute top-2.5 right-2.5 flex items-center gap-1.5">
                {torchSupported && (
                  <button
                    type="button"
                    onClick={() => void toggleTorch()}
                    aria-label={torchOn ? tx(language, 'Turn off flashlight', 'टर्च बन्द') : tx(language, 'Turn on flashlight', 'टर्च खोल्नुहोस्')}
                    className="inline-flex items-center justify-center w-9 h-9 rounded-md bg-slate-900/75 text-white hover:bg-slate-900 transition-colors"
                  >
                    {torchOn ? <FlashlightOff className="w-4 h-4" /> : <Flashlight className="w-4 h-4" />}
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setFacingMode((m) => (m === 'environment' ? 'user' : 'environment'))}
                  aria-label={tx(language, 'Switch camera', 'क्यामेरा फेर्नुहोस्')}
                  className="inline-flex items-center justify-center w-9 h-9 rounded-md bg-slate-900/75 text-white hover:bg-slate-900 transition-colors"
                >
                  <RefreshCw className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  onClick={() => setSoundEnabled((s) => !s)}
                  aria-label={soundEnabled ? tx(language, 'Mute scan beep', 'आवाज बन्द') : tx(language, 'Enable scan beep', 'आवाज खोल्नुहोस्')}
                  className="inline-flex items-center justify-center w-9 h-9 rounded-md bg-slate-900/75 text-white hover:bg-slate-900 transition-colors"
                >
                  {soundEnabled ? <Volume2 className="w-4 h-4" /> : <VolumeX className="w-4 h-4" />}
                </button>
              </div>

              <div className="absolute bottom-2 left-2.5 right-2.5 flex items-center justify-between text-xs text-white/90 pointer-events-none">
                <span className="font-mono">
                  {engineMode === 'native'
                    ? tx(language, 'QR + Barcode ready', 'QR + बारकोड तयार')
                    : engineMode === 'fallback'
                      ? tx(language, 'EAN / UPC / Code 128 / 39', 'EAN / UPC / Code 128 / 39')
                      : tx(language, 'Starting camera…', 'क्यामेरा खुल्दैछ…')}
                </span>
                {scanCount > 0 && (
                  <span className="font-mono tabular-nums bg-slate-900/75 px-2 py-0.5 rounded">
                    {scanCount} {tx(language, 'scanned', 'स्क्यान')}
                  </span>
                )}
              </div>
            </div>

            {lastFeedback && (
              <div
                className={`px-3 py-1.5 rounded-md border text-xs font-mono kosh-badge-settle ${
                  lastFeedback.ok
                    ? 'bg-emerald-50 dark:bg-emerald-950/50 border-emerald-200 dark:border-emerald-800 text-emerald-900 dark:text-emerald-200'
                    : 'bg-rose-50 dark:bg-rose-950/50 border-rose-200 dark:border-rose-800 text-rose-900 dark:text-rose-200'
                }`}
              >
                {lastFeedback.ok ? '✓ ' : '✕ '}
                {lastFeedback.text}
              </div>
            )}
          </div>
        ) : (
          <div className="space-y-2.5">
            <div className="flex items-center gap-2 text-xs text-slate-600 dark:text-slate-400">
              <Keyboard className="w-4 h-4 text-slate-400 dark:text-slate-500 shrink-0" aria-hidden="true" />
              <span>
                {cameraError ||
                  tx(
                    language,
                    'Enter or scan a product barcode / SKU, or upload a barcode image.',
                    'बारकोड / SKU टाइप वा स्क्यान गर्नुहोस्, वा छवि अपलोड गर्नुहोस्।'
                  )}
              </span>
            </div>
            <input
              ref={manualInputRef}
              value={manualValue}
              onChange={(e) => {
                setManualValue(e.target.value);
                setVerifyResult(null);
                setScanNote('');
              }}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault();
                  handleVerifyOrSubmit();
                }
              }}
              placeholder={tx(language, 'Barcode, SKU, or Kosh QR payload', 'बारकोड, SKU, वा कोश QR कोड')}
              aria-label={tx(language, 'Scanned code value', 'स्क्यान गरिएको कोड')}
              className="w-full min-h-11 rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 px-3 text-sm font-mono focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-teal-700"
            />
          </div>
        )}

        {verifyResult && (
          <div
            className={`p-3 rounded-md border text-xs space-y-1 kosh-badge-settle ${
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
          <div className="flex flex-wrap items-center gap-1.5">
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
            {allowContinuous && !manualMode && (
              <Button
                variant={continuousMode ? 'secondary' : 'ghost'}
                size="sm"
                onClick={() => setContinuousMode((c) => !c)}
                className={continuousMode ? 'text-teal-800 dark:text-teal-300 border-teal-400 dark:border-teal-600' : ''}
              >
                <Layers className="w-3.5 h-3.5" aria-hidden="true" />
                {continuousMode
                  ? tx(language, 'Multi-scan ON', 'लगातार स्क्यान ON')
                  : tx(language, 'Multi-scan', 'लगातार स्क्यान')}
              </Button>
            )}
          </div>

          {manualMode ? (
            <div className="flex items-center gap-2">
              <Button
                variant="secondary"
                size="sm"
                onClick={() => {
                  setCameraError('');
                  setManualMode(false);
                }}
              >
                <Camera className="w-3.5 h-3.5" aria-hidden="true" />
                {tx(language, 'Camera', 'क्यामेरा')}
              </Button>
              <Button size="sm" onClick={handleVerifyOrSubmit}>
                {verifyResult
                  ? tx(language, 'Use Verified QR', 'प्रयोग गर्नुहोस्')
                  : tx(language, 'Verify / Submit', 'जाँच / पेश')}
              </Button>
            </div>
          ) : continuousMode ? (
            <Button variant="secondary" size="sm" onClick={onClose}>
              {tx(language, 'Done', 'सकियो')}
            </Button>
          ) : null}
        </div>
      </div>
    </Modal>
  );
}
